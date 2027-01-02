import "server-only";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";
import { formatPeriodLabelId } from "@/lib/db/queries/overview";
import mapSnapshotData from "@/lib/data/map-snapshot.json";
import type { CityDetailMetrics, MapResponse } from "@/lib/types/map";

interface MapSnapshotBucket {
  totalObservations: number;
  cities: CityDetailMetrics[];
}

type MapSnapshotStore = Record<string, MapSnapshotBucket>;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE = 60;

declare global {
  var __mapCache:
    | Map<string, { expiresAt: number; data: MapResponse }>
    | undefined;
}

function getCache() {
  if (!globalThis.__mapCache) {
    globalThis.__mapCache = new Map();
  }
  return globalThis.__mapCache;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeRange(cities: CityDetailMetrics[]) {
  if (cities.length === 0) {
    return {
      minRainFreqPct: 0,
      maxRainFreqPct: 0,
      topCity: null,
      lowestCity: null,
    };
  }
  const sorted = [...cities].sort(
    (a, b) => b.rainFrequencyPct - a.rainFrequencyPct,
  );
  return {
    minRainFreqPct: sorted[sorted.length - 1].rainFrequencyPct,
    maxRainFreqPct: sorted[0].rainFrequencyPct,
    topCity: sorted[0].city,
    lowestCity: sorted[sorted.length - 1].city,
  };
}

function buildFromSnapshot(startDate: string, endDate: string): MapResponse {
  const store = mapSnapshotData as unknown as MapSnapshotStore;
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
      range: computeRange([]),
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
    range: computeRange(bucket.cities),
    cities: bucket.cities,
  };
}

async function querySupabaseMap(
  startDate: string,
  endDate: string,
): Promise<MapResponse> {
  const sql = getSql();
  const startTs = `${startDate} 00:00:00`;
  const endTs = `${endDate} 23:59:59`;

  const rows = await sql<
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
      avg_temp: string;
      avg_hum: string;
      avg_vpd: string;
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
      COALESCE(ROUND(MAX(precipitation)::numeric, 2), 0)::text AS max_precip,
      COALESCE(ROUND(AVG(temperature_2m)::numeric, 2), 0)::text AS avg_temp,
      COALESCE(ROUND(AVG(relative_humidity_2m)::numeric, 1), 0)::text AS avg_hum,
      COALESCE(ROUND(AVG(vapour_pressure_deficit)::numeric, 2), 0)::text AS avg_vpd
    FROM public.cuaca_jabar_silver_clean
    WHERE time::timestamp >= ${startTs}::timestamp
      AND time::timestamp <= ${endTs}::timestamp
    GROUP BY city
    ORDER BY (COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::float / NULLIF(COUNT(*), 0)) DESC
  `;

  let totalObservations = 0;
  const cities: CityDetailMetrics[] = rows.map((row) => {
    const t = Number(row.total_obs);
    const r = Number(row.rain_hours);
    totalObservations += t;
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
      avgTempC: Number(row.avg_temp),
      avgHumidityPct: Number(row.avg_hum),
      avgVpdKpa: Number(row.avg_vpd),
    };
  });

  return {
    meta: {
      source: "supabase",
      startDate,
      endDate,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      totalObservations,
      citiesCount: cities.length,
      cachedAt: new Date().toISOString(),
    },
    range: computeRange(cities),
    cities,
  };
}

export async function getMapData(params: {
  startDate: string;
  endDate: string;
}): Promise<MapResponse> {
  const { startDate, endDate } = params;
  const cacheKey = `${isDatabaseConfigured() ? "db" : "snap"}:${startDate}:${endDate}`;
  const cache = getCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const data = isDatabaseConfigured()
    ? await querySupabaseMap(startDate, endDate)
    : buildFromSnapshot(startDate, endDate);

  if (cache.size >= MAX_CACHE) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });

  return data;
}
