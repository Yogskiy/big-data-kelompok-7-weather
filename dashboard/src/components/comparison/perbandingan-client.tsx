"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown, Calendar, Check, ChevronDown } from "lucide-react";
import { KOTA_JABAR } from "@/lib/constants";
import type {
  CityComparisonMetrics,
  ComparisonResponse,
} from "@/lib/types/comparison";
import { cn, formatMmId, formatNumberId, formatPercentId } from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import { CityHourlyCompareChart } from "@/components/charts/city-hourly-compare-chart";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChartSkeleton,
  EmptyFilterState,
  ErrorDataState,
} from "@/components/ui/data-states";

const DATE_PRESETS = [
  { id: "2024-2025", label: "1 Jan 2024 – 31 Des 2025", startDate: "2024-01-01", endDate: "2025-12-31" },
  { id: "2024", label: "1 Jan 2024 – 31 Des 2024", startDate: "2024-01-01", endDate: "2024-12-31" },
  { id: "2025", label: "1 Jan 2025 – 31 Des 2025", startDate: "2025-01-01", endDate: "2025-12-31" },
] as const;

const SLOT_COLORS = [
  { dot: "bg-primary", bar: "bg-primary", text: "text-on-surface" },
  {
    dot: "bg-on-surface-muted",
    bar: "bg-on-surface-muted",
    text: "text-on-surface",
  },
  { dot: "bg-accent", bar: "bg-accent", text: "text-accent" },
] as const;

const comparisonFeatures = tableFeatures({
  rowSortingFeature,
  sortFns,
  sortedRowModel: createSortedRowModel(),
});
const columnHelper = createColumnHelper<
  typeof comparisonFeatures,
  CityComparisonMetrics
>();
const EMPTY_CITIES: CityComparisonMetrics[] = [];

async function fetchComparison(params: {
  startDate: string;
  endDate: string;
}): Promise<ComparisonResponse> {
  const qs = new URLSearchParams({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const res = await fetch(`/api/comparison?${qs.toString()}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memuat perbandingan wilayah.");
  }
  return (await res.json()) as ComparisonResponse;
}

export function PerbandinganClient({
  initialData,
}: {
  initialData: ComparisonResponse;
}) {
  const [appliedPeriod, setAppliedPeriod] = useState({
    startDate: initialData.meta.startDate,
    endDate: initialData.meta.endDate,
  });
  const [draftStart, setDraftStart] = useState(initialData.meta.startDate);
  const [draftEnd, setDraftEnd] = useState(initialData.meta.endDate);

  // Default 3 contrasted cities matching Stitch Screen 07
  const [appliedCities, setAppliedCities] = useState<[string, string, string]>([
    "Bandung",
    "Bogor",
    "Cirebon",
  ]);
  const [draftCities, setDraftCities] = useState<[string, string, string]>([
    "Bandung",
    "Bogor",
    "Cirebon",
  ]);

  const [sorting, setSorting] = useState<SortingState>([
    { id: "rainFrequencyPct", desc: true },
  ]);

  const isDefault =
    appliedPeriod.startDate === initialData.meta.startDate &&
    appliedPeriod.endDate === initialData.meta.endDate;

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["comparison", appliedPeriod.startDate, appliedPeriod.endDate],
    queryFn: () => fetchComparison(appliedPeriod),
    initialData: isDefault ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const selectedMetrics = useMemo<CityComparisonMetrics[]>(() => {
    if (!data) return [];
    const byName = new Map(data.cities.map((c) => [c.city, c]));
    return appliedCities
      .map((name) => byName.get(name))
      .filter((c): c is CityComparisonMetrics => Boolean(c));
  }, [data, appliedCities]);

  const highlights = useMemo(() => {
    if (selectedMetrics.length === 0) return null;
    const maxVolume = [...selectedMetrics].sort(
      (a, b) => b.totalPrecipMm - a.totalPrecipMm,
    )[0];
    const maxPeak = [...selectedMetrics].sort(
      (a, b) => b.maxHourlyMm - a.maxHourlyMm,
    )[0];
    const coolest = [...selectedMetrics].sort(
      (a, b) => a.avgTempC - b.avgTempC,
    )[0];
    return { maxVolume, maxPeak, coolest };
  }, [selectedMetrics]);

  const citySlotMap = useMemo(() => {
    const map = new Map<string, number>();
    appliedCities.forEach((c, idx) => {
      if (!map.has(c)) map.set(c, idx);
    });
    return map;
  }, [appliedCities]);

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("city", {
          header: "Wilayah",
          cell: ({ row }) => {
            const slotIdx = citySlotMap.get(row.original.city);
            return (
              <div className="flex items-center gap-2">
                {slotIdx !== undefined ? (
                  <span
                    aria-label="Wilayah dibandingkan"
                    className={cn(
                      "w-2 h-2 rounded-full shrink-0",
                      SLOT_COLORS[slotIdx]?.dot,
                    )}
                  />
                ) : (
                  <span className="w-2 h-2 shrink-0" />
                )}
                <div>
                  <div
                    className={cn(
                      "text-[13.5px] text-on-surface",
                      slotIdx !== undefined ? "font-semibold" : "font-medium",
                    )}
                  >
                    {row.original.city}
                  </div>
                  <div className="font-caption text-[11.5px] text-on-surface-muted">
                    {row.original.region}
                  </div>
                </div>
              </div>
            );
          },
        }),
        columnHelper.accessor("rainFrequencyPct", {
          header: "Frekuensi",
          cell: ({ getValue }) => (
            <span className="tabular-nums font-medium">
              {formatPercentId(getValue(), 2)}
            </span>
          ),
        }),
        columnHelper.accessor("totalPrecipMm", {
          header: "Total hujan",
          cell: ({ getValue }) => (
            <span className="tabular-nums">{formatMmId(getValue(), 1)}</span>
          ),
        }),
        columnHelper.accessor("heavyRainHours", {
          header: ">10 mm",
          cell: ({ getValue }) => (
            <span className="tabular-nums">
              {formatNumberId(getValue())} jam
            </span>
          ),
        }),
        columnHelper.accessor("maxHourlyMm", {
          header: "Maks/jam",
          cell: ({ getValue }) => (
            <span className="tabular-nums">{formatMmId(getValue(), 1)}</span>
          ),
        }),
        columnHelper.accessor("persistencePct", {
          header: "Persistensi",
          cell: ({ getValue }) => (
            <span className="tabular-nums">
              {formatPercentId(getValue(), 2)}
            </span>
          ),
        }),
        columnHelper.accessor("avgTempC", {
          header: "Suhu",
          cell: ({ getValue }) => (
            <span className="tabular-nums">
              {formatNumberId(getValue(), 2)} °C
            </span>
          ),
        }),
        columnHelper.accessor("avgHumidityPct", {
          header: "RH",
          cell: ({ getValue }) => (
            <span className="tabular-nums">
              {formatNumberId(getValue(), 1)}%
            </span>
          ),
        }),
        columnHelper.accessor("avgVpdKpa", {
          header: "VPD",
          cell: ({ getValue }) => (
            <span className="tabular-nums">
              {formatNumberId(getValue(), 2)} kPa
            </span>
          ),
        }),
      ]),
    [citySlotMap],
  );

  const tableData = data?.cities ?? EMPTY_CITIES;
  const table = useTable({
    features: comparisonFeatures,
    data: tableData,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
  });

  const handleApply = () => {
    setAppliedCities([...draftCities]);
    setAppliedPeriod({ startDate: draftStart, endDate: draftEnd });
  };

  const handleReset = () => {
    setDraftCities(["Bandung", "Bogor", "Cirebon"]);
    setDraftStart("2024-01-01");
    setDraftEnd("2025-12-31");
    setAppliedCities(["Bandung", "Bogor", "Cirebon"]);
    setAppliedPeriod({ startDate: "2024-01-01", endDate: "2025-12-31" });
  };

  const updateDraftCity = (slotIdx: 0 | 1 | 2, cityName: string) => {
    setDraftCities((prev) => {
      const next: [string, string, string] = [...prev];
      next[slotIdx] = cityName;
      return next;
    });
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

  const maxFreqSelected = Math.max(
    60,
    ...selectedMetrics.map((c) => c.rainFrequencyPct),
  );
  const maxPrecipSelected = Math.max(
    1,
    ...selectedMetrics.map((c) => c.totalPrecipMm),
  );
  const maxHeavySelected = Math.max(
    1,
    ...selectedMetrics.map((c) => c.heavyRainHours),
  );

  return (
    <div className="flex flex-col gap-4 pb-8">
      <EditorialPageHeader
        title="Perbandingan wilayah"
        subtitle={subtitle}
        controls={
          <>
            {([0, 1, 2] as const).map((slotIdx) => (
              <DropdownMenu key={slotIdx}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="filter"
                    type="button"
                    aria-label={`Pilih wilayah pembanding ${slotIdx + 1}`}
                  >
                    <span
                      className={cn(
                        "w-2 h-2 rounded-full inline-block",
                        SLOT_COLORS[slotIdx].dot,
                      )}
                    />
                    <span>{draftCities[slotIdx]}</span>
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
                  {KOTA_JABAR.map((k) => (
                    <DropdownMenuItem
                      key={k.city}
                      onSelect={() => updateDraftCity(slotIdx, k.city)}
                      className={cn(
                        "justify-between",
                        draftCities[slotIdx] === k.city &&
                          "font-semibold bg-surface-tinted",
                      )}
                    >
                      <span>{k.city}</span>
                      {draftCities[slotIdx] === k.city ? (
                        <Check className="h-4 w-4 text-accent" />
                      ) : null}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ))}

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
              : "Gagal memuat perbandingan wilayah."
          }
          onRetry={() => refetch()}
        />
      ) : null}

      {!isError && isPending && !data ? (
        <ChartSkeleton heightClass="h-[320px]" />
      ) : null}

      {!isError && data && data.cities.length === 0 ? (
        <EmptyFilterState
          description={data.meta.note}
          onReset={handleReset}
        />
      ) : null}

      {!isError && data && data.cities.length > 0 && highlights ? (
        <div
          className={cn(
            "flex flex-col gap-5 transition-opacity duration-[120ms]",
            isFetching && "opacity-75",
          )}
        >
          {/* Contrast Highlight Band (Stitch Screen 07) */}
          <section
            aria-label="Sorotan perbandingan"
            className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-8 py-3 border-y border-outline"
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Akumulasi hujan tertinggi
              </span>
              <span className="font-metric text-[26px] xl:text-[34px] leading-[1.1] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
                {highlights.maxVolume.city} ·{" "}
                {formatMmId(highlights.maxVolume.totalPrecipMm, 1)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                {formatNumberId(highlights.maxVolume.heavyRainHours)} jam &gt;
                10 mm · volume total terbesar
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Puncak per jam tertinggi
              </span>
              <span className="font-metric text-[26px] xl:text-[34px] leading-[1.1] tracking-[-0.02em] font-medium text-accent tabular-nums">
                {highlights.maxPeak.city} ·{" "}
                {formatMmId(highlights.maxPeak.maxHourlyMm, 1)}
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                Frekuensi hujan{" "}
                {formatPercentId(highlights.maxPeak.rainFrequencyPct, 2)} ·
                intensitas sesaat tertinggi
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[13px] font-medium text-on-surface-muted">
                Suhu rata-rata terendah
              </span>
              <span className="font-metric text-[26px] xl:text-[34px] leading-[1.1] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
                {highlights.coolest.city} ·{" "}
                {formatNumberId(highlights.coolest.avgTempC, 2)} °C
              </span>
              <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
                Elevasi {formatNumberId(highlights.coolest.elevationM, 0)} m dpl
                · {formatNumberId(highlights.coolest.totalObservations)}{" "}
                observasi
              </span>
            </div>
          </section>

          {/* Horizontal Grouped Comparison Bars */}
          <section className="flex flex-col gap-3 pb-4 border-b border-outline">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
                Perbandingan metrik utama
              </h2>
              <div className="flex flex-wrap items-center gap-4">
                {selectedMetrics.map((c, idx) => (
                  <span
                    key={`${c.city}-${idx}`}
                    className="inline-flex items-center gap-1.5 font-caption text-[12.5px] font-medium text-on-surface"
                  >
                    <span
                      className={cn(
                        "w-2.5 h-2.5 rounded-full inline-block",
                        SLOT_COLORS[idx]?.dot,
                      )}
                    />
                    {c.city}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Frekuensi Hujan */}
              <div className="flex flex-col gap-2.5">
                <span className="font-label text-[13px] font-medium text-on-surface-muted">
                  Frekuensi jam hujan (%)
                </span>
                {selectedMetrics.map((c, idx) => (
                  <div key={`${c.city}-f-${idx}`} className="flex flex-col gap-1">
                    <div className="flex justify-between text-[13.5px]">
                      <span className="text-on-surface">{c.city}</span>
                      <span className="font-semibold tabular-nums text-on-surface">
                        {formatPercentId(c.rainFrequencyPct, 2)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-surface-tinted">
                      <div
                        className={cn("h-full", SLOT_COLORS[idx]?.bar)}
                        style={{
                          width: `${Math.min(100, (c.rainFrequencyPct / maxFreqSelected) * 100).toFixed(1)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Total Curah Hujan */}
              <div className="flex flex-col gap-2.5">
                <span className="font-label text-[13px] font-medium text-on-surface-muted">
                  Akumulasi curah hujan (mm)
                </span>
                {selectedMetrics.map((c, idx) => (
                  <div key={`${c.city}-p-${idx}`} className="flex flex-col gap-1">
                    <div className="flex justify-between text-[13.5px]">
                      <span className="text-on-surface">{c.city}</span>
                      <span className="font-semibold tabular-nums text-on-surface">
                        {formatMmId(c.totalPrecipMm, 1)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-surface-tinted">
                      <div
                        className={cn("h-full", SLOT_COLORS[idx]?.bar)}
                        style={{
                          width: `${Math.min(100, (c.totalPrecipMm / maxPrecipSelected) * 100).toFixed(1)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Jam Hujan Lebat */}
              <div className="flex flex-col gap-2.5">
                <span className="font-label text-[13px] font-medium text-on-surface-muted">
                  Jam hujan lebat (&gt; 10 mm/jam)
                </span>
                {selectedMetrics.map((c, idx) => (
                  <div key={`${c.city}-h-${idx}`} className="flex flex-col gap-1">
                    <div className="flex justify-between text-[13.5px]">
                      <span className="text-on-surface">{c.city}</span>
                      <span className="font-semibold tabular-nums text-on-surface">
                        {formatNumberId(c.heavyRainHours)} jam
                      </span>
                    </div>
                    <div className="h-2 w-full bg-surface-tinted">
                      <div
                        className={cn("h-full", SLOT_COLORS[idx]?.bar)}
                        style={{
                          width: `${Math.min(100, (c.heavyRainHours / maxHeavySelected) * 100).toFixed(1)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 3-City Diurnal Cycle Overlay */}
          <section className="flex flex-col gap-2 pb-4 border-b border-outline">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
                Perbandingan siklus hujan per jam (WIB)
              </h2>
              <span className="font-caption text-[12px] text-on-surface-muted">
                {selectedMetrics.map((c) => c.city).join(" · ")}
              </span>
            </div>
            <CityHourlyCompareChart selectedCities={selectedMetrics} />
          </section>

          {/* Full 12-City Sortable Statistics Matrix (TanStack Table) */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-headline text-[19px] md:text-[20.5px] leading-tight font-medium text-on-surface">
                Matriks statistik 12 wilayah
              </h2>
              <span className="font-caption text-[12px] text-on-surface-muted">
                Klik judul kolom untuk mengurutkan
              </span>
            </div>

            <div className="overflow-x-auto border-y border-outline">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr
                      key={hg.id}
                      className="border-b border-outline bg-surface-tinted/40 text-[12px] font-medium text-on-surface-muted"
                    >
                      {hg.headers.map((header, idx) => (
                        <th
                          key={header.id}
                          className={cn(
                            "py-2.5 px-3 select-none",
                            idx > 0 && "text-right",
                          )}
                        >
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={cn(
                              "inline-flex items-center gap-1 hover:text-on-surface cursor-pointer",
                              idx > 0 && "justify-end",
                            )}
                          >
                            <span>
                              <table.FlexRender header={header} />
                            </span>
                            <ArrowUpDown
                              className="h-3 w-3 opacity-60"
                              aria-hidden="true"
                            />
                          </button>
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-outline text-[13.5px]">
                  {table.getRowModel().rows.map((row) => {
                    const isCompared = citySlotMap.has(row.original.city);
                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          "transition-colors duration-[120ms]",
                          isCompared
                            ? "bg-surface-tinted/60"
                            : "hover:bg-surface-tinted/30",
                        )}
                      >
                        {row.getAllCells().map((cell, idx) => (
                          <td
                            key={cell.id}
                            className={cn(
                              "py-2.5 px-3",
                              idx > 0 && "text-right",
                            )}
                          >
                            <table.FlexRender cell={cell} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
