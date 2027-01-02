export interface CityComparisonMetrics {
  city: string;
  statusAdministratif: string;
  region: string;
  elevationM: number;
  totalObservations: number;
  rainHours: number;
  rainFrequencyPct: number;
  heavyRainHours: number;
  totalPrecipMm: number;
  maxHourlyMm: number;
  avgTempC: number;
  avgHumidityPct: number;
  avgVpdKpa: number;
  persistencePct: number;
  hourlyRainPct: number[];
}

export interface ComparisonResponse {
  meta: {
    source: "supabase" | "snapshot";
    startDate: string;
    endDate: string;
    periodLabel: string;
    totalObservations: number;
    citiesCount: number;
    cachedAt: string;
    note?: string;
  };
  cities: CityComparisonMetrics[];
}
