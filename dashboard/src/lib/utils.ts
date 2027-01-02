import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const numberFormatters = new Map<number, Intl.NumberFormat>();

function getIdFormatter(fractionDigits: number): Intl.NumberFormat {
  let fmt = numberFormatters.get(fractionDigits);
  if (!fmt) {
    fmt = new Intl.NumberFormat("id-ID", {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    numberFormatters.set(fractionDigits, fmt);
  }
  return fmt;
}

/** Format angka ribuan/desimal bergaya Indonesia (titik ribuan, koma desimal). */
export function formatNumberId(value: number, fractionDigits = 0): string {
  if (!Number.isFinite(value)) return "—";
  return getIdFormatter(fractionDigits).format(value);
}

/** Format persentase Indonesia, misal 40,05%. */
export function formatPercentId(value: number, fractionDigits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return `${getIdFormatter(fractionDigits).format(value)}%`;
}

/** Format curah hujan dengan satuan huruf kecil sesuai DESIGN.md, misal 29,3 mm. */
export function formatMmId(value: number, fractionDigits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return `${getIdFormatter(fractionDigits).format(value)} mm`;
}

/** Format jam lokal WIB sesuai DESIGN.md, misal 15.00 WIB. */
export function formatHourWib(hour: number): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  return `${String(normalized).padStart(2, "0")}.00 WIB`;
}
