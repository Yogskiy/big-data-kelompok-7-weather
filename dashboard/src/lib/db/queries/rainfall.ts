import "server-only";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";
import { formatPeriodLabelId } from "@/lib/db/queries/overview";
import rainfallSnapshotData from "@/lib/data/rainfall-snapshot.json";
import type {
  CityPersistenceItem,
  ExtremeRainEvent,
  RainCategoryBucket,
  RainfallKpis,
  RainfallResponse,
} from "@/lib/types/rainfall";

interface RainfallSnapshotSlice {
  kpis: RainfallKpis;
  categories: RainCategoryBucket[];
  extremes: ExtremeRainEvent[];
  cityPersistence: CityPersistenceItem[];
}

type RainfallSnapshotStore = Record<
  string,
  Record<string, RainfallSnapshotSlice>
>;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE = 100;

declare global {
  var __rainfallCache:
    | Map<string, { expiresAt: number; data: RainfallResponse }>
    | undefined;
}

function getCache() {
  if (!globalThis.__rainfallCache) {
    globalThis.__rainfallCache = new Map();
  }
  return globalThis.__rainfallCache;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildFromSnapshot(
  city: string,
  startDate: string,
  endDate: string,
): RainfallResponse {
  const store = rainfallSnapshotData as unknown as RainfallSnapshotStore;
  const slice = store[`${startDate}_${endDate}`]?.[city];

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
        extremeHours: 0,
        heavyHours: 0,
        veryHeavyHours: 0,
        persistencePct: 0,
        persistencePairs: 0,
        continuedPairs: 0,
        maxHourlyMm: 0,
        maxHourlyCity: null,
        maxHourlyTime: null,
      },
      categories: [],
      extremes: [],
      cityPersistence: [],
    };
  }

  return {
    meta: {
      source: "snapshot",
      city,
      startDate,
      endDate,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      citiesCount: city === "all" ? 12 : 1,
      cachedAt: new Date().toISOString(),
      note: "Menampilkan snapshot terverifikasi lapisan Silver (2024–2025).",
    },
    kpis: slice.kpis,
    categories: slice.categories,
    extremes: slice.extremes,
    cityPersistence: slice.cityPersistence,
  };
}

async function querySupabaseRainfall(
  city: string,
  startDate: string,
  endDate: string,
): Promise<RainfallResponse> {
  const sql = getSql();
  const startTs = `${startDate} 00:00:00`;
  const endTs = `${endDate} 23:59:59`;
  const cityFilter = city !== "all" ? sql`AND city = ${city}` : sql``;

  const [summaryRows, extremeRows, persistRows] = await Promise.all([
    sql<
      {
        total_obs: string;
        c_kering: string;
        c_ringan: string;
        c_sedang: string;
        c_lebat: string;
        c_sangat_lebat: string;
        max_p: string | null;
        p_den: string;
        p_num: string;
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
        COALESCE(SUM(CASE WHEN precipitation = 0 THEN 1 ELSE 0 END), 0)::text AS c_kering,
        COALESCE(SUM(CASE WHEN precipitation > 0 AND precipitation <= 5 THEN 1 ELSE 0 END), 0)::text AS c_ringan,
        COALESCE(SUM(CASE WHEN precipitation > 5 AND precipitation <= 10 THEN 1 ELSE 0 END), 0)::text AS c_sedang,
        COALESCE(SUM(CASE WHEN precipitation > 10 AND precipitation <= 20 THEN 1 ELSE 0 END), 0)::text AS c_lebat,
        COALESCE(SUM(CASE WHEN precipitation > 20 THEN 1 ELSE 0 END), 0)::text AS c_sangat_lebat,
        MAX(precipitation)::text AS max_p,
        COALESCE(SUM(CASE WHEN prev_p > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS p_den,
        COALESCE(SUM(CASE WHEN prev_p > 0 AND precipitation > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS p_num
      FROM ordered
    `,
    sql<
      {
        city: string;
        ts: string;
        precip: string;
        weather_label: string | null;
        temp_c: string | null;
      }[]
    >`
      SELECT
        city,
        TO_CHAR(time::timestamp, 'YYYY-MM-DD"T"HH24:MI') AS ts,
        ROUND(precipitation::numeric, 2)::text AS precip,
        weather_label,
        ROUND(temperature_2m::numeric, 1)::text AS temp_c
      FROM public.cuaca_jabar_silver_clean
      WHERE time::timestamp >= ${startTs}::timestamp
        AND time::timestamp <= ${endTs}::timestamp
        ${cityFilter}
        AND precipitation > 0
      ORDER BY precipitation DESC, time::timestamp ASC
      LIMIT 12
    `,
    sql<
      {
        city: string;
        p_den: string;
        p_num: string;
        extreme_h: string;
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
      )
      SELECT
        city,
        COALESCE(SUM(CASE WHEN prev_p > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS p_den,
        COALESCE(SUM(CASE WHEN prev_p > 0 AND precipitation > 0 AND ts - prev_ts = interval '1 hour' THEN 1 ELSE 0 END), 0)::text AS p_num,
        COALESCE(SUM(CASE WHEN precipitation > 10 THEN 1 ELSE 0 END), 0)::text AS extreme_h
      FROM ordered
      GROUP BY city
    `,
  ]);

  const s = summaryRows[0];
  const total = Number(s?.total_obs ?? 0);
  const cKering = Number(s?.c_kering ?? 0);
  const cRingan = Number(s?.c_ringan ?? 0);
  const cSedang = Number(s?.c_sedang ?? 0);
  const cLebat = Number(s?.c_lebat ?? 0);
  const cSangatLebat = Number(s?.c_sangat_lebat ?? 0);
  const pDen = Number(s?.p_den ?? 0);
  const pNum = Number(s?.p_num ?? 0);

  const categories: RainCategoryBucket[] = [
    {
      key: "kering",
      label: "Kering",
      rangeLabel: "0 mm/jam",
      hours: cKering,
      sharePct: total > 0 ? round2((cKering * 100) / total) : 0,
    },
    {
      key: "ringan",
      label: "Hujan ringan",
      rangeLabel: "0,1–5 mm/jam",
      hours: cRingan,
      sharePct: total > 0 ? round2((cRingan * 100) / total) : 0,
    },
    {
      key: "sedang",
      label: "Hujan sedang",
      rangeLabel: "5,1–10 mm/jam",
      hours: cSedang,
      sharePct: total > 0 ? round2((cSedang * 100) / total) : 0,
    },
    {
      key: "lebat",
      label: "Hujan lebat",
      rangeLabel: "10,1–20 mm/jam",
      hours: cLebat,
      sharePct: total > 0 ? round2((cLebat * 100) / total) : 0,
    },
    {
      key: "sangat_lebat",
      label: "Hujan sangat lebat",
      rangeLabel: "> 20 mm/jam",
      hours: cSangatLebat,
      sharePct: total > 0 ? round2((cSangatLebat * 100) / total) : 0,
    },
  ];

  const extremes: ExtremeRainEvent[] = extremeRows.map((r) => ({
    city: r.city,
    time: r.ts,
    precipitationMm: Number(r.precip),
    weatherLabel: r.weather_label ?? "",
    tempC: Number(r.temp_c ?? 0),
  }));

  const cityPersistence: CityPersistenceItem[] = persistRows
    .map((r) => {
      const den = Number(r.p_den);
      const num = Number(r.p_num);
      return {
        city: r.city,
        persistencePairs: den,
        continuedPairs: num,
        persistencePct: den > 0 ? round2((num * 100) / den) : 0,
        extremeHours: Number(r.extreme_h),
      };
    })
    .sort((a, b) => b.persistencePct - a.persistencePct);

  const peak = extremes[0] ?? null;

  return {
    meta: {
      source: "supabase",
      city,
      startDate,
      endDate,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      citiesCount: city === "all" ? cityPersistence.length : 1,
      cachedAt: new Date().toISOString(),
    },
    kpis: {
      totalObservations: total,
      rainHours: total - cKering,
      extremeHours: cLebat + cSangatLebat,
      heavyHours: cLebat,
      veryHeavyHours: cSangatLebat,
      persistencePct: pDen > 0 ? round2((pNum * 100) / pDen) : 0,
      persistencePairs: pDen,
      continuedPairs: pNum,
      maxHourlyMm: round2(Number(s?.max_p ?? 0)),
      maxHourlyCity: peak?.city ?? null,
      maxHourlyTime: peak?.time ?? null,
    },
    categories,
    extremes,
    cityPersistence,
  };
}

export async function getRainfallData(params: {
  city?: string;
  startDate: string;
  endDate: string;
}): Promise<RainfallResponse> {
  const city = params.city && params.city !== "" ? params.city : "all";
  const { startDate, endDate } = params;

  const cacheKey = `${isDatabaseConfigured() ? "db" : "snap"}:${city}:${startDate}:${endDate}`;
  const cache = getCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const data = isDatabaseConfigured()
    ? await querySupabaseRainfall(city, startDate, endDate)
    : buildFromSnapshot(city, startDate, endDate);

  if (cache.size >= MAX_CACHE) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });

  return data;
}
