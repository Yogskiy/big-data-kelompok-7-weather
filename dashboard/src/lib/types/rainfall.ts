export type RainBucketKey =
  | "kering"
  | "ringan"
  | "sedang"
  | "lebat"
  | "sangat_lebat";

export interface RainCategoryBucket {
  key: RainBucketKey;
  label: string;
  rangeLabel: string;
  hours: number;
  sharePct: number;
}

export interface ExtremeRainEvent {
  city: string;
  time: string;
  precipitationMm: number;
  weatherLabel: string;
  tempC: number;
}

export interface CityPersistenceItem {
  city: string;
  persistencePairs: number;
  continuedPairs: number;
  persistencePct: number;
  extremeHours: number;
}

export interface RainfallKpis {
  totalObservations: number;
  rainHours: number;
  extremeHours: number;
  heavyHours: number;
  veryHeavyHours: number;
  persistencePct: number;
  persistencePairs: number;
  continuedPairs: number;
  maxHourlyMm: number;
  maxHourlyCity: string | null;
  maxHourlyTime: string | null;
}

export interface RainfallResponse {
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
  kpis: RainfallKpis;
  categories: RainCategoryBucket[];
  extremes: ExtremeRainEvent[];
  cityPersistence: CityPersistenceItem[];
}
