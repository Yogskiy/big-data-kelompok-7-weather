import { describe, expect, it } from "vitest";
import overviewSnapshot from "@/lib/data/overview-snapshot.json";
import temporalSnapshot from "@/lib/data/temporal-snapshot.json";
import rainfallSnapshot from "@/lib/data/rainfall-snapshot.json";
import comparisonSnapshot from "@/lib/data/comparison-snapshot.json";
import predictionBaseline from "@/lib/data/prediction-baseline.json";
import pipelineSnapshot from "@/lib/data/pipeline-snapshot.json";
import { KOTA_JABAR } from "@/lib/constants";

describe("Analytical invariants (Master Plan Section 19.3 & DESIGN.md)", () => {
  it("matches the 4 canonical 2024-2025 KPIs across all 12 West Java cities", () => {
    const all = overviewSnapshot["2024-01-01_2025-12-31"].all;
    expect(all.kpis.totalObservations).toBe(210528);
    expect(all.kpis.rainHours).toBe(84322);
    expect(all.kpis.rainFrequencyPct).toBe(40.05);
    expect(all.kpis.heavyRainHours).toBe(1157);
    expect(all.kpis.heavyRainFrequencyPct).toBe(0.55);
    expect(all.kpis.maxHourlyMm).toBe(29.3);
    expect(all.kpis.maxHourlyCity).toBe("Cirebon");
    expect(all.kpis.maxHourlyTime?.startsWith("2024-01-19")).toBe(true);
    expect(all.kpis.rainPersistencePct).toBe(82.69);
    expect(all.kpis.persistencePairs).toBe(84312);
  });

  it("maintains exact spatial ranking bounds (Tasikmalaya highest, Cirebon lowest)", () => {
    const cities = overviewSnapshot["2024-01-01_2025-12-31"].all.cities;
    expect(cities).toHaveLength(KOTA_JABAR.length);
    expect(cities[0].city).toBe("Tasikmalaya");
    expect(cities[0].rainFrequencyPct).toBe(50.17);
    expect(cities[cities.length - 1].city).toBe("Cirebon");
    expect(cities[cities.length - 1].rainFrequencyPct).toBe(31.77);
  });

  it("keeps rainfall category sums equal to totalObservations and heavy+veryHeavy = 1157", () => {
    const allRain = rainfallSnapshot["2024-01-01_2025-12-31"].all;
    const catSum = allRain.categories.reduce((acc, c) => acc + c.hours, 0);
    expect(catSum).toBe(allRain.kpis.totalObservations);
    expect(allRain.kpis.heavyHours + allRain.kpis.veryHeavyHours).toBe(1157);
    expect(allRain.extremes[0].city).toBe("Cirebon");
    expect(allRain.extremes[0].precipitationMm).toBe(29.3);
  });

  it("provides complete 24-hour x 12-month temporal heatmap (288 cells)", () => {
    const allTemp = temporalSnapshot["2024-01-01_2025-12-31"].all;
    expect(allTemp.hourly).toHaveLength(24);
    expect(allTemp.monthlyCombined).toHaveLength(12);
    expect(allTemp.heatmap).toHaveLength(288);
    for (const [, , pct] of allTemp.heatmap) {
      expect(pct).toBeGreaterThanOrEqual(0);
      expect(pct).toBeLessThanOrEqual(100);
    }
  });

  it("preserves exact city comparison metrics for Bandung, Bogor, and Cirebon", () => {
    const list = comparisonSnapshot["2024-01-01_2025-12-31"].cities;
    expect(list).toHaveLength(12);
    const byName = new Map(list.map((c) => [c.city, c]));
    expect(byName.get("Bogor")?.totalPrecipMm).toBeGreaterThan(10000);
    expect(byName.get("Cirebon")?.maxHourlyMm).toBe(29.3);
    expect(byName.get("Bandung")?.avgTempC).toBeLessThan(24);
  });

  it("verifies 2025 historical baseline confusion matrices sum to n", () => {
    const { persistence, climatology } = predictionBaseline.overall;
    expect(persistence.tp + persistence.fp + persistence.tn + persistence.fn).toBe(
      persistence.n,
    );
    expect(climatology.tp + climatology.fp + climatology.tn + climatology.fn).toBe(
      climatology.n,
    );
    expect(persistence.f1Pct).toBeGreaterThan(climatology.f1Pct);
  });

  it("confirms Bronze-Silver-Gold medallion parity in pipeline audit snapshot", () => {
    expect(pipelineSnapshot.bronzeRows).toBe(210528);
    expect(pipelineSnapshot.silverRows).toBe(pipelineSnapshot.bronzeRows);
    expect(pipelineSnapshot.silverNullProb).toBe(0);
    expect(pipelineSnapshot.goldRows).toBe(12);
    expect(pipelineSnapshot.duplicateKeys).toBe(0);
    expect(pipelineSnapshot.cityCoverage).toHaveLength(12);
  });
});
