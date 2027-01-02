import { z } from "zod";
import { KOTA_JABAR } from "@/lib/constants";

/**
 * Nama tabel aktual pada Supabase PostgreSQL proyek Big Data Kelompok 7.
 * Sinkron dengan ELT_Pipeline.py & ELT_Incremental.py.
 */
export const DB_TABLES = {
  bronzeRaw: "public.cuaca_jabar_bronze_raw",
  silverClean: "public.cuaca_jabar_silver_clean",
  goldCitySummary: "public.cuaca_jabar_gold_city_summary",
  refKota: "public.ref_metadata_kota_jabar",
  refWmo: "public.ref_wmo_weather_codes",
} as const;

export const ALLOWED_CITIES = KOTA_JABAR.map((item) => item.city);

export const weatherFilterSchema = z.object({
  city: z
    .string()
    .optional()
    .refine(
      (val) => !val || val === "all" || ALLOWED_CITIES.includes(val),
      "Wilayah tidak dikenali",
    ),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal awal harus YYYY-MM-DD")
    .default("2024-01-01"),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal akhir harus YYYY-MM-DD")
    .default("2025-12-31"),
});

export type WeatherFilterParams = z.infer<typeof weatherFilterSchema>;

export interface SilverWeatherRow {
  city: string;
  status_administratif: string;
  region: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  time: string;
  temperature_2m: number;
  relative_humidity_2m: number;
  dew_point_2m: number;
  precipitation: number;
  rain: number;
  showers: number;
  precipitation_probability: number;
  surface_pressure: number;
  cloud_cover: number;
  visibility: number;
  vapour_pressure_deficit: number;
  wind_speed_10m: number;
  weather_code: number;
  weather_label: string;
  rain_intensity_category: string;
  vpd_stress_category: string;
}

export interface OverviewKpiSummary {
  totalObservations: number;
  rainHours: number;
  rainFrequencyPct: number;
  heavyRainHours: number;
  heavyRainFrequencyPct: number;
  maxHourlyMm: number;
  maxHourlyCity: string | null;
  maxHourlyDate: string | null;
  rainPersistencePct: number;
}
