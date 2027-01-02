export interface CityMeta {
  city: string;
  statusAdministratif: "Kota" | "Kabupaten";
  region: string;
  latitude: number;
  longitude: number;
}

/** 12 kota & kabupaten pengamatan Jawa Barat (sinkron dengan ELT_Pipeline.py). */
export const KOTA_JABAR: readonly CityMeta[] = [
  { city: "Bandung", statusAdministratif: "Kota", region: "Bandung Raya", latitude: -6.9175, longitude: 107.6191 },
  { city: "Banjar", statusAdministratif: "Kota", region: "Priangan Timur", latitude: -7.37, longitude: 108.5342 },
  { city: "Bekasi", statusAdministratif: "Kota", region: "Bodebek", latitude: -6.2383, longitude: 106.9756 },
  { city: "Bogor", statusAdministratif: "Kota", region: "Bodebek", latitude: -6.595, longitude: 106.8166 },
  { city: "Cianjur", statusAdministratif: "Kabupaten", region: "Jawa Barat Tengah", latitude: -6.8201, longitude: 107.1423 },
  { city: "Cimahi", statusAdministratif: "Kota", region: "Bandung Raya", latitude: -6.8722, longitude: 107.5425 },
  { city: "Cirebon", statusAdministratif: "Kota", region: "Pantura", latitude: -6.732, longitude: 108.5523 },
  { city: "Depok", statusAdministratif: "Kota", region: "Bodebek", latitude: -6.4025, longitude: 106.7942 },
  { city: "Garut", statusAdministratif: "Kabupaten", region: "Priangan Timur", latitude: -7.2145, longitude: 107.9087 },
  { city: "Purwakarta", statusAdministratif: "Kabupaten", region: "Purwasuka", latitude: -6.5569, longitude: 107.4433 },
  { city: "Sukabumi", statusAdministratif: "Kota", region: "Jawa Barat Selatan", latitude: -6.9277, longitude: 106.93 },
  { city: "Tasikmalaya", statusAdministratif: "Kota", region: "Priangan Timur", latitude: -7.3274, longitude: 108.2207 },
] as const;

export const DEFAULT_DATE_RANGE = {
  startDate: "2024-01-01",
  endDate: "2025-12-31",
  label: "1 Jan 2024 – 31 Des 2025",
} as const;

export interface DatePresetOption {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
}

export const DATE_PRESETS: readonly DatePresetOption[] = [
  {
    id: "2024-2025",
    label: "1 Jan 2024 – 31 Des 2025",
    startDate: "2024-01-01",
    endDate: "2025-12-31",
  },
  {
    id: "2024-2026",
    label: "2024–2026 (Semua live)",
    startDate: "2024-01-01",
    endDate: "2026-12-31",
  },
  {
    id: "2024",
    label: "1 Jan 2024 – 31 Des 2024",
    startDate: "2024-01-01",
    endDate: "2024-12-31",
  },
  {
    id: "2025",
    label: "1 Jan 2025 – 31 Des 2025",
    startDate: "2025-01-01",
    endDate: "2025-12-31",
  },
  {
    id: "2026",
    label: "1 Jan 2026 – 31 Des 2026 (Live)",
    startDate: "2026-01-01",
    endDate: "2026-12-31",
  },
] as const;

export const APP_META = {
  projectSlug: "sunda-intelligence",
  productName: "Sunda Intelligence",
  defaultSubtitle: "Open-Meteo · 210.528 observasi · 12 wilayah · WIB",
  timezone: "Asia/Jakarta",
  timezoneLabel: "WIB",
} as const;
