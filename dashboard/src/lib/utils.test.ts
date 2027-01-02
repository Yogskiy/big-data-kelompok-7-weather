import { describe, expect, it } from "vitest";
import {
  formatHourWib,
  formatMmId,
  formatNumberId,
  formatPercentId,
} from "@/lib/utils";
import {
  ALL_NAV_ITEMS,
  MORE_NAV_ITEMS,
  PRIMARY_NAV_ITEMS,
  isMoreGroupActive,
  isRouteActive,
} from "@/lib/navigation";
import { weatherFilterSchema } from "@/lib/db/schema";

describe("Indonesian editorial formatters (DESIGN.md)", () => {
  it("formats thousands with dot and decimals with comma", () => {
    expect(formatNumberId(210528)).toBe("210.528");
    expect(formatNumberId(84322)).toBe("84.322");
    expect(formatNumberId(Number.NaN)).toBe("—");
  });

  it("formats percentages and millimeters using Indonesian locale", () => {
    expect(formatPercentId(40.05, 2)).toBe("40,05%");
    expect(formatPercentId(0.55, 2)).toBe("0,55%");
    expect(formatPercentId(75.2, 1)).toBe("75,2%");
    expect(formatMmId(29.3, 1)).toBe("29,3 mm");
  });

  it("formats 24-hour WIB labels cleanly", () => {
    expect(formatHourWib(7)).toBe("07.00 WIB");
    expect(formatHourWib(15)).toBe("15.00 WIB");
    expect(formatHourWib(0)).toBe("00.00 WIB");
    expect(formatHourWib(24)).toBe("00.00 WIB");
  });
});

describe("Navigation registry (9 Stitch screens)", () => {
  it("exposes exactly 9 unique routes split into 4 primary + 5 Lainnya", () => {
    expect(PRIMARY_NAV_ITEMS).toHaveLength(4);
    expect(MORE_NAV_ITEMS).toHaveLength(5);
    expect(ALL_NAV_ITEMS).toHaveLength(9);

    const hrefs = new Set(ALL_NAV_ITEMS.map((item) => item.href));
    expect(hrefs.size).toBe(9);
  });

  it("detects active routes and Lainnya group correctly", () => {
    expect(isRouteActive("/", "/")).toBe(true);
    expect(isRouteActive("/peta-cuaca", "/")).toBe(false);
    expect(isRouteActive("/peta-cuaca", "/peta-cuaca")).toBe(true);
    expect(isMoreGroupActive("/")).toBe(false);
    expect(isMoreGroupActive("/pola-waktu")).toBe(true);
    expect(isMoreGroupActive("/monitoring-pipeline")).toBe(true);
  });
});

describe("Zod weather filter validation", () => {
  it("accepts valid city and ISO dates", () => {
    const res = weatherFilterSchema.safeParse({
      city: "Tasikmalaya",
      startDate: "2024-01-01",
      endDate: "2025-12-31",
    });
    expect(res.success).toBe(true);
  });

  it("accepts 'all' city filter", () => {
    const res = weatherFilterSchema.safeParse({
      city: "all",
      startDate: "2024-01-01",
      endDate: "2025-12-31",
    });
    expect(res.success).toBe(true);
  });

  it("rejects unknown cities and malformed dates", () => {
    expect(
      weatherFilterSchema.safeParse({
        city: "Jakarta",
        startDate: "2024-01-01",
        endDate: "2025-12-31",
      }).success,
    ).toBe(false);

    expect(
      weatherFilterSchema.safeParse({
        city: "Bandung",
        startDate: "01-01-2024",
        endDate: "2025-12-31",
      }).success,
    ).toBe(false);
  });
});
