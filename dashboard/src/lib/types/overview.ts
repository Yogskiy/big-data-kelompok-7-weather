export interface OverviewKpis {
  totalObservations: number;
  rainHours: number;
  rainFrequencyPct: number;
  heavyRainHours: number;
  heavyRainFrequencyPct: number;
  maxHourlyMm: number;
  maxHourlyCity: string | null;
  maxHourlyTime: string | null;
  rainPersistencePct: number;
  persistencePairs: number;
}

export interface HourlyRainPoint {
  hour: number;
  total: number;
  rainHours: number;
  rainFrequencyPct: number;
}

export interface MonthlyRainPoint {
  year: number;
  month: number;
  total: number;
  rainHours: number;
  rainFrequencyPct: number;
}

export interface CityRainSummary {
  city: string;
  statusAdministratif: string;
  region: string;
  latitude: number;
  longitude: number;
  elevationM: number;
  totalObservations: number;
  rainHours: number;
  rainFrequencyPct: number;
  heavyRainHours: number;
  totalPrecipMm: number;
  maxHourlyMm: number;
}

export interface OverviewNarrative {
  peakHour: number;
  peakPct: number;
  minHour: number;
  minPct: number;
  topCity: string | null;
  topCityPct: number;
}

export interface OverviewResponse {
  meta: {
    source: "supabase" | "snapshot";
    city: string;
    startDate: string;
    endDate: string;
    periodLabel: string;
    citiesCount: number;
    cachedAt: string;
    note?: string;
  };
  kpis: OverviewKpis;
  hourly: HourlyRainPoint[];
  monthly: MonthlyRainPoint[];
  cities: CityRainSummary[];
  narrative: OverviewNarrative;
}
