"use client";

import { useMemo } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import type { CityPersistenceItem } from "@/lib/types/rainfall";
import { formatNumberId, formatPercentId } from "@/lib/utils";

interface PersistenceBarChartProps {
  data: CityPersistenceItem[];
  highlightedCity: string | null;
}

export function PersistenceBarChart({
  data,
  highlightedCity,
}: PersistenceBarChartProps) {
  const option = useMemo<EChartsCoreOption>(() => {
    const sorted = [...data].sort(
      (a, b) => b.persistencePct - a.persistencePct,
    );
    const activeCity = highlightedCity ?? sorted[0]?.city ?? null;
    const minVal = sorted.reduce(
      (acc, d) => Math.min(acc, d.persistencePct),
      70,
    );
    const xMin = Math.max(0, Math.floor((minVal - 4) / 5) * 5);

    return {
      animation: true,
      animationDuration: 300,
      grid: {
        left: 96,
        right: 54,
        top: 8,
        bottom: 24,
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "none" },
        backgroundColor: "#112D2A",
        borderColor: "#112D2A",
        borderWidth: 0,
        padding: [8, 12],
        textStyle: {
          color: "#FBFBF7",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12.5,
        },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const item = sorted[first?.dataIndex ?? 0];
          if (!item) return "";
          return [
            `<div style="font-weight:600;margin-bottom:2px;">${item.city}</div>`,
            `<div style="font-variant-numeric:tabular-nums;">Persistensi 1 jam: <strong>${formatPercentId(item.persistencePct, 2)}</strong></div>`,
            `<div style="opacity:0.85;font-size:11.5px;font-variant-numeric:tabular-nums;">${formatNumberId(item.continuedPairs)} dari ${formatNumberId(item.persistencePairs)} pasangan hujan</div>`,
          ].join("");
        },
      },
      xAxis: {
        type: "value",
        min: xMin,
        max: 95,
        interval: 5,
        axisLine: { lineStyle: { color: "#DCD9CE" } },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#DCD9CE", type: "dashed" } },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 11.5,
          formatter: "{value}%",
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: sorted.map((d) => d.city),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: "#112D2A",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12.5,
        },
      },
      series: [
        {
          name: "Persistensi 1 jam",
          type: "bar",
          barWidth: 10,
          showBackground: true,
          backgroundStyle: { color: "#F2F0E6" },
          data: sorted.map((d) => ({
            value: d.persistencePct,
            itemStyle: {
              color: d.city === activeCity ? "#CE502E" : "#112D2A",
              borderRadius: [0, 2, 2, 0],
            },
          })),
          label: {
            show: true,
            position: "right",
            distance: 6,
            color: "#4F6562",
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: 11.5,
            formatter: (params: { value?: number }) =>
              formatPercentId(Number(params.value ?? 0), 1),
          },
        },
      ],
    };
  }, [data, highlightedCity]);

  return (
    <EChartsCanvas
      option={option}
      className="w-full h-[290px]"
      ariaLabel="Grafik batang persistensi hujan satu jam pada 12 wilayah Jawa Barat"
    />
  );
}
