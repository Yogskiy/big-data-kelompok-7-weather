import "server-only";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";
import { formatPeriodLabelId } from "@/lib/db/queries/overview";
import temporalSnapshotData from "@/lib/data/temporal-snapshot.json";
import {
  HOUR_BANDS,
  type HeatmapCellTuple,
  type HourBandId,
  type MonthlyCombinedPoint,
  type TemporalHourlyPoint,
  type TemporalKpis,
  type TemporalResponse,
} from "@/lib/types/temporal";
import type { MonthlyRainPoint } from "@/lib/types/overview";

interface TemporalSnapshotSlice {
  totalObservations: number;
  hourly: TemporalHourlyPoint[];
  monthlyCombined: MonthlyCombinedPoint[];
  monthlyByYear: MonthlyRainPoint[];
  heatmap: HeatmapCellTuple[];
}

type TemporalSnapshotStore = Record<
  string,
  Record<string, TemporalSnapshotSlice>
>;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE = 100;

declare global {
  var __temporalCache:
    | Map<string, { expiresAt: number; data: TemporalResponse }>
    | undefined;
}

function getCache() {
  if (!globalThis.__temporalCache) {
    globalThis.__temporalCache = new Map();
  }
  return globalThis.__temporalCache;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function getBandMeta(bandId: HourBandId) {
  return HOUR_BANDS.find((b) => b.id === bandId) ?? HOUR_BANDS[0];
}

function deriveTemporalKpis(
  totalObservations: number,
  hourly: TemporalHourlyPoint[],
  monthlyCombined: MonthlyCombinedPoint[],
): TemporalKpis {
  const activeHours = hourly.filter((h) => h.total > 0);
  let peak = activeHours[0] ?? { hour: 15, rainFrequencyPct: 0 };
  let min = activeHours[0] ?? { hour: 7, rainFrequencyPct: 0 };
  for (const h of activeHours) {
    if (h.rainFrequencyPct > peak.rainFrequencyPct) peak = h;
    if (h.rainFrequencyPct < min.rainFrequencyPct) min = h;
  }

  let wettest = monthlyCombined[0] ?? { month: 1, rainFrequencyPct: 0 };
  let driest = monthlyCombined[0] ?? { month: 7, rainFrequencyPct: 0 };
  for (const m of monthlyCombined) {
    if (m.rainFrequencyPct > wettest.rainFrequencyPct) wettest = m;
    if (m.rainFrequencyPct < driest.rainFrequencyPct) driest = m;
  }

  // Temukan jendela 3 jam berturut-turut dengan rata-rata frekuensi hujan terendah
  let bestStart = min.hour;
  let bestAvg = min.rainFrequencyPct;
  if (activeHours.length >= 3) {
    bestAvg = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= activeHours.length - 3; i++) {
      const avg =
        (activeHours[i].rainFrequencyPct +
          activeHours[i + 1].rainFrequencyPct +
          activeHours[i + 2].rainFrequencyPct) /
        3;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestStart = activeHours[i].hour;
      }
    }
  }
  const bestEnd = (bestStart + 3) % 24;
  const bestOutdoorWindowLabel = `${String(bestStart).padStart(2, "0")}.00–${String(bestEnd).padStart(2, "0")}.00 WIB`;

  return {
    totalObservations,
    peakHour: peak.hour,
    peakHourPct: peak.rainFrequencyPct,
    minHour: min.hour,
    minHourPct: min.rainFrequencyPct,
    wettestMonth: wettest.month,
    wettestMonthPct: wettest.rainFrequencyPct,
    driestMonth: driest.month,
    driestMonthPct: driest.rainFrequencyPct,
    bestOutdoorWindowLabel,
    bestOutdoorWindowPct: round1(bestAvg),
  };
}

function applyBandToSnapshot(
  slice: TemporalSnapshotSlice,
  bandId: HourBandId,
): {
  totalObservations: number;
  hourly: TemporalHourlyPoint[];
  monthlyCombined: MonthlyCombinedPoint[];
  monthlyByYear: MonthlyRainPoint[];
  heatmap: HeatmapCellTuple[];
} {
  if (bandId === "all") return slice;
  const band = getBandMeta(bandId);

  const hourly = slice.hourly.filter(
    (h) => h.hour >= band.startHour && h.hour <= band.endHour,
  );
  const heatmap = slice.heatmap.filter(
    (cell) => cell[1] >= band.startHour && cell[1] <= band.endHour,
  );

  // Re-aggregate monthlyCombined from filtered heatmap cells for exact hour-band consistency
  const moAcc = new Map<number, { total: number; rain: number }>();
  let totalObs = 0;
  for (const [m, , , rainH, tot] of heatmap) {
    totalObs += tot;
    const prev = moAcc.get(m) ?? { total: 0, rain: 0 };
    prev.total += tot;
    prev.rain += rainH;
    moAcc.set(m, prev);
  }

  const monthlyCombined: MonthlyCombinedPoint[] = Array.from(moAcc.entries())
    .sort((a, b) => a[0] - b[0])
    .filter(([, v]) => v.total > 0)
    .map(([month, v]) => ({
      month,
      total: v.total,
      rainHours: v.rain,
      rainFrequencyPct: round2((v.rain * 100) / v.total),
    }));

  return {
    totalObservations: totalObs,
    hourly,
    monthlyCombined,
    monthlyByYear: slice.monthlyByYear,
    heatmap,
  };
}

function buildFromSnapshot(
  city: string,
  startDate: string,
  endDate: string,
  hourBand: HourBandId,
): TemporalResponse {
  const store = temporalSnapshotData as unknown as TemporalSnapshotStore;
  const band = getBandMeta(hourBand);
  const rawSlice = store[`${startDate}_${endDate}`]?.[city];

  if (!rawSlice) {
    return {
      meta: {
        source: "snapshot",
        city,
        startDate,
        endDate,
        hourBand,
        hourBandLabel: band.label,
        periodLabel: formatPeriodLabelId(startDate, endDate),
        citiesCount: city === "all" ? 12 : 1,
        cachedAt: new Date().toISOString(),
        note: "Rentang tanggal kustom memerlukan koneksi Supabase (DATABASE_URL di .env.local). Gunakan preset 2024–2025, 2024, atau 2025 pada mode snapshot.",
      },
      kpis: deriveTemporalKpis(0, [], []),
      hourly: [],
      monthlyCombined: [],
      monthlyByYear: [],
      heatmap: [],
    };
  }

  const filtered = applyBandToSnapshot(rawSlice, hourBand);
  return {
    meta: {
      source: "snapshot",
      city,
      startDate,
      endDate,
      hourBand,
      hourBandLabel: band.label,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      citiesCount: city === "all" ? 12 : 1,
      cachedAt: new Date().toISOString(),
      note: "Menampilkan snapshot terverifikasi lapisan Silver (2024–2025).",
    },
    kpis: deriveTemporalKpis(
      filtered.totalObservations,
      filtered.hourly,
      filtered.monthlyCombined,
    ),
    hourly: filtered.hourly,
    monthlyCombined: filtered.monthlyCombined,
    monthlyByYear: filtered.monthlyByYear,
    heatmap: filtered.heatmap,
  };
}

async function querySupabaseTemporal(
  city: string,
  startDate: string,
  endDate: string,
  hourBand: HourBandId,
): Promise<TemporalResponse> {
  const sql = getSql();
  const band = getBandMeta(hourBand);
  const startTs = `${startDate} 00:00:00`;
  const endTs = `${endDate} 23:59:59`;
  const cityFilter = city !== "all" ? sql`AND city = ${city}` : sql``;
  const hourFilter =
    hourBand !== "all"
      ? sql`AND EXTRACT(HOUR FROM time::timestamp)::int BETWEEN ${band.startHour} AND ${band.endHour}`
      : sql``;

  const rows = await sql<
    {
      year: number;
      month: number;
      hour: number;
      total: string;
      rain_hours: string;
      sum_precip: string;
    }[]
  >`
    SELECT
      EXTRACT(YEAR FROM time::timestamp)::int AS year,
      EXTRACT(MONTH FROM time::timestamp)::int AS month,
      EXTRACT(HOUR FROM time::timestamp)::int AS hour,
      COUNT(*)::text AS total,
      COALESCE(SUM(CASE WHEN precipitation > 0 THEN 1 ELSE 0 END), 0)::text AS rain_hours,
      COALESCE(ROUND(SUM(precipitation)::numeric, 2), 0)::text AS sum_precip
    FROM public.cuaca_jabar_silver_clean
    WHERE time::timestamp >= ${startTs}::timestamp
      AND time::timestamp <= ${endTs}::timestamp
      ${cityFilter}
      ${hourFilter}
    GROUP BY 1, 2, 3
    ORDER BY 1, 2, 3
  `;

  let totalObs = 0;
  const hrMap = new Map<number, { total: number; rain: number; precip: number }>();
  const moMap = new Map<number, { total: number; rain: number }>();
  const yrMoMap = new Map<string, { year: number; month: number; total: number; rain: number }>();
  const hmMap = new Map<string, { month: number; hour: number; total: number; rain: number }>();

  for (const r of rows) {
    const cnt = Number(r.total);
    const rain = Number(r.rain_hours);
    const precip = Number(r.sum_precip);
    totalObs += cnt;

    const hPrev = hrMap.get(r.hour) ?? { total: 0, rain: 0, precip: 0 };
    hPrev.total += cnt;
    hPrev.rain += rain;
    hPrev.precip += precip;
    hrMap.set(r.hour, hPrev);

    const mPrev = moMap.get(r.month) ?? { total: 0, rain: 0 };
    mPrev.total += cnt;
    mPrev.rain += rain;
    moMap.set(r.month, mPrev);

    const ymKey = `${r.year}-${r.month}`;
    const ymPrev = yrMoMap.get(ymKey) ?? {
      year: r.year,
      month: r.month,
      total: 0,
      rain: 0,
    };
    ymPrev.total += cnt;
    ymPrev.rain += rain;
    yrMoMap.set(ymKey, ymPrev);

    const hmKey = `${r.month}-${r.hour}`;
    const hmPrev = hmMap.get(hmKey) ?? {
      month: r.month,
      hour: r.hour,
      total: 0,
      rain: 0,
    };
    hmPrev.total += cnt;
    hmPrev.rain += rain;
    hmMap.set(hmKey, hmPrev);
  }

  const hourly: TemporalHourlyPoint[] = [];
  for (let h = band.startHour; h <= band.endHour; h++) {
    const v = hrMap.get(h);
    hourly.push({
      hour: h,
      total: v?.total ?? 0,
      rainHours: v?.rain ?? 0,
      rainFrequencyPct: v && v.total > 0 ? round2((v.rain * 100) / v.total) : 0,
      avgPrecipMm: v && v.total > 0 ? Math.round((v.precip / v.total) * 1000) / 1000 : 0,
    });
  }

  const monthlyCombined: MonthlyCombinedPoint[] = Array.from(moMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([month, v]) => ({
      month,
      total: v.total,
      rainHours: v.rain,
      rainFrequencyPct: v.total > 0 ? round2((v.rain * 100) / v.total) : 0,
    }));

  const monthlyByYear: MonthlyRainPoint[] = Array.from(yrMoMap.values())
    .sort((a, b) => (a.year !== b.year ? a.year - b.year : a.month - b.month))
    .map((v) => ({
      year: v.year,
      month: v.month,
      total: v.total,
      rainHours: v.rain,
      rainFrequencyPct: v.total > 0 ? round2((v.rain * 100) / v.total) : 0,
    }));

  const heatmap: HeatmapCellTuple[] = [];
  for (let m = 1; m <= 12; m++) {
    for (let h = band.startHour; h <= band.endHour; h++) {
      const v = hmMap.get(`${m}-${h}`);
      const pct = v && v.total > 0 ? round1((v.rain * 100) / v.total) : 0;
      heatmap.push([m, h, pct, v?.rain ?? 0, v?.total ?? 0]);
    }
  }

  return {
    meta: {
      source: "supabase",
      city,
      startDate,
      endDate,
      hourBand,
      hourBandLabel: band.label,
      periodLabel: formatPeriodLabelId(startDate, endDate),
      citiesCount: city === "all" ? 12 : 1,
      cachedAt: new Date().toISOString(),
    },
    kpis: deriveTemporalKpis(totalObs, hourly, monthlyCombined),
    hourly,
    monthlyCombined,
    monthlyByYear,
    heatmap,
  };
}

export async function getTemporalData(params: {
  city?: string;
  startDate: string;
  endDate: string;
  hourBand?: HourBandId;
}): Promise<TemporalResponse> {
  const city = params.city && params.city !== "" ? params.city : "all";
  const hourBand: HourBandId = params.hourBand ?? "all";
  const { startDate, endDate } = params;

  const cacheKey = `${isDatabaseConfigured() ? "db" : "snap"}:${city}:${startDate}:${endDate}:${hourBand}`;
  const cache = getCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const data = isDatabaseConfigured()
    ? await querySupabaseTemporal(city, startDate, endDate, hourBand)
    : buildFromSnapshot(city, startDate, endDate, hourBand);

  if (cache.size >= MAX_CACHE) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });

  return data;
}
