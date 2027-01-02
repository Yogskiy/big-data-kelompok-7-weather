"use client";

import { useMemo } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import {
  MONTHS_FULL_ID,
  type MonthlyCombinedPoint,
} from "@/lib/types/temporal";
import { formatNumberId, formatPercentId } from "@/lib/utils";

interface CombinedMonthlyChartProps {
  data: MonthlyCombinedPoint[];
  wettestMonth: number;
  wettestMonthPct: number;
  driestMonth: number;
  driestMonthPct: number;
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

export function CombinedMonthlyChart({
  data,
  wettestMonth,
  wettestMonthPct,
  driestMonth,
  driestMonthPct,
}: CombinedMonthlyChartProps) {
  const option = useMemo<EChartsCoreOption>(() => {
    const byMonth = new Map(data.map((d) => [d.month, d]));
    const values = Array.from(
      { length: 12 },
      (_, idx) => byMonth.get(idx + 1)?.rainFrequencyPct ?? null,
    );

    const maxVal = data.reduce(
      (acc, pt) => Math.max(acc, pt.rainFrequencyPct),
      0,
    );
    const yMax = maxVal > 80 ? 100 : maxVal > 60 ? 80 : 60;

    const wetLabel = `${MONTHS_SHORT[wettestMonth - 1] ?? ""} · ${formatPercentId(wettestMonthPct, 1)}`;
    const dryLabel = `${MONTHS_SHORT[driestMonth - 1] ?? ""} · ${formatPercentId(driestMonthPct, 1)}`;

    return {
      animation: true,
      animationDuration: 320,
      animationEasing: "cubicOut",
      grid: {
        left: 44,
        right: 18,
        top: 40,
        bottom: 28,
        containLabel: false,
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
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const m = (first?.dataIndex ?? 0) + 1;
          const pt = byMonth.get(m);
          const monthName = MONTHS_FULL_ID[m - 1] ?? `Bulan ${m}`;
          if (!pt) return monthName;
          return [
            `<div style="font-weight:600;margin-bottom:2px;">${monthName}</div>`,
            `<div style="font-variant-numeric:tabular-nums;">Frekuensi hujan: <strong>${formatPercentId(pt.rainFrequencyPct, 1)}</strong></div>`,
            `<div style="opacity:0.85;font-size:11.5px;font-variant-numeric:tabular-nums;">${formatNumberId(pt.rainHours)} dari ${formatNumberId(pt.total)} jam</div>`,
          ].join("");
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: [...MONTHS_SHORT],
        axisLine: { lineStyle: { color: "#DCD9CE", width: 1 } },
        axisTick: { show: false },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12,
          margin: 10,
        },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: yMax,
        interval: 20,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#DCD9CE", width: 1 } },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12,
          formatter: "{value}%",
        },
      },
      series: [
        {
          name: "Rata-rata bulanan",
          type: "line",
          smooth: false,
          showSymbol: true,
          symbol: "circle",
          symbolSize: 5,
          data: values,
          lineStyle: {
            color: "#112D2A",
            width: 2.3,
            cap: "round",
            join: "round",
          },
          itemStyle: {
            color: "#112D2A",
            borderColor: "#FBFBF7",
            borderWidth: 1.5,
          },
          markPoint: {
            silent: true,
            animation: false,
            data: [
              {
                name: "Terbasah",
                coord: [wettestMonth - 1, wettestMonthPct],
                symbol: "circle",
                symbolSize: 9,
                itemStyle: {
                  color: "#112D2A",
                  borderColor: "#FBFBF7",
                  borderWidth: 1.8,
                },
                label: {
                  show: true,
                  position: "top",
                  distance: 10,
                  align:
                    wettestMonth === 1
                      ? "left"
                      : wettestMonth === 12
                        ? "right"
                        : "center",
                  formatter: wetLabel,
                  color: "#112D2A",
                  fontFamily: "Inter, system-ui, sans-serif",
                  fontSize: 12,
                  fontWeight: 600,
                },
              },
              {
                name: "Terkering",
                coord: [driestMonth - 1, driestMonthPct],
                symbol: "circle",
                symbolSize: 9.5,
                itemStyle: {
                  color: "#CE502E",
                  borderColor: "#FBFBF7",
                  borderWidth: 1.8,
                },
                label: {
                  show: true,
                  position: "bottom",
                  distance: 10,
                  align:
                    driestMonth === 1
                      ? "left"
                      : driestMonth === 12
                        ? "right"
                        : "center",
                  formatter: dryLabel,
                  color: "#CE502E",
                  fontFamily: "Inter, system-ui, sans-serif",
                  fontSize: 12,
                  fontWeight: 600,
                },
              },
            ],
          },
        },
      ],
    };
  }, [data, wettestMonth, wettestMonthPct, driestMonth, driestMonthPct]);

  return (
    <EChartsCanvas
      option={option}
      className="w-full h-[200px] md:h-[220px]"
      ariaLabel="Kurva musiman frekuensi hujan bulanan gabungan"
    />
  );
}
