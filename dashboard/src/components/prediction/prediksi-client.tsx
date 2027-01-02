"use client";

import { useMemo, useState } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { APP_META, KOTA_JABAR } from "@/lib/constants";
import baselineData from "@/lib/data/prediction-baseline.json";
import { cn, formatNumberId, formatPercentId } from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface BaselineMetrics {
  n: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  accuracyPct: number;
  precisionPct: number;
  recallPct: number;
  f1Pct: number;
  brierScore: number;
}

interface BaselineDataset {
  evaluationYear: number;
  targetDefinition: string;
  overall: {
    persistence: BaselineMetrics;
    climatology: BaselineMetrics;
  };
  byCity: {
    city: string;
    persistence: BaselineMetrics;
    climatology: BaselineMetrics;
  }[];
}

const ML_CONTRACT_COLUMNS = [
  {
    column: "city",
    type: "TEXT",
    desc: "Nama kota/kabupaten Jawa Barat (12 wilayah baku)",
  },
  {
    column: "target_time_wib",
    type: "TIMESTAMP",
    desc: "Jam target prakiraan (t + 1 jam, zona WIB)",
  },
  {
    column: "rain_probability",
    type: "DOUBLE PRECISION",
    desc: "Probabilitas hujan terkalibrasi [0,0 – 1,0]",
  },
  {
    column: "predicted_rain",
    type: "SMALLINT",
    desc: "Klasifikasi biner hujan (0 = kering, 1 = ≥ 0,1 mm)",
  },
  {
    column: "model_version",
    type: "TEXT",
    desc: "Identitas artefak model ML Wildan (mis. xgb-v1.0)",
  },
  {
    column: "generated_at",
    type: "TIMESTAMPTZ",
    desc: "Waktu inferensi terakhir ditulis ke Supabase",
  },
] as const;

export function PrediksiClient() {
  const dataset = baselineData as unknown as BaselineDataset;
  const [selectedCity, setSelectedCity] = useState<string>("all");

  const activePair = useMemo(() => {
    if (selectedCity === "all") return dataset.overall;
    const found = dataset.byCity.find((c) => c.city === selectedCity);
    return found
      ? { persistence: found.persistence, climatology: found.climatology }
      : dataset.overall;
  }, [dataset, selectedCity]);

  const f1ChartOption = useMemo<EChartsCoreOption>(() => {
    const sorted = [...dataset.byCity].sort(
      (a, b) => b.persistence.f1Pct - a.persistence.f1Pct,
    );
    return {
      animation: true,
      animationDuration: 300,
      grid: { left: 96, right: 24, top: 16, bottom: 26 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#112D2A",
        borderColor: "#112D2A",
        borderWidth: 0,
        padding: [8, 12],
        textStyle: {
          color: "#FBFBF7",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12.5,
        },
      },
      xAxis: {
        type: "value",
        min: 0,
        max: 100,
        interval: 20,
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
        data: sorted.map((c) => c.city),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: "#112D2A",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 12,
        },
      },
      series: [
        {
          name: "Baseline Persistensi (F1)",
          type: "bar",
          barGap: "20%",
          barWidth: 7,
          data: sorted.map((c) => ({
            value: c.persistence.f1Pct,
            itemStyle: {
              color: c.city === selectedCity ? "#CE502E" : "#112D2A",
              borderRadius: [0, 2, 2, 0],
            },
          })),
        },
        {
          name: "Baseline Klimatologi 2024 (F1)",
          type: "bar",
          barWidth: 7,
          data: sorted.map((c) => ({
            value: c.climatology.f1Pct,
            itemStyle: {
              color: "#BFCAC1",
              borderRadius: [0, 2, 2, 0],
            },
          })),
        },
      ],
    };
  }, [dataset.byCity, selectedCity]);

  const { persistence, climatology } = activePair;

  return (
    <div className="flex flex-col gap-5 pb-8">
      <EditorialPageHeader
        title="Prediksi hujan"
        subtitle={`${APP_META.defaultSubtitle} · Evaluasi acuan historis 2025`}
        controls={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="filter" type="button">
                <MapPin className="h-4 w-4 text-on-surface-muted" />
                <span>
                  {selectedCity === "all" ? "Semua wilayah" : selectedCity}
                </span>
                <ChevronDown className="h-4 w-4 text-on-surface-muted" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="max-h-72 overflow-y-auto"
            >
              <DropdownMenuItem
                onSelect={() => setSelectedCity("all")}
                className={cn(
                  "justify-between",
                  selectedCity === "all" && "font-semibold bg-surface-tinted",
                )}
              >
                <span>Semua wilayah (12)</span>
                {selectedCity === "all" ? (
                  <Check className="h-4 w-4 text-accent" />
                ) : null}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {KOTA_JABAR.map((k) => (
                <DropdownMenuItem
                  key={k.city}
                  onSelect={() => setSelectedCity(k.city)}
                  className={cn(
                    "justify-between",
                    selectedCity === k.city &&
                      "font-semibold bg-surface-tinted",
                  )}
                >
                  <span>{k.city}</span>
                  {selectedCity === k.city ? (
                    <Check className="h-4 w-4 text-accent" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      {/* Calm Operational Unavailable State (Stitch Screen 08) */}
      <section
        aria-label="Status prediksi operasional"
        className="py-4 px-4 md:py-5 md:px-6 border-y border-outline bg-surface-tinted/50 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 md:gap-8 items-start md:items-center"
      >
        <div className="flex flex-col gap-1.5">
          <span className="font-caption text-[12.5px] font-semibold text-on-surface-muted">
            Status prakiraan waktu nyata
          </span>
          <h2 className="font-headline text-[22px] md:text-[26px] leading-[1.2] tracking-[-0.015em] font-medium text-on-surface">
            Prediksi operasional belum tersedia
          </h2>
          <p className="font-body text-[14px] md:text-[14.5px] leading-[1.5] text-on-surface-muted max-w-[780px]">
            Jalur data Open-Meteo Historical Forecast beroperasi dengan jeda
            ketersediaan{" "}
            <strong className="font-semibold text-on-surface">H−2</strong> (data
            terbaru berakhir dua hari sebelum hari berjalan). Halaman ini hanya
            menyajikan evaluasi acuan historis nyata untuk target hujan jam
            berikutnya (
            <span className="tabular-nums">≥ 0,1 mm</span>) pada tahun 2025,
            sambil menunggu integrasi model Machine Learning dari Wildan.
          </p>
        </div>

        <div className="flex flex-col items-start md:items-end gap-1 border-t md:border-t-0 md:border-l border-outline pt-4 md:pt-0 md:pl-8">
          <span className="font-caption text-[12.5px] text-on-surface-muted">
            Jeda data baku
          </span>
          <span className="font-metric text-[30px] md:text-[36px] leading-none font-medium text-accent tabular-nums">
            H−2
          </span>
          <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
            Target: ≥ 0,1 mm (t+1)
          </span>
        </div>
      </section>

      {/* Historical Baseline Comparison KPIs */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-4 border-b border-outline">
        {/* Baseline 1: Persistence */}
        <div className="flex flex-col gap-3 border border-outline bg-surface p-5">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-outline">
            <div>
              <span className="font-caption text-[12px] font-medium text-accent">
                Acuan utama · t → t+1
              </span>
              <h3 className="font-headline text-[20px] font-medium text-on-surface">
                Baseline Persistensi
              </h3>
            </div>
            <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
              n = {formatNumberId(persistence.n)} pasangan jam
            </span>
          </div>
          <p className="font-body text-[13.5px] text-on-surface-muted">
            Memprediksi jam berikutnya hujan jika jam saat ini mencatat curah
            hujan ≥ 0,1 mm. Menjadi tolok ukur minimum yang harus dilampaui
            model ML.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                F1-Score
              </div>
              <div className="font-metric text-[26px] font-medium text-on-surface tabular-nums">
                {formatPercentId(persistence.f1Pct, 2)}
              </div>
            </div>
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                Akurasi
              </div>
              <div className="font-metric text-[26px] font-medium text-on-surface tabular-nums">
                {formatPercentId(persistence.accuracyPct, 2)}
              </div>
            </div>
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                Presisi / Recall
              </div>
              <div className="font-body text-[14.5px] font-semibold text-on-surface tabular-nums pt-1.5">
                {formatPercentId(persistence.precisionPct, 1)} /{" "}
                {formatPercentId(persistence.recallPct, 1)}
              </div>
            </div>
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                Brier Score
              </div>
              <div className="font-body text-[15px] font-semibold text-on-surface tabular-nums pt-1.5">
                {formatNumberId(persistence.brierScore, 4)}
              </div>
            </div>
          </div>
        </div>

        {/* Baseline 2: Climatology */}
        <div className="flex flex-col gap-3 border border-outline bg-surface p-5">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-outline">
            <div>
              <span className="font-caption text-[12px] font-medium text-on-surface-muted">
                Acuan pembanding · Pola jam 2024
              </span>
              <h3 className="font-headline text-[20px] font-medium text-on-surface">
                Baseline Klimatologi
              </h3>
            </div>
            <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
              Uji: 2025 · ambang 50%
            </span>
          </div>
          <p className="font-body text-[13.5px] text-on-surface-muted">
            Memprediksi hujan pada jam t+1 berdasarkan frekuensi historis jam &
            wilayah yang sama di tahun 2024 (≥ 50% → hujan).
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                F1-Score
              </div>
              <div className="font-metric text-[26px] font-medium text-on-surface tabular-nums">
                {formatPercentId(climatology.f1Pct, 2)}
              </div>
            </div>
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                Akurasi
              </div>
              <div className="font-metric text-[26px] font-medium text-on-surface tabular-nums">
                {formatPercentId(climatology.accuracyPct, 2)}
              </div>
            </div>
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                Presisi / Recall
              </div>
              <div className="font-body text-[14.5px] font-semibold text-on-surface tabular-nums pt-1.5">
                {formatPercentId(climatology.precisionPct, 1)} /{" "}
                {formatPercentId(climatology.recallPct, 1)}
              </div>
            </div>
            <div>
              <div className="font-caption text-[12px] text-on-surface-muted">
                Brier Score
              </div>
              <div className="font-body text-[15px] font-semibold text-on-surface tabular-nums pt-1.5">
                {formatNumberId(climatology.brierScore, 4)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Split: Per-City F1 Chart + Wildan ML Integration Contract */}
      <section className="grid grid-cols-1 xl:grid-cols-[54fr_46fr] gap-8 items-start">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-outline">
            <h2 className="font-headline text-[19px] md:text-[20.5px] font-medium text-on-surface">
              Perbandingan F1-Score baseline per wilayah (2025)
            </h2>
            <div className="flex items-center gap-4 text-[12px] text-on-surface-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-primary inline-block" />
                Persistensi
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-map-contour inline-block" />
                Klimatologi
              </span>
            </div>
          </div>
          <EChartsCanvas
            option={f1ChartOption}
            className="w-full h-[310px]"
            ariaLabel="Perbandingan F1-Score baseline persistensi dan klimatologi di 12 wilayah Jawa Barat tahun 2025"
          />
        </div>

        <div className="flex flex-col gap-3 border-t xl:border-t-0 xl:border-l border-outline pt-5 xl:pt-0 xl:pl-7">
          <div className="pb-2 border-b border-outline">
            <h2 className="font-headline text-[19px] md:text-[20.5px] font-medium text-on-surface">
              Kontrak integrasi ML Wildan
            </h2>
            <p className="font-body text-[13.5px] text-on-surface-muted mt-0.5">
              Skema tabel Supabase (<code className="text-on-surface">public.ml_rain_predictions</code>) yang disiapkan agar hasil inferensi model ML dapat langsung tampil di halaman ini.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-outline text-on-surface-muted text-[12px]">
                  <th className="py-2 pr-3">Kolom</th>
                  <th className="py-2 pr-3">Tipe</th>
                  <th className="py-2">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {ML_CONTRACT_COLUMNS.map((c) => (
                  <tr key={c.column}>
                    <td className="py-2 pr-3 font-mono text-[12px] text-on-surface whitespace-nowrap">
                      {c.column}
                    </td>
                    <td className="py-2 pr-3 font-caption text-[11.5px] text-on-surface-muted whitespace-nowrap">
                      {c.type}
                    </td>
                    <td className="py-2 text-on-surface-muted">{c.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
