"use client";

import { useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Calendar, Check, ChevronDown, MapPin, Minus, Plus } from "lucide-react";
import { KOTA_JABAR } from "@/lib/constants";
import type { CityDetailMetrics, MapResponse } from "@/lib/types/map";
import { cn, formatMmId, formatNumberId, formatPercentId } from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import {
  JabarRainMap,
  type JabarRainMapHandle,
} from "@/components/maps/jabar-rain-map";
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
} from "@/components/ui/data-states";

type RankMetric = "rainFrequencyPct" | "totalPrecipMm" | "heavyRainHours";

const DATE_PRESETS = [
  { id: "2024-2025", label: "1 Jan 2024 – 31 Des 2025", startDate: "2024-01-01", endDate: "2025-12-31" },
  { id: "2024", label: "1 Jan 2024 – 31 Des 2024", startDate: "2024-01-01", endDate: "2024-12-31" },
  { id: "2025", label: "1 Jan 2025 – 31 Des 2025", startDate: "2025-01-01", endDate: "2025-12-31" },
] as const;

const METRIC_LABELS: Record<RankMetric, { label: string; short: string }> = {
  rainFrequencyPct: { label: "Frekuensi hujan", short: "Frekuensi" },
  totalPrecipMm: { label: "Total curah hujan", short: "Curah hujan" },
  heavyRainHours: { label: "Jam hujan lebat (>10 mm)", short: "Hujan lebat" },
};

async function fetchMapData(params: {
  startDate: string;
  endDate: string;
}): Promise<MapResponse> {
  const qs = new URLSearchParams({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const res = await fetch(`/api/map?${qs.toString()}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memuat data peta cuaca.");
  }
  return (await res.json()) as MapResponse;
}

export function PetaCuacaClient({ initialData }: { initialData: MapResponse }) {
  const mapHandleRef = useRef<JabarRainMapHandle | null>(null);

  const [appliedPeriod, setAppliedPeriod] = useState({
    startDate: initialData.meta.startDate,
    endDate: initialData.meta.endDate,
  });
  const [draftStart, setDraftStart] = useState(initialData.meta.startDate);
  const [draftEnd, setDraftEnd] = useState(initialData.meta.endDate);

  const [selectedCity, setSelectedCity] = useState<string>(
    initialData.range.topCity ?? "Tasikmalaya",
  );
  const [draftCity, setDraftCity] = useState<string>("all");
  const [rankMetric, setRankMetric] = useState<RankMetric>("rainFrequencyPct");

  const isDefault =
    appliedPeriod.startDate === initialData.meta.startDate &&
    appliedPeriod.endDate === initialData.meta.endDate;

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["map", appliedPeriod.startDate, appliedPeriod.endDate],
    queryFn: () => fetchMapData(appliedPeriod),
    initialData: isDefault ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const sortedCities = useMemo<CityDetailMetrics[]>(() => {
    if (!data) return [];
    return [...data.cities].sort((a, b) => b[rankMetric] - a[rankMetric]);
  }, [data, rankMetric]);

  const activeCity = useMemo<CityDetailMetrics | null>(() => {
    if (!data || data.cities.length === 0) return null;
    return (
      data.cities.find((c) => c.city === selectedCity) ?? data.cities[0] ?? null
    );
  }, [data, selectedCity]);

  const metricScaleMax = useMemo(() => {
    if (sortedCities.length === 0) return 60;
    const maxVal = Math.max(...sortedCities.map((c) => c[rankMetric]));
    if (rankMetric === "rainFrequencyPct") {
      return maxVal > 80 ? 100 : maxVal > 60 ? 80 : 60;
    }
    return maxVal > 0 ? maxVal * 1.08 : 1;
  }, [sortedCities, rankMetric]);

  const handleSelectCity = (cityName: string, shouldFly = false) => {
    setSelectedCity(cityName);
    setDraftCity(cityName);
    if (shouldFly && data) {
      const target = data.cities.find((c) => c.city === cityName);
      if (target) {
        mapHandleRef.current?.flyTo(target.longitude, target.latitude);
      }
    }
  };

  const handleApply = () => {
    setAppliedPeriod({ startDate: draftStart, endDate: draftEnd });
    if (draftCity !== "all") {
      handleSelectCity(draftCity, true);
    } else if (data?.range.topCity) {
      setSelectedCity(data.range.topCity);
      mapHandleRef.current?.resetView();
    }
  };

  const handleReset = () => {
    setDraftStart("2024-01-01");
    setDraftEnd("2025-12-31");
    setDraftCity("all");
    setAppliedPeriod({ startDate: "2024-01-01", endDate: "2025-12-31" });
    setSelectedCity(initialData.range.topCity ?? "Tasikmalaya");
    mapHandleRef.current?.resetView();
  };

  const currentRangeLabel =
    DATE_PRESETS.find(
      (p) => p.startDate === draftStart && p.endDate === draftEnd,
    )?.label ?? `${draftStart} – ${draftEnd}`;

  const subtitle = data
    ? `Open-Meteo · ${formatNumberId(data.meta.totalObservations)} observasi · ${data.meta.citiesCount} wilayah · ${data.meta.periodLabel} · WIB · ${
        data.meta.source === "supabase" ? "Supabase Live" : "Snapshot Silver"
      }`
    : "Open-Meteo · 210.528 observasi · 12 wilayah · WIB";

  const formatMetricValue = (c: CityDetailMetrics) => {
    if (rankMetric === "rainFrequencyPct") {
      return formatPercentId(c.rainFrequencyPct, 2);
    }
    if (rankMetric === "totalPrecipMm") {
      return formatMmId(c.totalPrecipMm, 0);
    }
    return `${formatNumberId(c.heavyRainHours)} jam`;
  };

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div className="pb-2 border-b border-outline">
        <EditorialPageHeader
          title="Peta sebaran hujan"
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
      </div>

      {isError ? (
        <ErrorDataState
          description={
            error instanceof Error
              ? error.message
              : "Gagal memuat data spasial."
          }
          onRetry={() => refetch()}
        />
      ) : null}

      {!isError && isPending && !data ? (
        <ChartSkeleton heightClass="h-[440px]" />
      ) : null}

      {!isError && data && data.cities.length === 0 ? (
        <EmptyFilterState
          description={data.meta.note}
          onReset={handleReset}
        />
      ) : null}

      {!isError && data && data.cities.length > 0 ? (
        <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-6 items-start pt-1">
          {/* Left 2/3: Interactive Map + Legend + Detail Strip */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
                  Frekuensi jam hujan per titik model
                </h2>
                {activeCity ? (
                  <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                    {activeCity.city} terpilih ·{" "}
                    {formatPercentId(activeCity.rainFrequencyPct, 2)}
                  </span>
                ) : null}
              </div>

              {/* Zoom Controls (exact Stitch screen 04 pattern) */}
              <div
                className="flex items-center gap-1.5"
                aria-label="Kontrol perbesaran peta"
              >
                <button
                  type="button"
                  onClick={() => mapHandleRef.current?.zoomIn()}
                  aria-label="Perbesar peta"
                  className="min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 lg:w-7 lg:h-7 inline-flex items-center justify-center rounded-sm border border-outline bg-surface text-on-surface hover:border-primary transition-colors duration-[120ms] cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => mapHandleRef.current?.zoomOut()}
                  aria-label="Perkecil peta"
                  className="min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 lg:w-7 lg:h-7 inline-flex items-center justify-center rounded-sm border border-outline bg-surface text-on-surface hover:border-primary transition-colors duration-[120ms] cursor-pointer"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => mapHandleRef.current?.resetView()}
                  className="min-h-[44px] lg:min-h-0 lg:h-7 px-3 lg:px-2.5 inline-flex items-center justify-center rounded-sm border border-outline bg-surface text-on-surface-muted hover:text-on-surface hover:border-primary text-[12px] font-medium transition-colors duration-[120ms] cursor-pointer"
                >
                  Atur ulang
                </button>
              </div>
            </div>

            <JabarRainMap
              ref={mapHandleRef}
              cities={data.cities}
              highlightedCity={activeCity?.city ?? null}
              onSelectCity={(city) => handleSelectCity(city, false)}
              heightClass="h-[320px] sm:h-[400px] xl:h-[450px]"
              hideInternalReset
            />

            {/* Legend & Range */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                <span className="inline-flex items-center gap-2 font-caption text-[12.5px] text-on-surface-muted">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary inline-block" />
                  <span>Titik model Open-Meteo (12 wilayah)</span>
                </span>
                {activeCity ? (
                  <span className="inline-flex items-center gap-2 font-caption text-[12.5px] text-on-surface font-medium tabular-nums">
                    <span className="w-3 h-3 rounded-full border border-accent inline-flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                    </span>
                    <span>
                      Terpilih · {activeCity.city} (
                      {formatPercentId(activeCity.rainFrequencyPct, 2)})
                    </span>
                  </span>
                ) : null}
              </div>
              <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
                Rentang frekuensi:{" "}
                {formatPercentId(data.range.minRainFreqPct, 2)} –{" "}
                {formatPercentId(data.range.maxRainFreqPct, 2)}
              </span>
            </div>

            {/* Selected City Editorial Summary Strip */}
            {activeCity ? (
              <div className="mt-1 border-y border-outline py-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                <div className="flex flex-col gap-0.5">
                  <span className="font-caption text-[12px] text-on-surface-muted">
                    Wilayah terpilih
                  </span>
                  <span className="font-headline text-[18px] font-medium text-on-surface leading-snug">
                    {activeCity.city}
                  </span>
                  <span className="font-caption text-[11.5px] text-on-surface-muted">
                    {activeCity.statusAdministratif} · {activeCity.region}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-caption text-[12px] text-on-surface-muted">
                    Elevasi & posisi
                  </span>
                  <span className="font-body text-[15px] font-semibold text-on-surface tabular-nums">
                    {formatNumberId(activeCity.elevationM, 0)} m dpl
                  </span>
                  <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
                    {activeCity.latitude.toFixed(2)},{" "}
                    {activeCity.longitude.toFixed(2)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-caption text-[12px] text-on-surface-muted">
                    Total curah hujan
                  </span>
                  <span className="font-body text-[15px] font-semibold text-on-surface tabular-nums">
                    {formatMmId(activeCity.totalPrecipMm, 0)}
                  </span>
                  <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
                    {formatNumberId(activeCity.rainHours)} jam hujan
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-caption text-[12px] text-on-surface-muted">
                    Hujan lebat & maks
                  </span>
                  <span className="font-body text-[15px] font-semibold text-on-surface tabular-nums">
                    {formatNumberId(activeCity.heavyRainHours)} jam
                  </span>
                  <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
                    Maks {formatMmId(activeCity.maxHourlyMm, 1)}/jam
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-caption text-[12px] text-on-surface-muted">
                    Suhu & kelembapan
                  </span>
                  <span className="font-body text-[15px] font-semibold text-on-surface tabular-nums">
                    {formatNumberId(activeCity.avgTempC, 1)} °C
                  </span>
                  <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
                    RH {formatNumberId(activeCity.avgHumidityPct, 1)}%
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-caption text-[12px] text-on-surface-muted">
                    VPD rata-rata
                  </span>
                  <span className="font-body text-[15px] font-semibold text-on-surface tabular-nums">
                    {formatNumberId(activeCity.avgVpdKpa, 2)} kPa
                  </span>
                  <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums">
                    {formatNumberId(activeCity.totalObservations)} jam
                  </span>
                </div>
              </div>
            ) : null}
          </section>

          {/* Right 1/3: Linked 12-City Ranked List */}
          <aside className="flex flex-col gap-2.5 border-t xl:border-t-0 xl:border-l border-outline pt-4 xl:pt-0 xl:pl-6">
            <div className="flex flex-col gap-2 pb-2 border-b border-outline">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-headline text-[20.5px] leading-tight font-medium text-on-surface">
                  Peringkat 12 wilayah
                </h2>
                <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
                  {rankMetric === "rainFrequencyPct"
                    ? `Skala 0–${metricScaleMax}%`
                    : METRIC_LABELS[rankMetric].label}
                </span>
              </div>

              {/* Compact metric selector */}
              <div
                role="tablist"
                aria-label="Pilih metrik peringkat"
                className="flex items-center gap-1.5"
              >
                {(Object.keys(METRIC_LABELS) as RankMetric[]).map((mKey) => {
                  const active = rankMetric === mKey;
                  return (
                    <button
                      key={mKey}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setRankMetric(mKey)}
                      className={cn(
                        "px-2.5 py-1 rounded-sm text-[12px] font-medium transition-colors duration-[120ms] cursor-pointer",
                        active
                          ? "bg-primary text-on-primary"
                          : "border border-outline bg-surface text-on-surface-muted hover:text-on-surface",
                      )}
                    >
                      {METRIC_LABELS[mKey].short}
                    </button>
                  );
                })}
              </div>
            </div>

            <ol className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-x-6 gap-y-2.5 pt-0.5">
              {sortedCities.map((row, index) => {
                const isSelected = activeCity?.city === row.city;
                const widthPct = Math.min(
                  100,
                  (row[rankMetric] / metricScaleMax) * 100,
                );
                return (
                  <li key={row.city}>
                    <button
                      type="button"
                      onClick={() => handleSelectCity(row.city, true)}
                      aria-pressed={isSelected}
                      className={cn(
                        "w-full text-left flex flex-col gap-1 px-2 py-1 -mx-2 rounded-sm transition-colors duration-[120ms] cursor-pointer",
                        isSelected
                          ? "bg-surface-tinted/80"
                          : "hover:bg-surface-tinted/40",
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="inline-flex items-baseline gap-2">
                          <span className="font-caption text-[11.5px] text-on-surface-muted tabular-nums w-4">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span
                            className={cn(
                              "font-body text-[14px] text-on-surface",
                              isSelected && "font-semibold",
                            )}
                          >
                            {row.city}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "font-body text-[13.5px] tabular-nums",
                            isSelected
                              ? "font-semibold text-accent"
                              : "text-on-surface",
                          )}
                        >
                          {formatMetricValue(row)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-surface-tinted overflow-hidden">
                        <div
                          className={cn(
                            "h-full transition-all duration-300 ease-out",
                            isSelected ? "bg-accent" : "bg-primary/80",
                          )}
                          style={{ width: `${widthPct.toFixed(1)}%` }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
