"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Filter,
  MapPin,
  Search,
} from "lucide-react";
import { KOTA_JABAR } from "@/lib/constants";
import type {
  ExplorerRainCategory,
  ExplorerResponse,
  ExplorerSortField,
} from "@/lib/types/explorer";
import { cn, formatMmId, formatNumberId } from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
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

const DATE_PRESETS = [
  { id: "2024-2025", label: "1 Jan 2024 – 31 Des 2025", startDate: "2024-01-01", endDate: "2025-12-31" },
  { id: "2024", label: "1 Jan 2024 – 31 Des 2024", startDate: "2024-01-01", endDate: "2024-12-31" },
  { id: "2025", label: "1 Jan 2025 – 31 Des 2025", startDate: "2025-01-01", endDate: "2025-12-31" },
] as const;

const RAIN_CATEGORY_OPTIONS: readonly {
  id: ExplorerRainCategory;
  label: string;
}[] = [
  { id: "all", label: "Semua intensitas" },
  { id: "kering", label: "Kering (0 mm)" },
  { id: "ringan", label: "Ringan (0,1–5 mm)" },
  { id: "sedang", label: "Sedang (5,1–10 mm)" },
  { id: "lebat", label: "Lebat (10,1–20 mm)" },
  { id: "sangat_lebat", label: "Sangat lebat (>20 mm)" },
] as const;

type OptionalColId = "prob" | "wind" | "pressure" | "vpd" | "wmo";

const OPTIONAL_COLUMNS: readonly { id: OptionalColId; label: string }[] = [
  { id: "prob", label: "Prob. hujan (%)" },
  { id: "wind", label: "Angin (km/j)" },
  { id: "pressure", label: "Tekanan (hPa)" },
  { id: "vpd", label: "VPD (kPa)" },
  { id: "wmo", label: "Kondisi WMO" },
] as const;

function buildExplorerQueryString(params: {
  city: string;
  startDate: string;
  endDate: string;
  rainCategory: ExplorerRainCategory;
  search: string;
  sortBy: ExplorerSortField;
  sortDir: "asc" | "desc";
  page: number;
  pageSize: number;
  format?: "json" | "csv";
}) {
  const qs = new URLSearchParams({
    city: params.city,
    startDate: params.startDate,
    endDate: params.endDate,
    rainCategory: params.rainCategory,
    search: params.search,
    sortBy: params.sortBy,
    sortDir: params.sortDir,
    page: String(params.page),
    pageSize: String(params.pageSize),
  });
  if (params.format) qs.set("format", params.format);
  return qs.toString();
}

async function fetchExplorer(params: {
  city: string;
  startDate: string;
  endDate: string;
  rainCategory: ExplorerRainCategory;
  search: string;
  sortBy: ExplorerSortField;
  sortDir: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<ExplorerResponse> {
  const res = await fetch(`/api/explorer?${buildExplorerQueryString(params)}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memuat baris observasi.");
  }
  return (await res.json()) as ExplorerResponse;
}

export function EksplorasiClient({
  initialData,
}: {
  initialData: ExplorerResponse;
}) {
  const [applied, setApplied] = useState({
    city: initialData.meta.city,
    startDate: initialData.meta.startDate,
    endDate: initialData.meta.endDate,
    rainCategory: initialData.meta.rainCategory,
    search: initialData.meta.search,
    sortBy: "time" as ExplorerSortField,
    sortDir: "desc" as "asc" | "desc",
    page: 1,
    pageSize: 25,
  });

  const [draftCity, setDraftCity] = useState(initialData.meta.city);
  const [draftStart, setDraftStart] = useState(initialData.meta.startDate);
  const [draftEnd, setDraftEnd] = useState(initialData.meta.endDate);
  const [draftRain, setDraftRain] = useState<ExplorerRainCategory>(
    initialData.meta.rainCategory,
  );
  const [draftSearch, setDraftSearch] = useState(initialData.meta.search);

  const [visibleCols, setVisibleCols] = useState<Record<OptionalColId, boolean>>(
    {
      prob: true,
      wind: true,
      pressure: false,
      vpd: false,
      wmo: true,
    },
  );

  const isDefault =
    applied.city === initialData.meta.city &&
    applied.startDate === initialData.meta.startDate &&
    applied.endDate === initialData.meta.endDate &&
    applied.rainCategory === initialData.meta.rainCategory &&
    applied.search === initialData.meta.search &&
    applied.sortBy === "time" &&
    applied.sortDir === "desc" &&
    applied.page === 1 &&
    applied.pageSize === 25;

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["explorer", applied],
    queryFn: () => fetchExplorer(applied),
    initialData: isDefault ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const handleApply = () => {
    setApplied((prev) => ({
      ...prev,
      city: draftCity,
      startDate: draftStart,
      endDate: draftEnd,
      rainCategory: draftRain,
      search: draftSearch,
      page: 1,
    }));
  };

  const handleReset = () => {
    setDraftCity("all");
    setDraftStart("2024-01-01");
    setDraftEnd("2025-12-31");
    setDraftRain("all");
    setDraftSearch("");
    setApplied({
      city: "all",
      startDate: "2024-01-01",
      endDate: "2025-12-31",
      rainCategory: "all",
      search: "",
      sortBy: "time",
      sortDir: "desc",
      page: 1,
      pageSize: 25,
    });
  };

  const toggleSort = (field: ExplorerSortField) => {
    setApplied((prev) => ({
      ...prev,
      sortBy: field,
      sortDir:
        prev.sortBy === field && prev.sortDir === "desc" ? "asc" : "desc",
      page: 1,
    }));
  };

  const toggleCol = (id: OptionalColId) => {
    setVisibleCols((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const csvDownloadUrl = useMemo(
    () => `/api/explorer?${buildExplorerQueryString({ ...applied, format: "csv" })}`,
    [applied],
  );

  const currentRangeLabel =
    DATE_PRESETS.find(
      (p) => p.startDate === draftStart && p.endDate === draftEnd,
    )?.label ?? `${draftStart} – ${draftEnd}`;

  const currentRainLabel =
    RAIN_CATEGORY_OPTIONS.find((o) => o.id === draftRain)?.label ??
    "Semua intensitas";

  const subtitle = data
    ? `Open-Meteo · ${formatNumberId(data.meta.totalRows)} baris cocok · WIB · ${
        data.meta.source === "supabase"
          ? "Supabase Live"
          : "Cuplikan Silver terkurasi"
      }`
    : "Open-Meteo · 210.528 observasi · 12 wilayah · WIB";

  return (
    <div className="flex flex-col gap-4 pb-8">
      <EditorialPageHeader
        title="Eksplorasi data"
        subtitle={subtitle}
        controls={
          <>
            {/* Pilih Kolom */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="filter" type="button">
                  <Columns3
                    className="h-4 w-4 text-on-surface-muted"
                    aria-hidden="true"
                  />
                  <span>Pilih kolom</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {OPTIONAL_COLUMNS.map((col) => (
                  <DropdownMenuItem
                    key={col.id}
                    onSelect={(e) => {
                      e.preventDefault();
                      toggleCol(col.id);
                    }}
                    className="justify-between"
                  >
                    <span>{col.label}</span>
                    {visibleCols[col.id] ? (
                      <Check className="h-4 w-4 text-accent" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Unduh CSV mengikuti filter aktif */}
            <Button variant="default" size="default" asChild>
              <a href={csvDownloadUrl} download>
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh CSV</span>
              </a>
            </Button>
          </>
        }
      />

      {/* Filter & Search Toolbar (Stitch Screen 09) */}
      <section
        aria-label="Filter tabel data"
        className="py-3 border-y border-outline flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
      >
        <div className="relative flex-1 max-w-md">
          <Search
            className="h-4 w-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleApply();
            }}
            placeholder="Cari wilayah, kondisi cuaca, atau tanggal..."
            aria-label="Cari observasi cuaca"
            className="w-full min-h-[44px] lg:min-h-0 pl-9 pr-3 py-1.5 rounded-sm border border-outline bg-surface text-[14px] text-on-surface placeholder:text-on-surface-muted/80 focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Wilayah */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="filter" type="button">
                <MapPin className="h-4 w-4 text-on-surface-muted" />
                <span>
                  {draftCity === "all" ? "Semua wilayah" : draftCity}
                </span>
                <ChevronDown className="h-4 w-4 text-on-surface-muted" />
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
                    draftCity === k.city && "font-semibold bg-surface-tinted",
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

          {/* Kategori Hujan */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="filter" type="button">
                <Filter className="h-4 w-4 text-on-surface-muted" />
                <span>{currentRainLabel}</span>
                <ChevronDown className="h-4 w-4 text-on-surface-muted" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {RAIN_CATEGORY_OPTIONS.map((opt) => (
                <DropdownMenuItem
                  key={opt.id}
                  onSelect={() => setDraftRain(opt.id)}
                  className={cn(
                    "justify-between",
                    draftRain === opt.id && "font-semibold bg-surface-tinted",
                  )}
                >
                  <span>{opt.label}</span>
                  {draftRain === opt.id ? (
                    <Check className="h-4 w-4 text-accent" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Rentang Tanggal */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="filter" type="button">
                <Calendar className="h-4 w-4 text-on-surface-muted" />
                <span className="tabular-nums">{currentRangeLabel}</span>
                <ChevronDown className="h-4 w-4 text-on-surface-muted" />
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
        </div>
      </section>

      {data?.meta.note ? (
        <p className="font-caption text-[12.5px] text-on-surface-muted bg-surface-tinted/50 border border-outline px-3.5 py-2">
          {data.meta.note}
        </p>
      ) : null}

      {isError ? (
        <ErrorDataState
          description={
            error instanceof Error ? error.message : "Gagal memuat tabel data."
          }
          onRetry={() => refetch()}
        />
      ) : null}

      {!isError && isPending && !data ? (
        <ChartSkeleton heightClass="h-[360px]" />
      ) : null}

      {!isError && data && data.rows.length === 0 ? (
        <EmptyFilterState
          title="Tidak ada observasi yang cocok"
          description="Coba ubah kata kunci pencarian, kategori intensitas hujan, atau wilayah yang dipilih."
          onReset={handleReset}
        />
      ) : null}

      {!isError && data && data.rows.length > 0 ? (
        <div
          className={cn(
            "flex flex-col gap-3 transition-opacity duration-[120ms]",
            isFetching && "opacity-75",
          )}
        >
          <div className="overflow-x-auto border-b border-outline">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-outline bg-surface-tinted/40 text-[12px] font-medium text-on-surface-muted">
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("time")}
                      className="inline-flex items-center gap-1 hover:text-on-surface cursor-pointer"
                    >
                      <span>Waktu (WIB)</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("city")}
                      className="inline-flex items-center gap-1 hover:text-on-surface cursor-pointer"
                    >
                      <span>Wilayah</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("precipitation")}
                      className="inline-flex items-center gap-1 hover:text-on-surface cursor-pointer"
                    >
                      <span>Curah hujan</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("temperature")}
                      className="inline-flex items-center gap-1 hover:text-on-surface cursor-pointer"
                    >
                      <span>Suhu</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("humidity")}
                      className="inline-flex items-center gap-1 hover:text-on-surface cursor-pointer"
                    >
                      <span>RH</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  {visibleCols.prob ? (
                    <th className="py-2.5 px-3 text-right">Prob. hujan</th>
                  ) : null}
                  {visibleCols.wind ? (
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("wind")}
                        className="inline-flex items-center gap-1 hover:text-on-surface cursor-pointer"
                      >
                        <span>Angin</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                  ) : null}
                  {visibleCols.pressure ? (
                    <th className="py-2.5 px-3 text-right">Tekanan</th>
                  ) : null}
                  {visibleCols.vpd ? (
                    <th className="py-2.5 px-3 text-right">VPD</th>
                  ) : null}
                  {visibleCols.wmo ? (
                    <th className="py-2.5 px-3">Kondisi WMO</th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline text-[13.5px]">
                {data.rows.map((row) => {
                  const isExtreme = row.precipitationMm > 10;
                  return (
                    <tr
                      key={`${row.city}-${row.time}`}
                      className="hover:bg-surface-tinted/40 transition-colors duration-[120ms]"
                    >
                      <td className="py-2 px-3 tabular-nums whitespace-nowrap text-on-surface">
                        {row.time.replace("T", " ")} WIB
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="font-medium text-on-surface">
                          {row.city}
                        </span>
                        <span className="ml-1.5 font-caption text-[11.5px] text-on-surface-muted">
                          {row.region}
                        </span>
                      </td>
                      <td
                        className={cn(
                          "py-2 px-3 text-right tabular-nums whitespace-nowrap",
                          isExtreme
                            ? "font-semibold text-accent"
                            : row.precipitationMm > 0
                              ? "font-medium text-on-surface"
                              : "text-on-surface-muted",
                        )}
                      >
                        {formatMmId(row.precipitationMm, 1)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                        {formatNumberId(row.temperatureC, 1)} °C
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                        {row.humidityPct}%
                      </td>
                      {visibleCols.prob ? (
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap text-on-surface-muted">
                          {row.precipProbPct}%
                        </td>
                      ) : null}
                      {visibleCols.wind ? (
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap text-on-surface-muted">
                          {formatNumberId(row.windSpeedKmh, 1)} km/j
                        </td>
                      ) : null}
                      {visibleCols.pressure ? (
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap text-on-surface-muted">
                          {formatNumberId(row.surfacePressureHpa, 1)} hPa
                        </td>
                      ) : null}
                      {visibleCols.vpd ? (
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap text-on-surface-muted">
                          {formatNumberId(row.vpdKpa, 2)} kPa
                        </td>
                      ) : null}
                      {visibleCols.wmo ? (
                        <td className="py-2 px-3 font-caption text-[12.5px] text-on-surface-muted whitespace-nowrap">
                          {row.weatherLabel.split(" (")[0] || `WMO ${row.weatherCode}`}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
              Menampilkan halaman {formatNumberId(data.meta.page)} dari{" "}
              {formatNumberId(data.meta.totalPages)} (
              {formatNumberId(data.meta.totalRows)} baris cocok)
            </span>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={applied.page <= 1 || isFetching}
                onClick={() =>
                  setApplied((prev) => ({
                    ...prev,
                    page: Math.max(1, prev.page - 1),
                  }))
                }
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Sebelumnya</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={applied.page >= data.meta.totalPages || isFetching}
                onClick={() =>
                  setApplied((prev) => ({
                    ...prev,
                    page: Math.min(data.meta.totalPages, prev.page + 1),
                  }))
                }
              >
                <span>Berikutnya</span>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
