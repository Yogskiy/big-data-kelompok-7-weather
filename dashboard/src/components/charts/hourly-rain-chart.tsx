"use client";

import { useMemo } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import type { HourlyRainPoint } from "@/lib/types/overview";
import { formatNumberId, formatPercentId } from "@/lib/utils";

interface HourlyRainChartProps {
  data: HourlyRainPoint[];
  peakHour: number;
  peakPct: number;
  minHour: number;
  minPct: number;
}

const VISIBLE_HOUR_TICKS = new Set([0, 3, 6, 9, 12, 15, 18, 21, 23]);

export function HourlyRainChart({
  data,
  peakHour,
  peakPct,
  minHour,
  minPct,
}: HourlyRainChartProps) {
  const option = useMemo<EChartsCoreOption>(() => {
    const byHour = new Map(data.map((d) => [d.hour, d]));
    const hours = Array.from({ length: 24 }, (_, h) => h);
    const values = hours.map((h) => byHour.get(h)?.rainFrequencyPct ?? 0);

    const maxVal = Math.max(...values, 0);
    const yMax = maxVal > 80 ? 100 : 80;
    const yInterval = 20;

    const peakLabel = `${String(peakHour).padStart(2, "0")}.00 · ${formatPercentId(peakPct, 1)}`;
    const minLabel = `${String(minHour).padStart(2, "0")}.00 · ${formatPercentId(minPct, 1)}`;

    return {
      animation: true,
      animationDuration: 320,
      animationEasing: "cubicOut",
      grid: {
        left: 44,
        right: 18,
        top: 34,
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
          lineStyle: {
            color: "#4F6562",
            width: 1,
            type: "dashed",
          },
        },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const hr = first?.dataIndex ?? 0;
          const pt = byHour.get(hr);
          const hh = String(hr).padStart(2, "0");
          if (!pt) return `${hh}.00 WIB`;
          return [
            `<div style="font-weight:600;margin-bottom:2px;">Pukul ${hh}.00 WIB</div>`,
            `<div style="font-variant-numeric:tabular-nums;">Frekuensi hujan: <strong>${formatPercentId(pt.rainFrequencyPct, 1)}</strong></div>`,
            `<div style="opacity:0.85;font-size:11.5px;font-variant-numeric:tabular-nums;">${formatNumberId(pt.rainHours)} dari ${formatNumberId(pt.total)} jam</div>`,
          ].join("");
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: hours.map((h) => String(h).padStart(2, "0")),
        axisLine: {
          lineStyle: { color: "#DCD9CE", width: 1 },
        },
        axisTick: { show: false },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12,
          margin: 10,
          interval: 0,
          formatter: (val: string) =>
            VISIBLE_HOUR_TICKS.has(Number(val)) ? val : "",
        },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: yMax,
        interval: yInterval,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: {
          lineStyle: { color: "#DCD9CE", width: 1 },
        },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12,
          formatter: "{value}%",
        },
      },
      series: [
        {
          name: "Frekuensi hujan",
          type: "line",
          smooth: false,
          showSymbol: false,
          symbol: "circle",
          symbolSize: 7,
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
          emphasis: {
            scale: true,
            itemStyle: {
              color: "#CE502E",
              borderColor: "#FBFBF7",
              borderWidth: 2,
            },
          },
          markPoint: {
            silent: true,
            animation: false,
            data: [
              {
                name: "Puncak",
                coord: [peakHour, peakPct],
                symbol: "circle",
                symbolSize: 9,
                itemStyle: {
                  color: "#CE502E",
                  borderColor: "#FBFBF7",
                  borderWidth: 1.8,
                },
                label: {
                  show: true,
                  position: "top",
                  distance: 10,
                  formatter: peakLabel,
                  color: "#CE502E",
                  fontFamily: "Inter, system-ui, sans-serif",
                  fontSize: 12,
                  fontWeight: 600,
                },
              },
              {
                name: "Terendah",
                coord: [minHour, minPct],
                symbol: "circle",
                symbolSize: 8,
                itemStyle: {
                  color: "#112D2A",
                  borderColor: "#FBFBF7",
                  borderWidth: 1.5,
                },
                label: {
                  show: true,
                  position: "top",
                  distance: 12,
                  formatter: minLabel,
                  color: "#112D2A",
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
  }, [data, peakHour, peakPct, minHour, minPct]);

  return (
    <EChartsCanvas
      option={option}
      className="w-full h-[195px] md:h-[215px]"
      ariaLabel="Kurva frekuensi hujan per jam dari pukul 00 sampai 23 WIB"
    />
  );
}
