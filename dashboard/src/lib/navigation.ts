export interface NavItem {
  label: string;
  href: string;
  screenCode: string;
  pageTitle: string;
  group: "primary" | "more";
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  {
    label: "Ringkasan",
    href: "/",
    screenCode: "03",
    pageTitle: "Pola hujan Jawa Barat",
    group: "primary",
  },
  {
    label: "Peta cuaca",
    href: "/peta-cuaca",
    screenCode: "04",
    pageTitle: "Peta sebaran hujan",
    group: "primary",
  },
  {
    label: "Analisis hujan",
    href: "/analisis-hujan",
    screenCode: "06",
    pageTitle: "Analisis hujan",
    group: "primary",
  },
  {
    label: "Perbandingan",
    href: "/perbandingan",
    screenCode: "07",
    pageTitle: "Perbandingan wilayah",
    group: "primary",
  },
] as const;

export const MORE_NAV_ITEMS: readonly NavItem[] = [
  {
    label: "Pola waktu",
    href: "/pola-waktu",
    screenCode: "05",
    pageTitle: "Pola waktu hujan",
    group: "more",
  },
  {
    label: "Prediksi hujan",
    href: "/prediksi-hujan",
    screenCode: "08",
    pageTitle: "Prediksi hujan",
    group: "more",
  },
  {
    label: "Eksplorasi data",
    href: "/eksplorasi-data",
    screenCode: "09",
    pageTitle: "Eksplorasi data",
    group: "more",
  },
  {
    label: "Tentang data",
    href: "/tentang-data",
    screenCode: "10",
    pageTitle: "Tentang data & metodologi",
    group: "more",
  },
  {
    label: "Monitoring pipeline",
    href: "/monitoring-pipeline",
    screenCode: "11",
    pageTitle: "Monitoring pipeline",
    group: "more",
  },
] as const;

export const ALL_NAV_ITEMS: readonly NavItem[] = [
  ...PRIMARY_NAV_ITEMS,
  ...MORE_NAV_ITEMS,
] as const;

export function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isMoreGroupActive(pathname: string): boolean {
  return MORE_NAV_ITEMS.some((item) => isRouteActive(pathname, item.href));
}
