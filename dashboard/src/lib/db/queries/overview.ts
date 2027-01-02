import "server-only";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";
import snapshotData from "@/lib/data/overview-snapshot.json";
import type {
  CityRainSummary,
  HourlyRainPoint,
  MonthlyRainPoint,
  OverviewKpis,
  OverviewNarrative,
  OverviewResponse,
} from "@/lib/types/overview";

interface SnapshotSlice {
  kpis: OverviewKpis;
  hourly: HourlyRainPoint[];
  monthly: MonthlyRainPoint[];
  cities: CityRainSummary[];
}

type SnapshotMap = Record<string, Record<string, SnapshotSlice>>;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

declare global {
  var __overviewCache:
    | Map<string, { expiresAt: number; data: OverviewResponse }>
    | undefined;
}

function getCache() {
  if (!globalThis.__overviewCache) {
    globalThis.__overviewCache = new Map();
  }
  return globalThis.__overviewCache;
}

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export function formatPeriodLabelId(startDate: string, endDate: string): string {
  const formatOne = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    return `${d} ${SHORT_MONTHS_ID[m - 1] ?? m} ${y}`;
  };
  return `${formatOne(startDate)} – ${formatOne(endDate)}`;
}

function deriveNarrative(
  hourly: HourlyRainPoint[],
  cities: CityRainSummary[],
): OverviewNarrative {
  if (hourly.length === 0) {
    return {
      peakHour: 15,
      peakPct: 0,
      minHour: 7,
      minPct: 0,
      topCity: cities[0]?.city ?? null,
      topCityPct: cities[0]?.rainFrequencyPct ?? 0,
    };
  }

  let peak = hourly[0];
  let min = hourly[0];
  for (const pt of hourly) {
    if (pt.rainFrequencyPct > peak.rainFrequencyPct) peak = pt;
    if (pt.rainFrequencyPct < min.rainFrequencyPct) min = pt;
  }

  return {
    peakHour: peak.hour,
    peakPct: peak.rainFrequencyPct,
    minHour: min.hour,
    minPct: min.rainFrequencyPct,
    topCity: cities[0]?.city ?? null,
    topCityPct: cities[0]?.rainFrequencyPct ?? 0,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildFromSnapshot(
  city: string,
  startDate: string,
  endDate: string,
): OverviewResponse {
  const map = snapshotData as unknown as SnapshotMap;
  const periodKey = `${startDate}_${endDate}`;
  const periodBucket = map[periodKey];
  const slice = periodBucket?.[city];

  if (!slice) {
    return {
      meta: {
        source: "snapshot",
        city,
        startDate,
        endDate,
        periodLabel: formatPeriodLabelId(startDate, endDate),
        citiesCount: city === "all" ? 12 : 1,
        cachedAt: new Date().toISOString(),
        note: "Rentang tanggal kustom memerlukan koneksi Supabase (DATABASE_URL di .env.local). Gunakan preset 2024–2025, 2024, atau 2025 pada mode snapshot.",
      },
      kpis: {
        totalObservations: 0,
        rainHours: 0,
        rainFrequencyPct: 0,
        heavyRainHours: 0,
        heavyRainFrequencyPct: 0,
        maxHourlyMm: 0,
        maxHourlyCity: null,
        maxHourlyTime: null,
        rainPersistencePct: 0,
        persistencePairs: 0,
      },
      hourly: [],
      monthly: [],
      cities: [],
      narrative: deriveNarrative([], []),
    };
  }

  return {
    meta: {
      source: "snapshot",
      city,
      startDate,
      endDate,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      citiesCount: city === "all" ? slice.cities.length : 1,
      cachedAt: new Date().toISOString(),
      note: "Menampilkan snapshot terverifikasi lapisan Silver (2024–2025). Isi DATABASE_URL di dashboard/.env.local untuk kueri langsung ke Supabase.",
    },
    kpis: slice.kpis,
    hourly: slice.hourly,
    monthly: slice.monthly,
    cities: slice.cities,
    narrative: deriveNarrative(slice.hourly, slice.cities),
  };
}

async function querySupabaseOverview(
  city: string,
  startDate: string,
  endDate: string,
): Promise<OverviewResponse> {
  const sql = getSql();
  const startTs = `${startDate} 00:00:00`;
  const endTs = `${endDate} 23:59:59`;
  const cityFilter = city !== "all" ? sql`AND city = ${city}` : sql``;

  const [kpiRows, maxRows, hourlyRows, monthlyRows, cityRows] =
    await Promise.all([
      sql<
        {
          total_obs: string;
          rain_hours: string;
          heavy_hours: string;
          max_precip: string | null;
          persist_denom: string;
          persist_num: string;
        }[]
      >`
        WITH ordered AS (
          SELECT
            city,
            time::timestamp AS ts,
            precipitation,
            LAG(precipitation) OVER (PARTITION BY city ORDER BY time::timestamp) AS prev_p,
            LAG(time::timestamp) OVER (PARTITION BY city ORDER BY time::timestamp) AS prev_ts
          FROM public.cuaca_jabar_silver_clean
          WHERE time::timestamp >= ${startTs}::timestamp
            AND time::timestamp <= ${endTs}::timestamp
            ${cityFilter}
        )
        SELECT
          COUNT(*)::text AS total_obs,
          COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::text AS rain_hours,
          COALESCE(SUM(CASE WHEN precipitation > 10 THEN 1 ELSE 0 END), 0)::text AS heavy_hours,
          MAX(precipitation)::text AS max_precip,
          COALESCE(SUM(CASE WHEN prev_p > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS persist_denom,
          COALESCE(SUM(CASE WHEN prev_p > 0 AND precipitation > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS persist_num
        FROM ordered
      `,
      sql<{ city: string; ts: string; precipitation: string }[]>`
        SELECT
          city,
          TO_CHAR(time::timestamp, 'YYYY-MM-DD"T"HH24:MI') AS ts,
          precipitation::text AS precipitation
        FROM public.cuaca_jabar_silver_clean
        WHERE time::timestamp >= ${startTs}::timestamp
          AND time::timestamp <= ${endTs}::timestamp
          ${cityFilter}
        ORDER BY precipitation DESC, time::timestamp ASC
        LIMIT 1
      `,
      sql<{ hour: number; total: string; rain_hours: string }[]>`
        SELECT
          EXTRACT(HOUR FROM time::timestamp)::int AS hour,
          COUNT(*)::text AS total,
          COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::text AS rain_hours
        FROM public.cuaca_jabar_silver_clean
        WHERE time::timestamp >= ${startTs}::timestamp
          AND time::timestamp <= ${endTs}::timestamp
          ${cityFilter}
        GROUP BY 1
        ORDER BY 1
      `,
      sql<{ year: number; month: number; total: string; rain_hours: string }[]>`
        SELECT
          EXTRACT(YEAR FROM time::timestamp)::int AS year,
          EXTRACT(MONTH FROM time::timestamp)::int AS month,
          COUNT(*)::text AS total,
          COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::text AS rain_hours
        FROM public.cuaca_jabar_silver_clean
        WHERE time::timestamp >= ${startTs}::timestamp
          AND time::timestamp <= ${endTs}::timestamp
          ${cityFilter}
        GROUP BY 1, 2
        ORDER BY 1, 2
      `,
      sql<
        {
          city: string;
          status_administratif: string;
          region: string;
          latitude: string;
          longitude: string;
          elevation_m: string;
          total_obs: string;
          rain_hours: string;
          heavy_hours: string;
          total_precip: string;
          max_precip: string;
        }[]
      >`
        SELECT
          city,
          MAX(status_administratif) AS status_administratif,
          MAX(region) AS region,
          AVG(latitude)::text AS latitude,
          AVG(longitude)::text AS longitude,
          AVG(elevation_m)::text AS elevation_m,
          COUNT(*)::text AS total_obs,
          COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::text AS rain_hours,
          COALESCE(SUM(CASE WHEN precipitation > 10 THEN 1 ELSE 0 END), 0)::text AS heavy_hours,
          COALESCE(ROUND(SUM(precipitation)::numeric, 2), 0)::text AS total_precip,
          COALESCE(ROUND(MAX(precipitation)::numeric, 2), 0)::text AS max_precip
        FROM public.cuaca_jabar_silver_clean
        WHERE time::timestamp >= ${startTs}::timestamp
          AND time::timestamp <= ${endTs}::timestamp
        GROUP BY city
        ORDER BY (COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::float / NULLIF(COUNT(*), 0)) DESC
      `,
    ]);

  const k = kpiRows[0];
  const total = Number(k?.total_obs ?? 0);
  const rainHours = Number(k?.rain_hours ?? 0);
  const heavyHours = Number(k?.heavy_hours ?? 0);
  const maxPrecip = round2(Number(k?.max_precip ?? 0));
  const persistDenom = Number(k?.persist_denom ?? 0);
  const persistNum = Number(k?.persist_num ?? 0);
  const maxRow = maxRows[0];

  const kpis: OverviewKpis = {
    totalObservations: total,
    rainHours,
    rainFrequencyPct: total > 0 ? round2((rainHours * 100) / total) : 0,
    heavyRainHours: heavyHours,
    heavyRainFrequencyPct: total > 0 ? round2((heavyHours * 100) / total) : 0,
    maxHourlyMm: maxPrecip,
    maxHourlyCity: maxRow?.city ?? null,
    maxHourlyTime: maxRow?.ts ?? null,
    rainPersistencePct:
      persistDenom > 0 ? round2((persistNum * 100) / persistDenom) : 0,
    persistencePairs: persistDenom,
  };

  const hourly: HourlyRainPoint[] = hourlyRows.map((row) => {
    const t = Number(row.total);
    const r = Number(row.rain_hours);
    return {
      hour: row.hour,
      total: t,
      rainHours: r,
      rainFrequencyPct: t > 0 ? round2((r * 100) / t) : 0,
    };
  });

  const monthly: MonthlyRainPoint[] = monthlyRows.map((row) => {
    const t = Number(row.total);
    const r = Number(row.rain_hours);
    return {
      year: row.year,
      month: row.month,
      total: t,
      rainHours: r,
      rainFrequencyPct: t > 0 ? round2((r * 100) / t) : 0,
    };
  });

  const cities: CityRainSummary[] = cityRows.map((row) => {
    const t = Number(row.total_obs);
    const r = Number(row.rain_hours);
    return {
      city: row.city,
      statusAdministratif: row.status_administratif,
      region: row.region,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      elevationM: Number(row.elevation_m),
      totalObservations: t,
      rainHours: r,
      rainFrequencyPct: t > 0 ? round2((r * 100) / t) : 0,
      heavyRainHours: Number(row.heavy_hours),
      totalPrecipMm: Number(row.total_precip),
      maxHourlyMm: Number(row.max_precip),
    };
  });

  return {
    meta: {
      source: "supabase",
      city,
      startDate,
      endDate,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      citiesCount: city === "all" ? cities.length : 1,
      cachedAt: new Date().toISOString(),
    },
    kpis,
    hourly,
    monthly,
    cities,
    narrative: deriveNarrative(hourly, cities),
  };
}

export async function getOverviewData(params: {
  city?: string;
  startDate: string;
  endDate: string;
}): Promise<OverviewResponse> {
  const city = params.city && params.city !== "" ? params.city : "all";
  const { startDate, endDate } = params;
  const cacheKey = `${isDatabaseConfigured() ? "db" : "snap"}:${city}:${startDate}:${endDate}`;
  const cache = getCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const data = isDatabaseConfigured()
    ? await querySupabaseOverview(city, startDate, endDate)
    : buildFromSnapshot(city, startDate, endDate);

  if (cache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });

  return data;
}
