import "server-only";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";
import { formatPeriodLabelId } from "@/lib/db/queries/overview";
import comparisonSnapshotData from "@/lib/data/comparison-snapshot.json";
import type {
  CityComparisonMetrics,
  ComparisonResponse,
} from "@/lib/types/comparison";

interface ComparisonSnapshotBucket {
  totalObservations: number;
  cities: CityComparisonMetrics[];
}

type ComparisonSnapshotStore = Record<string, ComparisonSnapshotBucket>;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE = 60;

declare global {
  var __comparisonCache:
    | Map<string, { expiresAt: number; data: ComparisonResponse }>
    | undefined;
}

function getCache() {
  if (!globalThis.__comparisonCache) {
    globalThis.__comparisonCache = new Map();
  }
  return globalThis.__comparisonCache;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function buildFromSnapshot(
  startDate: string,
  endDate: string,
): ComparisonResponse {
  const store = comparisonSnapshotData as unknown as ComparisonSnapshotStore;
  const bucket = store[`${startDate}_${endDate}`];

  if (!bucket) {
    return {
      meta: {
        source: "snapshot",
        startDate,
        endDate,
        periodLabel: formatPeriodLabelId(startDate, endDate),
        totalObservations: 0,
        citiesCount: 0,
        cachedAt: new Date().toISOString(),
        note: "Rentang tanggal kustom memerlukan koneksi Supabase (DATABASE_URL di .env.local). Gunakan preset 2024–2025, 2024, atau 2025 pada mode snapshot.",
      },
      cities: [],
    };
  }

  return {
    meta: {
      source: "snapshot",
      startDate,
      endDate,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      totalObservations: bucket.totalObservations,
      citiesCount: bucket.cities.length,
      cachedAt: new Date().toISOString(),
      note: "Menampilkan snapshot terverifikasi lapisan Silver (2024–2025).",
    },
    cities: bucket.cities,
  };
}

async function querySupabaseComparison(
  startDate: string,
  endDate: string,
): Promise<ComparisonResponse> {
  const sql = getSql();
  const startTs = `${startDate} 00:00:00`;
  const endTs = `${endDate} 23:59:59`;

  const [cityRows, hourlyRows] = await Promise.all([
    sql<
      {
        city: string;
        status_administratif: string;
        region: string;
        elevation_m: string;
        total_obs: string;
        rain_hours: string;
        heavy_hours: string;
        total_precip: string;
        max_precip: string;
        avg_temp: string;
        avg_hum: string;
        avg_vpd: string;
        p_den: string;
        p_num: string;
      }[]
    >`
      WITH ordered AS (
        SELECT
          city,
          status_administratif,
          region,
          elevation_m,
          time::timestamp AS ts,
          precipitation,
          temperature_2m,
          relative_humidity_2m,
          vapour_pressure_deficit,
          LAG(precipitation) OVER (PARTITION BY city ORDER BY time::timestamp) AS prev_p,
          LAG(time::timestamp) OVER (PARTITION BY city ORDER BY time::timestamp) AS prev_ts
        FROM public.cuaca_jabar_silver_clean
        WHERE time::timestamp >= ${startTs}::timestamp
          AND time::timestamp <= ${endTs}::timestamp
      )
      SELECT
        city,
        MAX(status_administratif) AS status_administratif,
        MAX(region) AS region,
        ROUND(AVG(elevation_m)::numeric, 1)::text AS elevation_m,
        COUNT(*)::text AS total_obs,
        COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::text AS rain_hours,
        COALESCE(SUM(CASE WHEN precipitation > 10 THEN 1 ELSE 0 END), 0)::text AS heavy_hours,
        COALESCE(ROUND(SUM(precipitation)::numeric, 1), 0)::text AS total_precip,
        COALESCE(ROUND(MAX(precipitation)::numeric, 1), 0)::text AS max_precip,
        COALESCE(ROUND(AVG(temperature_2m)::numeric, 2), 0)::text AS avg_temp,
        COALESCE(ROUND(AVG(relative_humidity_2m)::numeric, 1), 0)::text AS avg_hum,
        COALESCE(ROUND(AVG(vapour_pressure_deficit)::numeric, 2), 0)::text AS avg_vpd,
        COALESCE(SUM(CASE WHEN prev_p > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS p_den,
        COALESCE(SUM(CASE WHEN prev_p > 0 AND precipitation > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS p_num
      FROM ordered
      GROUP BY city
      ORDER BY city
    `,
    sql<{ city: string; hour: number; total: string; rain_hours: string }[]>`
      SELECT
        city,
        EXTRACT(HOUR FROM time::timestamp)::int AS hour,
        COUNT(*)::text AS total,
        COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::text AS rain_hours
      FROM public.cuaca_jabar_silver_clean
      WHERE time::timestamp >= ${startTs}::timestamp
        AND time::timestamp <= ${endTs}::timestamp
      GROUP BY city, 2
      ORDER BY city, 2
    `,
  ]);

  const hourlyByCity = new Map<string, number[]>();
  for (const r of hourlyRows) {
    let arr = hourlyByCity.get(r.city);
    if (!arr) {
      arr = new Array<number>(24).fill(0);
      hourlyByCity.set(r.city, arr);
    }
    const tot = Number(r.total);
    const rh = Number(r.rain_hours);
    if (r.hour >= 0 && r.hour < 24) {
      arr[r.hour] = tot > 0 ? round1((rh * 100) / tot) : 0;
    }
  }

  let totalObs = 0;
  const cities: CityComparisonMetrics[] = cityRows.map((r) => {
    const cnt = Number(r.total_obs);
    const rh = Number(r.rain_hours);
    const pDen = Number(r.p_den);
    const pNum = Number(r.p_num);
    totalObs += cnt;
    return {
      city: r.city,
      statusAdministratif: r.status_administratif,
      region: r.region,
      elevationM: Number(r.elevation_m),
      totalObservations: cnt,
      rainHours: rh,
      rainFrequencyPct: cnt > 0 ? round2((rh * 100) / cnt) : 0,
      heavyRainHours: Number(r.heavy_hours),
      totalPrecipMm: Number(r.total_precip),
      maxHourlyMm: Number(r.max_precip),
      avgTempC: Number(r.avg_temp),
      avgHumidityPct: Number(r.avg_hum),
      avgVpdKpa: Number(r.avg_vpd),
      persistencePct: pDen > 0 ? round2((pNum * 100) / pDen) : 0,
      hourlyRainPct: hourlyByCity.get(r.city) ?? new Array<number>(24).fill(0),
    };
  });

  return {
    meta: {
      source: "supabase",
      startDate,
      endDate,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      totalObservations: totalObs,
      citiesCount: cities.length,
      cachedAt: new Date().toISOString(),
    },
    cities,
  };
}

export async function getComparisonData(params: {
  startDate: string;
  endDate: string;
}): Promise<ComparisonResponse> {
  const { startDate, endDate } = params;
  const cacheKey = `${isDatabaseConfigured() ? "db" : "snap"}:${startDate}:${endDate}`;
  const cache = getCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const data = isDatabaseConfigured()
    ? await querySupabaseComparison(startDate, endDate)
    : buildFromSnapshot(startDate, endDate);

  if (cache.size >= MAX_CACHE) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });

  return data;
}
