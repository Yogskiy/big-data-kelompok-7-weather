import type { MonthlyRainPoint } from "@/lib/types/overview";

export type HourBandId = "all" | "dini-hari" | "pagi" | "siang-sore" | "malam";

export interface HourBandOption {
  id: HourBandId;
  label: string;
  shortLabel: string;
  startHour: number;
  endHour: number;
}

export const HOUR_BANDS: readonly HourBandOption[] = [
  { id: "all", label: "Semua jam (00–23 WIB)", shortLabel: "00–23 WIB", startHour: 0, endHour: 23 },
  { id: "dini-hari", label: "Dini hari (00–05 WIB)", shortLabel: "00–05 WIB", startHour: 0, endHour: 5 },
  { id: "pagi", label: "Pagi (06–11 WIB)", shortLabel: "06–11 WIB", startHour: 6, endHour: 11 },
  { id: "siang-sore", label: "Siang–Sore (12–17 WIB)", shortLabel: "12–17 WIB", startHour: 12, endHour: 17 },
  { id: "malam", label: "Malam (18–23 WIB)", shortLabel: "18–23 WIB", startHour: 18, endHour: 23 },
] as const;

export const MONTHS_FULL_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export interface TemporalHourlyPoint {
  hour: number;
  total: number;
  rainHours: number;
  rainFrequencyPct: number;
  avgPrecipMm: number;
}

export interface MonthlyCombinedPoint {
  month: number;
  total: number;
  rainHours: number;
  rainFrequencyPct: number;
}

/** [month (1-12), hour (0-23), rainFrequencyPct, rainHours, total] */
export type HeatmapCellTuple = [number, number, number, number, number];

export interface TemporalKpis {
  totalObservations: number;
  peakHour: number;
  peakHourPct: number;
  minHour: number;
  minHourPct: number;
  wettestMonth: number;
  wettestMonthPct: number;
  driestMonth: number;
  driestMonthPct: number;
  bestOutdoorWindowLabel: string;
  bestOutdoorWindowPct: number;
}

export interface TemporalResponse {
  meta: {
    source: "supabase" | "snapshot";
    city: string;
    startDate: string;
    endDate: string;
    hourBand: HourBandId;
    hourBandLabel: string;
    periodLabel: string;
    citiesCount: number;
    cachedAt: string;
    note?: string;
  };
  kpis: TemporalKpis;
  hourly: TemporalHourlyPoint[];
  monthlyCombined: MonthlyCombinedPoint[];
  monthlyByYear: MonthlyRainPoint[];
  heatmap: HeatmapCellTuple[];
}
