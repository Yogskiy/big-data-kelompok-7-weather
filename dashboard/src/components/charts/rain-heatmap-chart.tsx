"use client";

import { useMemo } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import {
  MONTHS_FULL_ID,
  type HeatmapCellTuple,
} from "@/lib/types/temporal";
import { formatNumberId, formatPercentId } from "@/lib/utils";

interface RainHeatmapChartProps {
  cells: HeatmapCellTuple[];
}

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export function RainHeatmapChart({ cells }: RainHeatmapChartProps) {
  const option = useMemo<EChartsCoreOption>(() => {
    const hours = Array.from(new Set(cells.map((c) => c[1]))).sort(
      (a, b) => a - b,
    );
    const hourIndexMap = new Map(hours.map((h, idx) => [h, idx]));
    const cellLookup = new Map<string, HeatmapCellTuple>();

    const seriesData: [number, number, number][] = [];
    for (const tuple of cells) {
      const [month, hour, pct] = tuple;
      const xIdx = hourIndexMap.get(hour);
      const yIdx = month - 1;
      if (xIdx === undefined || yIdx < 0 || yIdx > 11) continue;
      seriesData.push([xIdx, yIdx, pct]);
      cellLookup.set(`${xIdx}-${yIdx}`, tuple);
    }

    return {
      animation: true,
      animationDuration: 280,
      grid: {
        left: 44,
        right: 14,
        top: 10,
        bottom: 48,
      },
      tooltip: {
        position: "top",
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
          const p = params as { value?: [number, number, number] };
          const val = p.value;
          if (!val) return "";
          const tuple = cellLookup.get(`${val[0]}-${val[1]}`);
          if (!tuple) return "";
          const [month, hour, pct, rainH, total] = tuple;
          const hh = String(hour).padStart(2, "0");
          const monthName = MONTHS_FULL_ID[month - 1] ?? `Bulan ${month}`;
          return [
            `<div style="font-weight:600;margin-bottom:2px;">${monthName} · ${hh}.00 WIB</div>`,
            `<div style="font-variant-numeric:tabular-nums;">Frekuensi hujan: <strong>${formatPercentId(pct, 1)}</strong></div>`,
            `<div style="opacity:0.85;font-size:11.5px;font-variant-numeric:tabular-nums;">${formatNumberId(rainH)} dari ${formatNumberId(total)} jam</div>`,
          ].join("");
        },
      },
      xAxis: {
        type: "category",
        data: hours.map((h) => String(h).padStart(2, "0")),
        splitArea: { show: false },
        axisLine: { lineStyle: { color: "#DCD9CE" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 11.5,
          margin: 8,
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: [...MONTHS_SHORT],
        splitArea: { show: false },
        axisLine: { lineStyle: { color: "#DCD9CE" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 11.5,
          margin: 8,
        },
      },
      visualMap: {
        min: 0,
        max: 90,
        orient: "horizontal",
        left: "center",
        bottom: 0,
        itemWidth: 12,
        itemHeight: 160,
        text: ["90%+", "0%"],
        textStyle: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 11.5,
        },
        inRange: {
          color: [
            "#F7F6EE",
            "#E2EAE4",
            "#B3C8BE",
            "#63897E",
            "#1E4943",
            "#112D2A",
            "#CE502E",
          ],
        },
      },
      series: [
        {
          name: "Frekuensi hujan",
          type: "heatmap",
          data: seriesData,
          itemStyle: {
            borderColor: "#FBFBF7",
            borderWidth: 1.5,
            borderRadius: 1,
          },
          emphasis: {
            itemStyle: {
              borderColor: "#112D2A",
              borderWidth: 1.5,
            },
          },
        },
      ],
    };
  }, [cells]);

  return (
    <EChartsCanvas
      option={option}
      className="w-full h-[300px] md:h-[340px]"
      ariaLabel="Heatmap frekuensi hujan 24 jam dikali 12 bulan dalam zona waktu WIB"
    />
  );
}
