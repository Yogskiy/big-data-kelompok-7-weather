"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Calendar, Check, ChevronDown, Clock, MapPin } from "lucide-react";
import { KOTA_JABAR } from "@/lib/constants";
import {
  HOUR_BANDS,
  MONTHS_FULL_ID,
  type HourBandId,
  type TemporalResponse,
} from "@/lib/types/temporal";
import {
  cn,
  formatHourWib,
  formatNumberId,
  formatPercentId,
} from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import { HourlyRainChart } from "@/components/charts/hourly-rain-chart";
import { CombinedMonthlyChart } from "@/components/charts/combined-monthly-chart";
import { MonthlyRainChart } from "@/components/charts/monthly-rain-chart";
import { RainHeatmapChart } from "@/components/charts/rain-heatmap-chart";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChartSkeleton,
  EmptyFilterState,
  ErrorDataState,
  KpiRowSkeleton,
} from "@/components/ui/data-states";

const DATE_PRESETS = [
  { id: "2024-2025", label: "1 Jan 2024 – 31 Des 2025", startDate: "2024-01-01", endDate: "2025-12-31" },
  { id: "2024", label: "1 Jan 2024 – 31 Des 2024", startDate: "2024-01-01", endDate: "2024-12-31" },
  { id: "2025", label: "1 Jan 2025 – 31 Des 2025", startDate: "2025-01-01", endDate: "2025-12-31" },
] as const;

async function fetchTemporal(params: {
  city: string;
  startDate: string;
  endDate: string;
  hourBand: HourBandId;
}): Promise<TemporalResponse> {
  const qs = new URLSearchParams({
    city: params.city,
    startDate: params.startDate,
    endDate: params.endDate,
    hourBand: params.hourBand,
  });
  const res = await fetch(`/api/temporal?${qs.toString()}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memuat analisis pola waktu.");
  }
  return (await res.json()) as TemporalResponse;
}

export function PolaWaktuClient({
  initialData,
}: {
  initialData: TemporalResponse;
}) {
  const [applied, setApplied] = useState({
    city: initialData.meta.city,
    startDate: initialData.meta.startDate,
    endDate: initialData.meta.endDate,
    hourBand: initialData.meta.hourBand,
  });

  const [draftCity, setDraftCity] = useState(initialData.meta.city);
  const [draftStart, setDraftStart] = useState(initialData.meta.startDate);
  const [draftEnd, setDraftEnd] = useState(initialData.meta.endDate);
  const [draftBand, setDraftBand] = useState<HourBandId>(
    initialData.meta.hourBand,
  );
  const [monthlyView, setMonthlyView] = useState<"combined" | "byYear">(
    "combined",
  );

  const isDefault =
    applied.city === initialData.meta.city &&
    applied.startDate === initialData.meta.startDate &&
    applied.endDate === initialData.meta.endDate &&
    applied.hourBand === initialData.meta.hourBand;

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: [
      "temporal",
      applied.city,
      applied.startDate,
      applied.endDate,
      applied.hourBand,
    ],
    queryFn: () => fetchTemporal(applied),
    initialData: isDefault ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const hasDraftChanges =
    draftCity !== applied.city ||
    draftStart !== applied.startDate ||
    draftEnd !== applied.endDate ||
    draftBand !== applied.hourBand;

  const handleApply = () => {
    setApplied({
      city: draftCity,
      startDate: draftStart,
      endDate: draftEnd,
      hourBand: draftBand,
    });
  };

  const handleReset = () => {
    setDraftCity("all");
    setDraftStart("2024-01-01");
    setDraftEnd("2025-12-31");
    setDraftBand("all");
    setApplied({
      city: "all",
      startDate: "2024-01-01",
      endDate: "2025-12-31",
      hourBand: "all",
    });
  };

  const currentBandLabel =
    HOUR_BANDS.find((b) => b.id === draftBand)?.label ??
    "Semua jam (00–23 WIB)";
  const currentRangeLabel =
    DATE_PRESETS.find(
      (p) => p.startDate === draftStart && p.endDate === draftEnd,
    )?.label ?? `${draftStart} – ${draftEnd}`;

  const subtitle = data
    ? `Open-Meteo · ${formatNumberId(data.kpis.totalObservations)} observasi · ${
        data.meta.city === "all"
          ? `${data.meta.citiesCount} wilayah`
          : data.meta.city
      } · ${data.meta.hourBandLabel} · ${
        data.meta.source === "supabase" ? "Supabase Live" : "Snapshot Silver"
      }`
    : "Open-Meteo · 210.528 observasi · 12 wilayah · WIB";

  const wettestMonthName = data
    ? (MONTHS_FULL_ID[data.kpis.wettestMonth - 1] ?? "Januari")
    : "Januari";
  const driestMonthName = data
    ? (MONTHS_FULL_ID[data.kpis.driestMonth - 1] ?? "Juli")
    : "Juli";

  return (
    <div className="flex flex-col gap-4 pb-8">
      <EditorialPageHeader
        title="Pola waktu hujan"
        subtitle={subtitle}
        controls={
          <>
            {/* Filter Rentang Jam */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="filter" type="button">
                  <Clock
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                  <span>{currentBandLabel}</span>
                  <ChevronDown
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {HOUR_BANDS.map((band) => (
                  <DropdownMenuItem
                    key={band.id}
                    onSelect={() => setDraftBand(band.id)}
                    className={cn(
                      "justify-between",
                      draftBand === band.id &&
                        "font-semibold bg-surface-tinted",
                    )}
                  >
                    <span>{band.label}</span>
                    {draftBand === band.id ? (
                      <Check className="h-4 w-4 text-accent" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Filter Wilayah */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="filter" type="button">
                  <MapPin
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                  <span>
                    {draftCity === "all" ? "Semua wilayah" : draftCity}
                  </span>
                  <ChevronDown
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="max-h-72 overflow-y-auto"
              >
                <DropdownMenuItem
                  onSelect={() => setDraftCity("all")}
                  className={cn(
                    "justify-between",
                    draftCity === "all" && "font-semibold bg-surface-tinted",
                  )}
                >
                  <span>Semua wilayah (12)</span>
                  {draftCity === "all" ? (
                    <Check className="h-4 w-4 text-accent" />
                  ) : null}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {KOTA_JABAR.map((k) => (
                  <DropdownMenuItem
                    key={k.city}
                    onSelect={() => setDraftCity(k.city)}
                    className={cn(
                      "justify-between",
                      draftCity === k.city &&
                        "font-semibold bg-surface-tinted",
                    )}
                  >
                    <span>{k.city}</span>
                    {draftCity === k.city ? (
                      <Check className="h-4 w-4 text-accent" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Filter Tanggal */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="filter" type="button">
                  <Calendar
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                  <span className="tabular-nums">{currentRangeLabel}</span>
                  <ChevronDown
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {DATE_PRESETS.map((preset) => {
                  const selected =
                    draftStart === preset.startDate &&
                    draftEnd === preset.endDate;
                  return (
                    <DropdownMenuItem
                      key={preset.id}
                      onSelect={() => {
                        setDraftStart(preset.startDate);
                        setDraftEnd(preset.endDate);
                      }}
                      className={cn(
                        "justify-between tabular-nums",
                        selected && "font-semibold bg-surface-tinted",
                      )}
                    >
                      <span>{preset.label}</span>
                      {selected ? (
                        <Check className="h-4 w-4 text-accent" />
                      ) : null}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="default"
              size="default"
              type="button"
              onClick={handleApply}
              disabled={isFetching}
            >
              <span>{isFetching ? "Memuat…" : "Terapkan"}</span>
              {hasDraftChanges && !isFetching ? (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-accent"
                />
              ) : null}
            </Button>
          </>
        }
      />

      {isError ? (
        <ErrorDataState
          description={
            error instanceof Error
              ? error.message
              : "Gagal memuat pola waktu hujan."
          }
          onRetry={() => refetch()}
        />
      ) : null}

      {!isError && isPending && !data ? (
        <div className="flex flex-col gap-5">
          <KpiRowSkeleton />
          <ChartSkeleton heightClass="h-[220px]" />
        </div>
      ) : null}

      {!isError && data && data.kpis.totalObservations === 0 ? (
        <EmptyFilterState
          description={data.meta.note}
          onReset={handleReset}
        />
      ) : null}

      {!isError && data && data.kpis.totalObservations > 0 ? (
        <div
          className={cn(
            "flex flex-col gap-5 transition-opacity duration-[120ms]",
            isFetching && "opacity-75",
          )}
        >
          {/* Four Temporal KPIs (matching Stitch Screen 05) */}
          <section
            aria-label="Ringkasan pola waktu"
            className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 lg:gap-8 py-3 border-y border-outline"
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Jam puncak
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
                {formatHourWib(data.kpis.peakHour)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatPercentId(data.kpis.peakHourPct, 1)} frekuensi hujan
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Jam terendah
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
                {formatHourWib(data.kpis.minHour)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatPercentId(data.kpis.minHourPct, 1)} frekuensi hujan
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Bulan terbasah
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface">
                {wettestMonthName}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatPercentId(data.kpis.wettestMonthPct, 1)} rata-rata periode
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Minimum musiman
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-accent">
                {driestMonthName}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatPercentId(data.kpis.driestMonthPct, 1)} rata-rata periode
              </span>
            </div>
          </section>

          {/* Band 1: 24-Hour Diurnal Curve */}
          <section className="grid grid-cols-1 lg:grid-cols-[30%_1fr] gap-5 lg:gap-6 pb-5 border-b border-outline items-center">
            <div className="flex flex-col gap-2 pr-2">
              <span className="font-caption text-[13px] font-medium text-on-surface-muted">
                Siklus harian · {data.meta.hourBandLabel}
              </span>
              <h2 className="font-headline text-[22px] md:text-[25px] xl:text-[28px] leading-[1.18] tracking-[-0.015em] font-medium text-on-surface max-w-[330px]">
                Lonjakan konvektif memuncak pukul{" "}
                {String(data.kpis.peakHour).padStart(2, "0")}.00
              </h2>
              <p className="font-body text-[14.5px] leading-[1.45] text-on-surface-muted tabular-nums">
                Peluang hujan turun hingga{" "}
                {formatPercentId(data.kpis.minHourPct, 1)} pada pukul{" "}
                {formatHourWib(data.kpis.minHour)} lalu meningkat hingga{" "}
                {formatPercentId(data.kpis.peakHourPct, 1)} di jam puncak.
              </p>
              <div className="mt-1 px-3 py-2 border-l-2 border-primary bg-surface-tinted/60 text-[13px] text-on-surface tabular-nums">
                Jendela luar ruang paling kering:{" "}
                <strong className="font-semibold">
                  {data.kpis.bestOutdoorWindowLabel}
                </strong>{" "}
                (rata-rata {formatPercentId(data.kpis.bestOutdoorWindowPct, 1)})
              </div>
            </div>

            <HourlyRainChart
              data={data.hourly}
              peakHour={data.kpis.peakHour}
              peakPct={data.kpis.peakHourPct}
              minHour={data.kpis.minHour}
              minPct={data.kpis.minHourPct}
            />
          </section>

          {/* Band 2: Seasonal Monthly Cycle */}
          <section className="grid grid-cols-1 lg:grid-cols-[30%_1fr] gap-5 lg:gap-6 pb-5 border-b border-outline items-center">
            <div className="flex flex-col gap-2.5 pr-2">
              <span className="font-caption text-[13px] font-medium text-on-surface-muted">
                Siklus musiman · {data.meta.periodLabel}
              </span>
              <h2 className="font-headline text-[22px] md:text-[25px] xl:text-[28px] leading-[1.18] tracking-[-0.015em] font-medium text-on-surface max-w-[330px]">
                Titik terkering jatuh pada bulan {driestMonthName}
              </h2>
              <p className="font-body text-[14.5px] leading-[1.45] text-on-surface-muted tabular-nums">
                Frekuensi hujan bulanan bergerak dari puncak{" "}
                {formatPercentId(data.kpis.wettestMonthPct, 1)} di{" "}
                {wettestMonthName} ke titik terendah{" "}
                {formatPercentId(data.kpis.driestMonthPct, 1)} pada{" "}
                {driestMonthName}.
              </p>

              <div className="pt-1 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMonthlyView("combined")}
                  className={cn(
                    "px-2.5 py-1 rounded-sm text-[12px] font-medium transition-colors duration-[120ms] cursor-pointer",
                    monthlyView === "combined"
                      ? "bg-primary text-on-primary"
                      : "border border-outline bg-surface text-on-surface-muted hover:text-on-surface",
                  )}
                >
                  Gabungan
                </button>
                <button
                  type="button"
                  onClick={() => setMonthlyView("byYear")}
                  className={cn(
                    "px-2.5 py-1 rounded-sm text-[12px] font-medium transition-colors duration-[120ms] cursor-pointer",
                    monthlyView === "byYear"
                      ? "bg-primary text-on-primary"
                      : "border border-outline bg-surface text-on-surface-muted hover:text-on-surface",
                  )}
                >
                  Perbandingan tahun
                </button>
              </div>
            </div>

            <div>
              {monthlyView === "combined" ? (
                <CombinedMonthlyChart
                  data={data.monthlyCombined}
                  wettestMonth={data.kpis.wettestMonth}
                  wettestMonthPct={data.kpis.wettestMonthPct}
                  driestMonth={data.kpis.driestMonth}
                  driestMonthPct={data.kpis.driestMonthPct}
                />
              ) : (
                <MonthlyRainChart data={data.monthlyByYear} />
              )}
            </div>
          </section>

          {/* Band 3: 24 Jam x 12 Bulan Heatmap */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
              <div>
                <h2 className="font-headline text-[21px] leading-tight font-medium text-on-surface">
                  Heatmap frekuensi hujan (24 jam × 12 bulan)
                </h2>
                <p className="font-body text-[13.5px] text-on-surface-muted">
                  Arahkan kursor ke tiap sel untuk melihat peluang hujan historis
                  pada kombinasi bulan dan jam (WIB). Warna terakota menandai
                  jendela hujan paling intensif.
                </p>
              </div>
              <span className="font-caption text-[12px] text-on-surface-muted tabular-nums whitespace-nowrap">
                {data.heatmap.length} sel aktif
              </span>
            </div>

            <RainHeatmapChart cells={data.heatmap} />
          </section>
        </div>
      ) : null}
    </div>
  );
}
