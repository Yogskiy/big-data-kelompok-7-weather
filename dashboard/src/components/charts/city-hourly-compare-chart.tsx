"use client";

import { useMemo } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import type { CityComparisonMetrics } from "@/lib/types/comparison";
import { formatPercentId } from "@/lib/utils";

interface CityHourlyCompareChartProps {
  selectedCities: CityComparisonMetrics[];
}

const SERIES_STYLES: readonly {
  color: string;
  lineType: "solid" | number[];
}[] = [
  { color: "#112D2A", lineType: "solid" },
  { color: "#4F6562", lineType: [2, 3] },
  { color: "#CE502E", lineType: [5, 3.5] },
] as const;

const VISIBLE_TICKS = new Set([0, 3, 6, 9, 12, 15, 18, 21, 23]);

export function CityHourlyCompareChart({
  selectedCities,
}: CityHourlyCompareChartProps) {
  const option = useMemo<EChartsCoreOption>(() => {
    const maxVal = selectedCities.reduce(
      (acc, c) => Math.max(acc, ...c.hourlyRainPct),
      0,
    );
    const yMax = maxVal > 80 ? 100 : 80;

    return {
      animation: true,
      animationDuration: 300,
      grid: {
        left: 44,
        right: 16,
        top: 18,
        bottom: 26,
      },
      tooltip: {
        trigger: "axis",
        backgroundColor: "#112D2A",
        borderColor: "#112D2A",
        borderWidth: 0,
        padding: [8, 12],
        textStyle: {
          color: "#FBFBF7",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12.5,
        },
        axisPointer: {
          type: "line",
          lineStyle: { color: "#4F6562", width: 1, type: "dashed" },
        },
        formatter: (params: unknown) => {
          const items = (Array.isArray(params) ? params : [params]) as {
            axisValueLabel?: string;
            seriesName?: string;
            value?: number;
            color?: string;
          }[];
          const hr = items[0]?.axisValueLabel ?? "00";
          const rows = items.map(
            (it) =>
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;font-variant-numeric:tabular-nums;">` +
              `<span><span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${it.color};margin-right:6px;"></span>${it.seriesName}</span>` +
              `<strong>${formatPercentId(Number(it.value ?? 0), 1)}</strong></div>`,
          );
          return `<div style="font-weight:600;margin-bottom:4px;">Pukul ${hr}.00 WIB</div>${rows.join("")}`;
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0")),
        axisLine: { lineStyle: { color: "#DCD9CE" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12,
          margin: 10,
          interval: 0,
          formatter: (val: string) =>
            VISIBLE_TICKS.has(Number(val)) ? val : "",
        },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: yMax,
        interval: 20,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#DCD9CE" } },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12,
          formatter: "{value}%",
        },
      },
      series: selectedCities.map((cityObj, idx) => {
        const style = SERIES_STYLES[idx] ?? SERIES_STYLES[0];
        return {
          name: cityObj.city,
          type: "line",
          smooth: false,
          showSymbol: false,
          symbol: "circle",
          symbolSize: 6,
          data: cityObj.hourlyRainPct,
          lineStyle: {
            color: style.color,
            width: 2.2,
            type: style.lineType,
            cap: "round",
            join: "round",
          },
          itemStyle: {
            color: style.color,
            borderColor: "#FBFBF7",
            borderWidth: 1.5,
          },
        };
      }),
    };
  }, [selectedCities]);

  return (
    <EChartsCanvas
      option={option}
      className="w-full h-[220px] md:h-[240px]"
      ariaLabel="Perbandingan kurva frekuensi hujan per jam antar tiga wilayah terpilih"
    />
  );
}
