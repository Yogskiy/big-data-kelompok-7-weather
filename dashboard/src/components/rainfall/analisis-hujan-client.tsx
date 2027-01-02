"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Calendar, Check, ChevronDown, MapPin } from "lucide-react";
import { KOTA_JABAR } from "@/lib/constants";
import type { RainfallResponse } from "@/lib/types/rainfall";
import { cn, formatMmId, formatNumberId, formatPercentId } from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import { PersistenceBarChart } from "@/components/charts/persistence-bar-chart";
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

function formatTimestampWib(iso: string | null): string {
  if (!iso) return "—";
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 16).replace(":", ".");
  const [y, m, d] = datePart.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS_SHORT_ID[m - 1] ?? m} ${y} ${timePart} WIB`;
}

async function fetchRainfall(params: {
  city: string;
  startDate: string;
  endDate: string;
}): Promise<RainfallResponse> {
  const qs = new URLSearchParams({
    city: params.city,
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const res = await fetch(`/api/rainfall?${qs.toString()}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memuat analisis hujan.");
  }
  return (await res.json()) as RainfallResponse;
}

export function AnalisisHujanClient({
  initialData,
}: {
  initialData: RainfallResponse;
}) {
  const [applied, setApplied] = useState({
    city: initialData.meta.city,
    startDate: initialData.meta.startDate,
    endDate: initialData.meta.endDate,
  });
  const [draftCity, setDraftCity] = useState(initialData.meta.city);
  const [draftStart, setDraftStart] = useState(initialData.meta.startDate);
  const [draftEnd, setDraftEnd] = useState(initialData.meta.endDate);
  const [rainOnlyDist, setRainOnlyDist] = useState(false);

  const isDefault =
    applied.city === initialData.meta.city &&
    applied.startDate === initialData.meta.startDate &&
    applied.endDate === initialData.meta.endDate;

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["rainfall", applied.city, applied.startDate, applied.endDate],
    queryFn: () => fetchRainfall(applied),
    initialData: isDefault ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const handleApply = () => {
    setApplied({ city: draftCity, startDate: draftStart, endDate: draftEnd });
  };

  const handleReset = () => {
    setDraftCity("all");
    setDraftStart("2024-01-01");
    setDraftEnd("2025-12-31");
    setApplied({
      city: "all",
      startDate: "2024-01-01",
      endDate: "2025-12-31",
    });
  };

  const currentRangeLabel =
    DATE_PRESETS.find(
      (p) => p.startDate === draftStart && p.endDate === draftEnd,
    )?.label ?? `${draftStart} – ${draftEnd}`;

  const subtitle = data
    ? `Open-Meteo · ${formatNumberId(data.kpis.totalObservations)} observasi · ${
        data.meta.city === "all"
          ? `${data.meta.citiesCount} wilayah`
          : data.meta.city
      } · ${data.meta.periodLabel} · WIB · ${
        data.meta.source === "supabase" ? "Supabase Live" : "Snapshot Silver"
      }`
    : "Open-Meteo · 210.528 observasi · 12 wilayah · WIB";

  const visibleCategories = data
    ? rainOnlyDist
      ? data.categories.filter((c) => c.key !== "kering")
      : data.categories
    : [];
  const maxCategoryHours = visibleCategories.reduce(
    (acc, c) => Math.max(acc, c.hours),
    1,
  );

  return (
    <div className="flex flex-col gap-4 pb-8">
      <EditorialPageHeader
        title="Analisis hujan"
        subtitle={subtitle}
        controls={
          <>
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
              {isFetching ? "Memuat…" : "Terapkan"}
            </Button>
          </>
        }
      />

      {isError ? (
        <ErrorDataState
          description={
            error instanceof Error
              ? error.message
              : "Gagal memuat analisis hujan."
          }
          onRetry={() => refetch()}
        />
      ) : null}

      {!isError && isPending && !data ? (
        <div className="flex flex-col gap-5">
          <KpiRowSkeleton />
          <ChartSkeleton heightClass="h-[260px]" />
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
            "flex flex-col gap-6 transition-opacity duration-[120ms]",
            isFetching && "opacity-75",
          )}
        >
          {/* Four Intensity & Persistence KPIs (Stitch Screen 06) */}
          <section
            aria-label="Ringkasan intensitas dan persistensi"
            className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 lg:gap-8 py-3 border-y border-outline"
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Total observasi
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
                {formatNumberId(data.kpis.totalObservations)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatNumberId(data.kpis.rainHours)} jam tercatat hujan
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Observasi &gt; 10 mm/jam
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-accent tabular-nums">
                {formatNumberId(data.kpis.extremeHours)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatNumberId(data.kpis.heavyHours)} lebat +{" "}
                {formatNumberId(data.kpis.veryHeavyHours)} sangat lebat
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Persistensi satu jam
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
                {formatPercentId(data.kpis.persistencePct, 2)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatNumberId(data.kpis.continuedPairs)} dari{" "}
                {formatNumberId(data.kpis.persistencePairs)} awal hujan
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Intensitas puncak
              </span>
              <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
                {formatMmId(data.kpis.maxHourlyMm, 1)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {data.kpis.maxHourlyCity
                  ? `${data.kpis.maxHourlyCity} · ${formatTimestampWib(data.kpis.maxHourlyTime)}`
                  : "—"}
              </span>
            </div>
          </section>

          {/* Main 55 / 45 Split */}
          <div className="grid grid-cols-1 xl:grid-cols-[55fr_45fr] gap-8 items-start">
            {/* Left: Category Distribution + City Persistence Bar Chart */}
            <div className="flex flex-col gap-7">
              <section className="flex flex-col gap-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-outline pb-2">
                  <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
                    Distribusi jam menurut kategori hujan
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRainOnlyDist(false)}
                      className={cn(
                        "px-2.5 py-1 rounded-sm text-[12px] font-medium cursor-pointer transition-colors duration-[120ms]",
                        !rainOnlyDist
                          ? "bg-primary text-on-primary"
                          : "border border-outline bg-surface text-on-surface-muted hover:text-on-surface",
                      )}
                    >
                      Semua jam
                    </button>
                    <button
                      type="button"
                      onClick={() => setRainOnlyDist(true)}
                      className={cn(
                        "px-2.5 py-1 rounded-sm text-[12px] font-medium cursor-pointer transition-colors duration-[120ms]",
                        rainOnlyDist
                          ? "bg-primary text-on-primary"
                          : "border border-outline bg-surface text-on-surface-muted hover:text-on-surface",
                      )}
                    >
                      Hanya jam hujan
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-3.5">
                  {visibleCategories.map((cat) => {
                    const widthPct = Math.max(
                      cat.hours > 0 ? 1.2 : 0,
                      (cat.hours / maxCategoryHours) * 100,
                    );
                    const isExtreme =
                      cat.key === "lebat" || cat.key === "sangat_lebat";
                    const barColor =
                      cat.key === "sangat_lebat"
                        ? "bg-accent"
                        : cat.key === "lebat"
                          ? "bg-accent/80"
                          : cat.key === "kering"
                            ? "bg-primary/35"
                            : "bg-primary";

                    return (
                      <div
                        key={cat.key}
                        className="grid grid-cols-[125px_1fr_92px] sm:grid-cols-[175px_1fr_115px] items-center gap-3 sm:gap-4"
                      >
                        <div className="flex flex-col">
                          <span
                            className={cn(
                              "font-body text-[14px] text-on-surface",
                              isExtreme ? "font-semibold" : "font-medium",
                            )}
                          >
                            {cat.label}
                          </span>
                          <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
                            {cat.rangeLabel}
                          </span>
                        </div>

                        <div className="w-full h-3 bg-surface-tinted overflow-hidden">
                          <div
                            className={cn(
                              "h-full transition-all duration-300 ease-out",
                              barColor,
                            )}
                            style={{ width: `${widthPct.toFixed(1)}%` }}
                          />
                        </div>

                        <div className="text-right flex flex-col">
                          <span
                            className={cn(
                              "font-body text-[13.5px] font-semibold tabular-nums",
                              isExtreme ? "text-accent" : "text-on-surface",
                            )}
                          >
                            {formatNumberId(cat.hours)} jam
                          </span>
                          <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
                            {formatPercentId(cat.sharePct, 2)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Persistence across 12 cities */}
              <section className="flex flex-col gap-2 pt-2 border-t border-outline">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
                    Persistensi hujan satu jam per wilayah
                  </h2>
                  <span className="font-caption text-[12px] text-on-surface-muted">
                    Pasangan jam berurutan (WIB)
                  </span>
                </div>
                <p className="font-body text-[13.5px] text-on-surface-muted">
                  Probabilitas hujan berlanjut pada jam berikutnya apabila jam
                  sebelumnya juga tercatat hujan di wilayah yang sama.
                </p>
                <PersistenceBarChart
                  data={data.cityPersistence}
                  highlightedCity={applied.city !== "all" ? applied.city : null}
                />
              </section>
            </div>

            {/* Right: Top 12 Extreme Rainfall Events Table */}
            <section className="flex flex-col gap-3 border-t xl:border-t-0 xl:border-l border-outline pt-5 xl:pt-0 xl:pl-7">
              <div className="flex items-baseline justify-between gap-2 border-b border-outline pb-2">
                <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
                  Kejadian hujan ekstrem tertinggi
                </h2>
                <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
                  Top {data.extremes.length} per jam
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-outline text-[12px] font-medium text-on-surface-muted">
                      <th className="py-2 pr-2 w-7">#</th>
                      <th className="py-2 pr-3">Wilayah & Waktu (WIB)</th>
                      <th className="py-2 pr-3 hidden sm:table-cell">
                        Kondisi WMO
                      </th>
                      <th className="py-2 text-right">Curah hujan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline text-[13.5px]">
                    {data.extremes.map((ev, idx) => (
                      <tr
                        key={`${ev.city}-${ev.time}`}
                        className="hover:bg-surface-tinted/50 transition-colors duration-[120ms]"
                      >
                        <td className="py-2.5 pr-2 font-caption text-[12px] text-on-surface-muted tabular-nums align-top">
                          {String(idx + 1).padStart(2, "0")}
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <div className="font-medium text-on-surface">
                            {ev.city}
                          </div>
                          <div className="font-caption text-[12px] text-on-surface-muted tabular-nums">
                            {formatTimestampWib(ev.time)}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-caption text-[12.5px] text-on-surface-muted hidden sm:table-cell align-top">
                          {ev.weatherLabel.split(" (")[0] || "—"}
                        </td>
                        <td className="py-2.5 text-right align-top whitespace-nowrap">
                          <span
                            className={cn(
                              "font-semibold tabular-nums",
                              idx === 0 ? "text-accent" : "text-on-surface",
                            )}
                          >
                            {formatMmId(ev.precipitationMm, 1)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
