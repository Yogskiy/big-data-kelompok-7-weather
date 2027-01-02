import type { CityRainSummary } from "@/lib/types/overview";

export interface CityDetailMetrics extends CityRainSummary {
  avgTempC: number;
  avgHumidityPct: number;
  avgVpdKpa: number;
}

export interface MapResponse {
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
  range: {
    minRainFreqPct: number;
    maxRainFreqPct: number;
    topCity: string | null;
    lowestCity: string | null;
  };
  cities: CityDetailMetrics[];
}
