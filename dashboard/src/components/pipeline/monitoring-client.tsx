"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { EChartsCoreOption } from "echarts/core";
import { CheckCircle2, Database, RefreshCw, AlertCircle } from "lucide-react";
import type { PipelineResponse } from "@/lib/types/pipeline";
import { cn, formatNumberId } from "@/lib/utils";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import { EChartsCanvas } from "@/components/charts/echarts-canvas";
import { Button } from "@/components/ui/button";
import { ErrorDataState } from "@/components/ui/data-states";

async function fetchPipeline(): Promise<PipelineResponse> {
  const res = await fetch("/api/pipeline?fresh=1", { cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memeriksa status pipeline.");
  }
  return (await res.json()) as PipelineResponse;
}

export function MonitoringClient({
  initialData,
}: {
  initialData: PipelineResponse;
}) {
  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["pipeline-status"],
    queryFn: fetchPipeline,
    initialData,
  });

  const growthOption = useMemo<EChartsCoreOption>(() => {
    const points = data.recentDailyRows;
    return {
      animation: true,
      animationDuration: 300,
      grid: { left: 46, right: 16, top: 20, bottom: 28 },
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
      },
      xAxis: {
        type: "category",
        data: points.map((p) => p.day),
        axisLine: { lineStyle: { color: "#DCD9CE" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 11.5,
        },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 320,
        interval: 80,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#DCD9CE", type: "dashed" } },
        axisLabel: {
          color: "#4F6562",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 11.5,
        },
      },
      series: [
        {
          name: "Baris harian (12 kota × 24 jam)",
          type: "bar",
          barWidth: 26,
          data: points.map((p) => ({
            value: p.rows,
            itemStyle: {
              color: p.rows === 288 ? "#112D2A" : "#CE502E",
              borderRadius: [2, 2, 0, 0],
            },
          })),
        },
      ],
    };
  }, [data.recentDailyRows]);

  const { parity, meta, cityCoverage } = data;

  return (
    <div className="flex flex-col gap-5 pb-8">
      <EditorialPageHeader
        title="Monitoring pipeline"
        subtitle={meta.cadenceNote}
        controls={
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-outline bg-surface-tinted font-label text-[13px] font-medium text-on-surface tabular-nums">
              <Database className="h-3.5 w-3.5 text-on-surface-muted" />
              <span>
                {meta.databaseConnected
                  ? "Supabase Live · Terhubung"
                  : "Arsip replika lokal · H−2"}
              </span>
            </span>
            <Button
              variant="outline"
              size="filter"
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCw
                className={cn("h-4 w-4", isFetching && "animate-spin")}
              />
              <span>{isFetching ? "Memeriksa…" : "Periksa ulang"}</span>
            </Button>
          </div>
        }
      />

      {meta.note ? (
        <p className="font-caption text-[12.5px] text-on-surface-muted bg-surface-tinted/50 border border-outline px-3.5 py-2">
          {meta.note}
        </p>
      ) : null}

      {isError ? (
        <ErrorDataState
          description={
            error instanceof Error
              ? error.message
              : "Gagal mengambil metrik pipeline."
          }
          onRetry={() => refetch()}
        />
      ) : null}

      {/* Four Parity & Coverage KPIs (Stitch Screen 11) */}
      <section
        aria-label="Ringkasan paritas pipeline"
        className="grid grid-cols-2 lg:grid-cols-4 gap-5 md:gap-8 py-3 border-y border-outline"
      >
        <div className="flex flex-col gap-0.5">
          <span className="font-label text-[13px] font-medium text-on-surface-muted">
            Baris Bronze &amp; Silver
          </span>
          <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
            {formatNumberId(parity.silverRows)}
          </span>
          <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
            Bronze {formatNumberId(parity.bronzeRows)} · selisih{" "}
            {formatNumberId(parity.rowDiffBronzeSilver)}
          </span>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="font-label text-[13px] font-medium text-on-surface-muted">
            Duplikat &amp; null Silver
          </span>
          <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
            {formatNumberId(parity.duplicateKeys)} /{" "}
            {formatNumberId(parity.silverNullProb)}
          </span>
          <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
            Bronze mempertahankan {formatNumberId(parity.bronzeNullProb)} NaN
            asli
          </span>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="font-label text-[13px] font-medium text-on-surface-muted">
            Agregasi Gold &amp; wilayah
          </span>
          <span className="font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium text-on-surface tabular-nums">
            {formatNumberId(parity.goldRows)} / 12
          </span>
          <span className="font-caption text-[12.5px] text-on-surface-muted tabular-nums">
            {parity.silverMinTime?.slice(0, 10) ?? "—"} s.d.{" "}
            {parity.silverMaxTime?.slice(0, 10) ?? "—"}
          </span>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="font-label text-[13px] font-medium text-on-surface-muted">
            Status paritas &amp; jeda
          </span>
          <span
            className={cn(
              "font-metric text-[28px] md:text-[34px] xl:text-[40px] leading-[1.08] tracking-[-0.02em] font-medium tabular-nums",
              parity.isHealthy ? "text-status-success" : "text-accent",
            )}
          >
            {parity.isHealthy ? "Sehat · H−2" : "Perlu cek"}
          </span>
          <span className="font-caption text-[12.5px] text-on-surface-muted">
            Validasi Bronze → Silver → Gold
          </span>
        </div>
      </section>

      {/* Main Split: Daily Growth Chart + 12-City Completeness Table */}
      <section className="grid grid-cols-1 xl:grid-cols-[50fr_50fr] gap-8 items-start">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 border-b border-outline pb-2">
            <h2 className="font-headline text-[19px] md:text-[20.5px] font-medium text-on-surface">
              Kelengkapan harian (+288 baris/hari)
            </h2>
            <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
              Target 12 kota × 24 jam
            </span>
          </div>

          <EChartsCanvas
            option={growthOption}
            className="w-full h-[230px]"
            ariaLabel="Grafik batang jumlah observasi harian lapisan Silver"
          />

          <div className="border-t border-outline pt-4 flex flex-col gap-2">
            <h3 className="font-headline text-[17.5px] font-medium text-on-surface">
              Pemeriksaan lapisan Medallion ELT &amp; ETL
            </h3>
            <ul className="divide-y divide-outline border-y border-outline text-[13.5px]">
              <li className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-on-surface">
                  ELT Raw (<code className="text-[12px]">cuaca_jabar_elt_raw</code>)
                </span>
                <span className="font-caption text-on-surface-muted tabular-nums">
                  {formatNumberId(parity.bronzeRows)} baris · 23 kolom utuh
                </span>
              </li>
              <li className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-on-surface">
                  ELT Clean (<code className="text-[12px]">cuaca_jabar_elt_clean</code>)
                </span>
                <span className="font-caption text-on-surface-muted tabular-nums">
                  {formatNumberId(parity.silverRows)} baris · 26 kolom bersih
                </span>
              </li>
              {typeof parity.etlCleanRows === "number" ? (
                <li className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-on-surface">
                    ETL Clean (<code className="text-[12px]">cuaca_jabar_etl_clean</code>)
                  </span>
                  <span className="font-caption text-on-surface-muted tabular-nums">
                    {formatNumberId(parity.etlCleanRows)} baris · paritas{" "}
                    {parity.etlCleanRows === parity.silverRows
                      ? "100% setara"
                      : `selisih ${formatNumberId(Math.abs(parity.etlCleanRows - parity.silverRows))}`}
                  </span>
                </li>
              ) : null}
              <li className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-on-surface">
                  City Summary View (<code className="text-[12px]">cuaca_jabar_elt_city_summary</code>)
                </span>
                <span className="font-caption text-on-surface-muted tabular-nums">
                  {formatNumberId(parity.goldRows)} baris agregat kota
                </span>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t xl:border-t-0 xl:border-l border-outline pt-5 xl:pt-0 xl:pl-7">
          <div className="flex items-baseline justify-between gap-2 border-b border-outline pb-2">
            <h2 className="font-headline text-[19px] md:text-[20.5px] font-medium text-on-surface">
              Cakupan observasi per wilayah
            </h2>
            <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
              {cityCoverage.length} wilayah
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-outline text-on-surface-muted text-[12px]">
                  <th className="py-2 pr-3">Wilayah</th>
                  <th className="py-2 pr-3 text-right">Baris</th>
                  <th className="py-2 pr-3">Rentang (WIB)</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {cityCoverage.map((row) => {
                  const ok = row.nullProb === 0 && row.rows > 0;
                  return (
                    <tr key={row.city}>
                      <td className="py-2 pr-3 font-medium text-on-surface">
                        {row.city}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-on-surface">
                        {formatNumberId(row.rows)}
                      </td>
                      <td className="py-2 pr-3 font-caption text-[12px] text-on-surface-muted tabular-nums whitespace-nowrap">
                        {row.minTime.slice(0, 10)} – {row.maxTime.slice(0, 10)}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 font-caption text-[12px] font-medium",
                            ok ? "text-status-success" : "text-accent",
                          )}
                        >
                          {ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5" />
                          )}
                          <span>{ok ? "Lengkap" : `${row.nullProb} null`}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
