export type ExplorerRainCategory =
  | "all"
  | "kering"
  | "ringan"
  | "sedang"
  | "lebat"
  | "sangat_lebat";

export type ExplorerSortField =
  | "time"
  | "city"
  | "precipitation"
  | "temperature"
  | "humidity"
  | "wind";

export interface ExplorerRow {
  city: string;
  statusAdministratif: string;
  region: string;
  time: string;
  temperatureC: number;
  humidityPct: number;
  precipitationMm: number;
  precipProbPct: number;
  windSpeedKmh: number;
  surfacePressureHpa: number;
  vpdKpa: number;
  weatherCode: number;
  weatherLabel: string;
  rainIntensityCategory: string;
}

export interface ExplorerResponse {
  meta: {
    source: "supabase" | "snapshot";
    city: string;
    startDate: string;
    endDate: string;
    rainCategory: ExplorerRainCategory;
    search: string;
    page: number;
    pageSize: number;
    totalRows: number;
    totalPages: number;
    note?: string;
  };
  rows: ExplorerRow[];
}
