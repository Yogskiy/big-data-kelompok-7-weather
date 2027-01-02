"use client";

import { useMemo } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import type { MonthlyRainPoint } from "@/lib/types/overview";
import { formatPercentId } from "@/lib/utils";

interface MonthlyRainChartProps {
  data: MonthlyRainPoint[];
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

const VISIBLE_MONTHS = new Set(["Jan", "Mar", "Mei", "Jul", "Sep", "Nov", "Des"]);

interface YearSeriesStyle {
  color: string;
  lineType: "solid" | number[];
}

function getYearStyle(yearIndex: number): YearSeriesStyle {
  if (yearIndex === 0) return { color: "#112D2A", lineType: "solid" };
  if (yearIndex === 1) return { color: "#CE502E", lineType: [5, 3.5] };
  return { color: "#4F6562", lineType: [2, 3] };
}

export function MonthlyRainChart({ data }: MonthlyRainChartProps) {
  const { option, years, yMax } = useMemo(() => {
    const yearSet = Array.from(new Set(data.map((d) => d.year))).sort(
      (a, b) => a - b,
    );

    const maxPct = data.reduce(
      (acc, item) => Math.max(acc, item.rainFrequencyPct),
      0,
    );

    const series = yearSet.map((year, idx) => {
      const monthMap = new Map<number, MonthlyRainPoint>();
      for (const row of data) {
        if (row.year === year) monthMap.set(row.month, row);
      }

      const values = Array.from({ length: 12 }, (_, mIdx) => {
        const pt = monthMap.get(mIdx + 1);
        return pt ? pt.rainFrequencyPct : null;
      });

      const style = getYearStyle(idx);
      return {
        name: String(year),
        type: "line",
        smooth: false,
        showSymbol: false,
        symbol: "circle",
        symbolSize: 6,
        connectNulls: false,
        data: values,
        lineStyle: {
          color: style.color,
          width: 2.1,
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
    });

    const computedMax = maxPct > 80 ? 100 : maxPct > 60 ? 80 : 60;

    const chartOption: EChartsCoreOption = {
      animation: true,
      animationDuration: 320,
      animationEasing: "cubicOut",
      grid: {
        left: 42,
        right: 12,
        top: 16,
        bottom: 26,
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
          const items = (Array.isArray(params) ? params : [params]) as {
            axisValueLabel?: string;
            seriesName?: string;
            value?: number | null;
            color?: string;
          }[];
          const monthLabel = items[0]?.axisValueLabel ?? "";
          const lines = items
            .filter((it) => typeof it.value === "number")
            .map(
              (it) =>
                `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;font-variant-numeric:tabular-nums;">` +
                `<span><span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${it.color};margin-right:6px;"></span>${it.seriesName}</span>` +
                `<strong>${formatPercentId(it.value as number, 1)}</strong></div>`,
            );
          return `<div style="font-weight:600;margin-bottom:4px;">${monthLabel}</div>${lines.join("")}`;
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
          interval: 0,
          formatter: (val: string) => (VISIBLE_MONTHS.has(val) ? val : ""),
        },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: computedMax,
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
      series,
    };

    return { option: chartOption, years: yearSet, yMax: computedMax };
  }, [data]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-headline text-[20.5px] leading-tight font-medium text-on-surface">
          Frekuensi hujan bulanan
        </h2>
        <div className="flex items-center gap-3.5">
          {years.map((year, idx) => {
            const isSecond = idx === 1;
            const isThird = idx >= 2;
            return (
              <span key={year} className="inline-flex items-center gap-1.5">
                {isSecond ? (
                  <span
                    aria-hidden="true"
                    className="w-4 h-0 border-t-2 border-dashed border-accent inline-block"
                  />
                ) : isThird ? (
                  <span
                    aria-hidden="true"
                    className="w-4 h-0 border-t-2 border-dotted border-on-surface-muted inline-block"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="w-4 h-[2px] bg-primary inline-block"
                  />
                )}
                <span className="font-caption text-[12.5px] font-medium text-on-surface tabular-nums">
                  {year}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      <EChartsCanvas
        option={option}
        className="w-full h-[195px] md:h-[220px]"
        ariaLabel={`Grafik frekuensi hujan bulanan skala 0 sampai ${yMax}%`}
      />

      {yMax > 60 ? (
        <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
          Skala sumbu diperluas ke 0–{yMax}% menyesuaikan nilai maksimum wilayah terpilih.
        </span>
      ) : null}
    </div>
  );
}
