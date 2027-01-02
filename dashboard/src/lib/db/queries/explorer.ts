import "server-only";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";
import explorerSnapshotData from "@/lib/data/explorer-snapshot.json";
import type {
  ExplorerRainCategory,
  ExplorerResponse,
  ExplorerRow,
  ExplorerSortField,
} from "@/lib/types/explorer";

export interface ExplorerQueryParams {
  city: string;
  startDate: string;
  endDate: string;
  rainCategory: ExplorerRainCategory;
  search: string;
  sortBy: ExplorerSortField;
  sortDir: "asc" | "desc";
  page: number;
  pageSize: number;
}

function matchesRainCategory(
  precipMm: number,
  category: ExplorerRainCategory,
): boolean {
  switch (category) {
    case "kering":
      return precipMm === 0;
    case "ringan":
      return precipMm > 0 && precipMm <= 5;
    case "sedang":
      return precipMm > 5 && precipMm <= 10;
    case "lebat":
      return precipMm > 10 && precipMm <= 20;
    case "sangat_lebat":
      return precipMm > 20;
    default:
      return true;
  }
}

function compareRows(
  a: ExplorerRow,
  b: ExplorerRow,
  sortBy: ExplorerSortField,
  sortDir: "asc" | "desc",
): number {
  let cmp = 0;
  switch (sortBy) {
    case "city":
      cmp = a.city.localeCompare(b.city);
      break;
    case "precipitation":
      cmp = a.precipitationMm - b.precipitationMm;
      break;
    case "temperature":
      cmp = a.temperatureC - b.temperatureC;
      break;
    case "humidity":
      cmp = a.humidityPct - b.humidityPct;
      break;
    case "wind":
      cmp = a.windSpeedKmh - b.windSpeedKmh;
      break;
    case "time":
    default:
      cmp = a.time.localeCompare(b.time);
      break;
  }
  return sortDir === "asc" ? cmp : -cmp;
}

function filterSnapshot(params: ExplorerQueryParams): ExplorerRow[] {
  const all = explorerSnapshotData as unknown as ExplorerRow[];
  const minTs = `${params.startDate}T00:00`;
  const maxTs = `${params.endDate}T23:59`;
  const q = params.search.trim().toLowerCase();

  return all
    .filter((row) => {
      if (params.city !== "all" && row.city !== params.city) return false;
      if (row.time < minTs || row.time > maxTs) return false;
      if (!matchesRainCategory(row.precipitationMm, params.rainCategory)) {
        return false;
      }
      if (q) {
        const hay = `${row.city} ${row.region} ${row.time} ${row.weatherLabel} ${row.rainIntensityCategory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => compareRows(a, b, params.sortBy, params.sortDir));
}

async function querySupabaseExplorer(
  params: ExplorerQueryParams,
  forCsv = false,
): Promise<{ totalRows: number; rows: ExplorerRow[] }> {
  const sql = getSql();
  const startTs = `${params.startDate} 00:00:00`;
  const endTs = `${params.endDate} 23:59:59`;
  const cityClause =
    params.city !== "all" ? sql`AND city = ${params.city}` : sql``;

  const rainClause =
    params.rainCategory === "kering"
      ? sql`AND precipitation = 0`
      : params.rainCategory === "ringan"
        ? sql`AND precipitation > 0 AND precipitation <= 5`
        : params.rainCategory === "sedang"
          ? sql`AND precipitation > 5 AND precipitation <= 10`
          : params.rainCategory === "lebat"
            ? sql`AND precipitation > 10 AND precipitation <= 20`
            : params.rainCategory === "sangat_lebat"
              ? sql`AND precipitation > 20`
              : sql``;

  const q = params.search.trim();
  const searchPattern = `%${q}%`;
  const searchClause = q
    ? sql`AND (city ILIKE ${searchPattern} OR region ILIKE ${searchPattern} OR COALESCE(weather_label, '') ILIKE ${searchPattern} OR COALESCE(rain_intensity_category, '') ILIKE ${searchPattern})`
    : sql``;

  // Allowlist-only ORDER BY (never interpolates user input directly)
  const orderCol =
    params.sortBy === "city"
      ? params.sortDir === "asc"
        ? sql`city ASC, time::timestamp DESC`
        : sql`city DESC, time::timestamp DESC`
      : params.sortBy === "precipitation"
        ? params.sortDir === "asc"
          ? sql`precipitation ASC, time::timestamp DESC`
          : sql`precipitation DESC, time::timestamp DESC`
        : params.sortBy === "temperature"
          ? params.sortDir === "asc"
            ? sql`temperature_2m ASC, time::timestamp DESC`
            : sql`temperature_2m DESC, time::timestamp DESC`
          : params.sortBy === "humidity"
            ? params.sortDir === "asc"
              ? sql`relative_humidity_2m ASC, time::timestamp DESC`
              : sql`relative_humidity_2m DESC, time::timestamp DESC`
            : params.sortBy === "wind"
              ? params.sortDir === "asc"
                ? sql`wind_speed_10m ASC, time::timestamp DESC`
                : sql`wind_speed_10m DESC, time::timestamp DESC`
              : params.sortDir === "asc"
                ? sql`time::timestamp ASC, city ASC`
                : sql`time::timestamp DESC, city ASC`;

  const limit = forCsv ? 5000 : params.pageSize;
  const offset = forCsv ? 0 : (params.page - 1) * params.pageSize;

  const [countRows, dataRows] = await Promise.all([
    sql<{ total: string }[]>`
      SELECT COUNT(*)::text AS total
      FROM public.cuaca_jabar_silver_clean
      WHERE time::timestamp >= ${startTs}::timestamp
        AND time::timestamp <= ${endTs}::timestamp
        ${cityClause}
        ${rainClause}
        ${searchClause}
    `,
    sql<
      {
        city: string;
        status_administratif: string;
        region: string;
        ts: string;
        temp_c: string;
        rh: number;
        precip_mm: string;
        prob_pct: string;
        wind_kmh: string;
        pressure_hpa: string;
        vpd_kpa: string;
        weather_code: number;
        weather_label: string | null;
        rain_cat: string | null;
      }[]
    >`
      SELECT
        city,
        status_administratif,
        region,
        TO_CHAR(time::timestamp, 'YYYY-MM-DD"T"HH24:MI') AS ts,
        ROUND(temperature_2m::numeric, 1)::text AS temp_c,
        relative_humidity_2m::int AS rh,
        ROUND(precipitation::numeric, 2)::text AS precip_mm,
        ROUND(COALESCE(precipitation_probability, 0)::numeric, 0)::text AS prob_pct,
        ROUND(wind_speed_10m::numeric, 1)::text AS wind_kmh,
        ROUND(surface_pressure::numeric, 1)::text AS pressure_hpa,
        ROUND(vapour_pressure_deficit::numeric, 2)::text AS vpd_kpa,
        weather_code::int AS weather_code,
        weather_label,
        rain_intensity_category AS rain_cat
      FROM public.cuaca_jabar_silver_clean
      WHERE time::timestamp >= ${startTs}::timestamp
        AND time::timestamp <= ${endTs}::timestamp
        ${cityClause}
        ${rainClause}
        ${searchClause}
      ORDER BY ${orderCol}
      LIMIT ${limit}
      OFFSET ${offset}
    `,
  ]);

  const rows: ExplorerRow[] = dataRows.map((r) => ({
    city: r.city,
    statusAdministratif: r.status_administratif,
    region: r.region,
    time: r.ts,
    temperatureC: Number(r.temp_c),
    humidityPct: Number(r.rh),
    precipitationMm: Number(r.precip_mm),
    precipProbPct: Number(r.prob_pct),
    windSpeedKmh: Number(r.wind_kmh),
    surfacePressureHpa: Number(r.pressure_hpa),
    vpdKpa: Number(r.vpd_kpa),
    weatherCode: Number(r.weather_code),
    weatherLabel: r.weather_label ?? "",
    rainIntensityCategory: r.rain_cat ?? "",
  }));

  return {
    totalRows: Number(countRows[0]?.total ?? 0),
    rows,
  };
}

export async function getExplorerData(
  params: ExplorerQueryParams,
): Promise<ExplorerResponse> {
  if (isDatabaseConfigured()) {
    const { totalRows, rows } = await querySupabaseExplorer(params, false);
    const totalPages = Math.max(1, Math.ceil(totalRows / params.pageSize));
    return {
      meta: {
        source: "supabase",
        city: params.city,
        startDate: params.startDate,
        endDate: params.endDate,
        rainCategory: params.rainCategory,
        search: params.search,
        page: params.page,
        pageSize: params.pageSize,
        totalRows,
        totalPages,
      },
      rows,
    };
  }

  const filtered = filterSnapshot(params);
  const totalRows = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / params.pageSize));
  const start = (params.page - 1) * params.pageSize;
  const pageRows = filtered.slice(start, start + params.pageSize);

  return {
    meta: {
      source: "snapshot",
      city: params.city,
      startDate: params.startDate,
      endDate: params.endDate,
      rainCategory: params.rainCategory,
      search: params.search,
      page: params.page,
      pageSize: params.pageSize,
      totalRows,
      totalPages,
      note: "Mode cuplikan terkurasi (719 baris Silver: 48 jam terakhir tiap wilayah + 144 kejadian ekstrem). Isi DATABASE_URL di dashboard/.env.local untuk menjelajahi penuh 210.528+ baris di Supabase.",
    },
    rows: pageRows,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  // Mitigate spreadsheet formula injection + RFC-4180 quoting
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export async function getExplorerCsv(
  params: ExplorerQueryParams,
): Promise<{ csv: string; rowCount: number }> {
  const rows = isDatabaseConfigured()
    ? (await querySupabaseExplorer(params, true)).rows
    : filterSnapshot(params);

  const headers = [
    "city",
    "status_administratif",
    "region",
    "time_wib",
    "precipitation_mm",
    "rain_intensity_category",
    "temperature_c",
    "relative_humidity_pct",
    "precipitation_probability_pct",
    "wind_speed_kmh",
    "surface_pressure_hpa",
    "vpd_kpa",
    "weather_code",
    "weather_label",
  ];

  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.city,
        r.statusAdministratif,
        r.region,
        r.time,
        r.precipitationMm,
        r.rainIntensityCategory,
        r.temperatureC,
        r.humidityPct,
        r.precipProbPct,
        r.windSpeedKmh,
        r.surfacePressureHpa,
        r.vpdKpa,
        r.weatherCode,
        r.weatherLabel,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return { csv: lines.join("\r\n"), rowCount: rows.length };
}
