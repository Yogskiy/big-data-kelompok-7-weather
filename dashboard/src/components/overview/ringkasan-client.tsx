"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowRight, Calendar, Check, ChevronDown, MapPin } from "lucide-react";
import { KOTA_JABAR } from "@/lib/constants";
import type { OverviewResponse } from "@/lib/types/overview";
import {
  cn,
  formatHourWib,
  formatMmId,
  formatNumberId,
  formatPercentId,
} from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import {
  EditorialKpiStrip,
  type KpiItem,
} from "@/components/editorial/kpi-strip";
import { HourlyRainChart } from "@/components/charts/hourly-rain-chart";
import { MonthlyRainChart } from "@/components/charts/monthly-rain-chart";
import { JabarRainMap } from "@/components/maps/jabar-rain-map";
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

interface DatePreset {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
}

const DATE_PRESETS: readonly DatePreset[] = [
  {
    id: "2024-2025",
    label: "1 Jan 2024 – 31 Des 2025",
    startDate: "2024-01-01",
    endDate: "2025-12-31",
  },
  {
    id: "2024",
    label: "1 Jan 2024 – 31 Des 2024",
    startDate: "2024-01-01",
    endDate: "2024-12-31",
  },
  {
    id: "2025",
    label: "1 Jan 2025 – 31 Des 2025",
    startDate: "2025-01-01",
    endDate: "2025-12-31",
  },
] as const;

const MONTHS_SHORT_ID = [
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

function formatMaxDateContext(
  city: string | null,
  isoTime: string | null,
): string {
  if (!city || !isoTime) return "Tidak ada kejadian";
  const datePart = isoTime.slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  if (!y || !m || !d) return city;
  return `${city} · ${d} ${MONTHS_SHORT_ID[m - 1] ?? m} ${y}`;
}

function formatRangeButtonLabel(startDate: string, endDate: string): string {
  const preset = DATE_PRESETS.find(
    (p) => p.startDate === startDate && p.endDate === endDate,
  );
  if (preset) return preset.label;
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    return `${d} ${MONTHS_SHORT_ID[m - 1] ?? m} ${y}`;
  };
  return `${fmt(startDate)} – ${fmt(endDate)}`;
}

async function fetchOverview(params: {
  city: string;
  startDate: string;
  endDate: string;
}): Promise<OverviewResponse> {
  const qs = new URLSearchParams({
    city: params.city,
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const res = await fetch(`/api/overview?${qs.toString()}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memuat ringkasan data cuaca.");
  }
  return (await res.json()) as OverviewResponse;
}

interface RingkasanClientProps {
  initialData: OverviewResponse;
}

export function RingkasanClient({ initialData }: RingkasanClientProps) {
  // Applied filter state (triggers API fetch)
  const [applied, setApplied] = useState({
    city: initialData.meta.city,
    startDate: initialData.meta.startDate,
    endDate: initialData.meta.endDate,
  });

  // Draft filter state (controlled by dropdowns before clicking Terapkan)
  const [draftCity, setDraftCity] = useState(initialData.meta.city);
  const [draftStart, setDraftStart] = useState(initialData.meta.startDate);
  const [draftEnd, setDraftEnd] = useState(initialData.meta.endDate);

  const isDefaultQuery =
    applied.city === initialData.meta.city &&
    applied.startDate === initialData.meta.startDate &&
    applied.endDate === initialData.meta.endDate;

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["overview", applied.city, applied.startDate, applied.endDate],
    queryFn: () => fetchOverview(applied),
    initialData: isDefaultQuery ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const hasPendingDraftChanges =
    draftCity !== applied.city ||
    draftStart !== applied.startDate ||
    draftEnd !== applied.endDate;

  const handleApply = () => {
    setApplied({
      city: draftCity,
      startDate: draftStart,
      endDate: draftEnd,
    });
  };

  const handleResetFilters = () => {
    setDraftCity("all");
    setDraftStart("2024-01-01");
    setDraftEnd("2025-12-31");
    setApplied({
      city: "all",
      startDate: "2024-01-01",
      endDate: "2025-12-31",
    });
  };

  const handleSelectCityFromVisual = (city: string) => {
    const nextCity = applied.city === city ? "all" : city;
    setDraftCity(nextCity);
    setApplied((prev) => ({ ...prev, city: nextCity }));
  };

  const kpiItems = useMemo<KpiItem[]>(() => {
    if (!data) return [];
    const { kpis } = data;
    return [
      {
        label: "Frekuensi hujan",
        value: formatPercentId(kpis.rainFrequencyPct, 2),
        context: `${formatNumberId(kpis.rainHours)} jam hujan`,
      },
      {
        label: "Hujan lebat",
        value: formatPercentId(kpis.heavyRainFrequencyPct, 2),
        context: `${formatNumberId(kpis.heavyRainHours)} jam di atas 10 mm`,
      },
      {
        label: "Maksimum per jam",
        value: formatMmId(kpis.maxHourlyMm, 1),
        context: formatMaxDateContext(kpis.maxHourlyCity, kpis.maxHourlyTime),
      },
      {
        label: "Hujan berlanjut",
        value: formatPercentId(kpis.rainPersistencePct, 2),
        context: "Saat jam sebelumnya hujan",
      },
    ];
  }, [data]);

  const topSixCities = useMemo(() => {
    if (!data) return [];
    const top6 = data.cities.slice(0, 6);
    if (
      applied.city !== "all" &&
      !top6.some((c) => c.city === applied.city)
    ) {
      const selected = data.cities.find((c) => c.city === applied.city);
      if (selected) {
        return [...top6.slice(0, 5), selected];
      }
    }
    return top6;
  }, [data, applied.city]);

  const rankingScaleMax = useMemo(() => {
    if (!data || data.cities.length === 0) return 60;
    const maxPct = Math.max(...data.cities.map((c) => c.rainFrequencyPct));
    return maxPct > 80 ? 100 : maxPct > 60 ? 80 : 60;
  }, [data]);

  const highlightedCity =
    applied.city !== "all" ? applied.city : (data?.cities[0]?.city ?? null);

  const pageSubtitle = data
    ? `Open-Meteo · ${formatNumberId(data.kpis.totalObservations)} observasi · ${
        data.meta.city === "all"
          ? `${data.meta.citiesCount} wilayah`
          : data.meta.city
      } · ${data.meta.periodLabel} · WIB · ${
        data.meta.source === "supabase" ? "Supabase Live" : "Snapshot Silver"
      }`
    : "Open-Meteo · 210.528 observasi · 12 wilayah · WIB";

  const cityButtonLabel =
    draftCity === "all" ? "Semua wilayah" : draftCity;

  return (
    <div className="flex flex-col gap-3.5 pb-6">
      <EditorialPageHeader
        title="Pola hujan Jawa Barat"
        subtitle={pageSubtitle}
        controls={
          <>
            {/* Filter Wilayah */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="filter"
                  type="button"
                  aria-label="Pilih wilayah pengamatan"
                >
                  <MapPin
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                  <span>{cityButtonLabel}</span>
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
                    <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {KOTA_JABAR.map((item) => (
                  <DropdownMenuItem
                    key={item.city}
                    onSelect={() => setDraftCity(item.city)}
                    className={cn(
                      "justify-between",
                      draftCity === item.city &&
                        "font-semibold bg-surface-tinted",
                    )}
                  >
                    <span>{item.city}</span>
                    {draftCity === item.city ? (
                      <Check
                        className="h-4 w-4 text-accent"
                        aria-hidden="true"
                      />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Filter Rentang Tanggal */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="filter"
                  type="button"
                  aria-label="Pilih rentang tanggal"
                >
                  <Calendar
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                  <span className="tabular-nums">
                    {formatRangeButtonLabel(draftStart, draftEnd)}
                  </span>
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
                        <Check
                          className="h-4 w-4 text-accent"
                          aria-hidden="true"
                        />
                      ) : null}
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
                <div
                  className="px-3 py-2 flex flex-col gap-2"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <span className="font-caption text-[11.5px] font-medium text-on-surface-muted">
                    Rentang kustom (WIB)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[11px] text-on-surface-muted">
                      <span>Mulai</span>
                      <input
                        type="date"
                        value={draftStart}
                        onChange={(e) => setDraftStart(e.target.value)}
                        className="border border-outline rounded-sm px-1.5 py-1 text-[12px] text-on-surface bg-surface tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[11px] text-on-surface-muted">
                      <span>Sampai</span>
                      <input
                        type="date"
                        value={draftEnd}
                        onChange={(e) => setDraftEnd(e.target.value)}
                        className="border border-outline rounded-sm px-1.5 py-1 text-[12px] text-on-surface bg-surface tabular-nums"
                      />
                    </label>
                  </div>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Tombol Terapkan */}
            <Button
              variant="default"
              size="default"
              type="button"
              onClick={handleApply}
              disabled={isFetching}
              className="relative"
            >
              <span>{isFetching ? "Memuat…" : "Terapkan"}</span>
              {hasPendingDraftChanges && !isFetching ? (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-accent"
                />
              ) : null}
            </Button>
          </>
        }
      />

      {/* Error State */}
      {isError ? (
        <ErrorDataState
          description={
            error instanceof Error
              ? error.message
              : "Gagal mengambil data ringkasan cuaca."
          }
          onRetry={() => refetch()}
        />
      ) : null}

      {/* Initial Loading State */}
      {!isError && isPending && !data ? (
        <div className="flex flex-col gap-5">
          <KpiRowSkeleton />
          <ChartSkeleton heightClass="h-[215px]" />
        </div>
      ) : null}

      {/* Empty Filter State */}
      {!isError && data && data.kpis.totalObservations === 0 ? (
        <EmptyFilterState
          title="Tidak ada observasi pada filter ini"
          description={
            data.meta.note ??
            "Rentang tanggal atau wilayah yang dipilih tidak menghasilkan observasi. Kembalikan filter ke periode bawaan 2024–2025."
          }
          onReset={handleResetFilters}
        />
      ) : null}

      {/* Active Data View */}
      {!isError && data && data.kpis.totalObservations > 0 ? (
        <div
          className={cn(
            "flex flex-col gap-3.5 transition-opacity duration-[120ms]",
            isFetching && "opacity-75",
          )}
        >
          {/* Four KPIs */}
          <EditorialKpiStrip items={kpiItems} />

          {/* Main Story: 30% Narrative / 70% Hourly ECharts */}
          <section className="grid grid-cols-1 lg:grid-cols-[30%_1fr] gap-5 lg:gap-6 pb-4 border-b border-outline items-center">
            <div className="flex flex-col gap-2.5 lg:gap-3 pr-2">
              <span className="font-caption text-[13px] font-medium text-on-surface-muted">
                Frekuensi hujan per jam · WIB
                {applied.city !== "all" ? ` · ${applied.city}` : ""}
              </span>
              <h2 className="font-headline text-[22px] md:text-[26px] xl:text-[31px] leading-[1.18] tracking-[-0.015em] font-medium text-on-surface max-w-[330px]">
                Hujan paling sering turun pukul{" "}
                {String(data.narrative.peakHour).padStart(2, "0")}.00
              </h2>
              <p className="font-body text-[14.5px] leading-[1.45] text-on-surface-muted tabular-nums">
                Frekuensi puncak mencapai{" "}
                <strong className="font-semibold text-on-surface">
                  {formatPercentId(data.narrative.peakPct, 1)}
                </strong>
                , sedangkan terendah terjadi pukul{" "}
                {formatHourWib(data.narrative.minHour)} (
                {formatPercentId(data.narrative.minPct, 1)}).
              </p>
              <div className="pt-0.5 flex flex-wrap items-center gap-4">
                <Link
                  href="/pola-waktu"
                  className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1.5 text-on-surface border-b border-accent pb-0.5 hover:text-accent transition-colors duration-[120ms] ease-out"
                >
                  <span className="font-label text-[14px] font-semibold">
                    Lihat pola waktu
                  </span>
                  <ArrowRight
                    className="h-4 w-4 text-accent"
                    aria-hidden="true"
                  />
                </Link>
                {applied.city !== "all" ? (
                  <button
                    type="button"
                    onClick={() => handleSelectCityFromVisual(applied.city)}
                    className="font-caption text-[12.5px] text-on-surface-muted underline decoration-outline underline-offset-4 hover:text-on-surface cursor-pointer"
                  >
                    Tampilkan semua wilayah
                  </button>
                ) : null}
              </div>
            </div>

            <HourlyRainChart
              data={data.hourly}
              peakHour={data.narrative.peakHour}
              peakPct={data.narrative.peakPct}
              minHour={data.narrative.minHour}
              minPct={data.narrative.minPct}
            />
          </section>

          {/* Bottom Three Columns: 39% Map / 28% Ranking / 33% Monthly Trend */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[39fr_28fr_33fr] gap-6 items-start pt-0.5">
            {/* Column 1: MapLibre GL JS Map */}
            <div className="flex flex-col gap-2 md:col-span-2 xl:col-span-1">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-headline text-[20.5px] leading-tight font-medium text-on-surface">
                  Sebaran hujan
                </h2>
                <span className="font-caption text-[12.5px] text-on-surface-muted">
                  12 wilayah · klik titik untuk saring
                </span>
              </div>
              <JabarRainMap
                cities={data.cities}
                highlightedCity={highlightedCity}
                onSelectCity={handleSelectCityFromVisual}
              />
            </div>

            {/* Column 2: Top 6 City Ranking */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <h2 className="font-headline text-[20.5px] leading-tight font-medium text-on-surface">
                  Wilayah paling sering hujan
                </h2>
              </div>

              <div className="flex flex-col gap-2 pt-0.5">
                {topSixCities.map((row, idx) => {
                  const isHighlighted = row.city === highlightedCity;
                  const widthPct = Math.min(
                    100,
                    (row.rainFrequencyPct / rankingScaleMax) * 100,
                  );
                  const barTone = isHighlighted
                    ? "bg-accent"
                    : idx <= 1
                      ? "bg-primary"
                      : idx === 2
                        ? "bg-primary/85"
                        : idx === 3
                          ? "bg-primary/75"
                          : "bg-primary/65";

                  return (
                    <button
                      key={row.city}
                      type="button"
                      onClick={() => handleSelectCityFromVisual(row.city)}
                      className="w-full text-left flex flex-col gap-1 group cursor-pointer"
                      aria-pressed={applied.city === row.city}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            "font-body text-[14px] text-on-surface group-hover:text-accent transition-colors duration-[120ms]",
                            isHighlighted && "font-semibold",
                          )}
                        >
                          {row.city}
                        </span>
                        <span
                          className={cn(
                            "font-body text-[14px] text-on-surface tabular-nums",
                            isHighlighted && "font-semibold text-accent",
                          )}
                        >
                          {formatPercentId(row.rainFrequencyPct, 2)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-surface-tinted overflow-hidden">
                        <div
                          className={cn(
                            "h-full transition-all duration-300 ease-out",
                            barTone,
                          )}
                          style={{ width: `${widthPct.toFixed(1)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-1 flex items-center justify-between">
                <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
                  Skala 0–{rankingScaleMax}%
                </span>
                <Link
                  href="/peta-cuaca"
                  className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1 text-on-surface hover:text-accent transition-colors duration-[120ms] ease-out"
                >
                  <span className="font-label text-[13.5px] font-semibold underline decoration-outline underline-offset-4">
                    Lihat 12 wilayah
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Column 3: Monthly Rain Trend (Apache ECharts) */}
            <MonthlyRainChart data={data.monthly} />
          </section>
        </div>
      ) : null}
    </div>
  );
}
