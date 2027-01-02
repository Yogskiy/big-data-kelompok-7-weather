import Link from "next/link";
import { ArrowRight, Calendar, ChevronDown, MapPin } from "lucide-react";
import { APP_META, DEFAULT_DATE_RANGE } from "@/lib/constants";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";
import { EditorialKpiStrip, type KpiItem } from "@/components/editorial/kpi-strip";
import { Button } from "@/components/ui/button";

const BASELINE_KPIS: readonly KpiItem[] = [
  {
    label: "Frekuensi hujan",
    value: "40,05%",
    context: "84.322 jam hujan",
  },
  {
    label: "Hujan lebat",
    value: "0,55%",
    context: "1.157 jam di atas 10 mm",
  },
  {
    label: "Maksimum per jam",
    value: "29,3 mm",
    context: "Cirebon · 19 Jan 2024",
  },
  {
    label: "Hujan berlanjut",
    value: "82,69%",
    context: "Saat jam sebelumnya hujan",
  },
];

const TOP_SIX_CITIES = [
  { city: "Tasikmalaya", pct: 50.17, pctLabel: "50,17%", highlighted: true },
  { city: "Garut", pct: 46.84, pctLabel: "46,84%", highlighted: false },
  { city: "Bogor", pct: 45.92, pctLabel: "45,92%", highlighted: false },
  { city: "Cianjur", pct: 44.18, pctLabel: "44,18%", highlighted: false },
  { city: "Sukabumi", pct: 43.65, pctLabel: "43,65%", highlighted: false },
  { city: "Banjar", pct: 42.11, pctLabel: "42,11%", highlighted: false },
] as const;

export default function RingkasanPage() {
  return (
    <div className="flex flex-col gap-3.5 pb-6">
      <EditorialPageHeader
        title="Pola hujan Jawa Barat"
        subtitle={APP_META.defaultSubtitle}
        controls={
          <>
            <Button variant="outline" size="filter" type="button" disabled title="Filter aktif di Tahap 2 (Integrasi Supabase)">
              <MapPin className="h-4 w-4 text-on-surface-muted" aria-hidden="true" />
              <span>Semua wilayah</span>
              <ChevronDown className="h-4 w-4 text-on-surface-muted" aria-hidden="true" />
            </Button>
            <Button variant="outline" size="filter" type="button" disabled title="Filter aktif di Tahap 2 (Integrasi Supabase)">
              <Calendar className="h-4 w-4 text-on-surface-muted" aria-hidden="true" />
              <span className="tabular-nums">{DEFAULT_DATE_RANGE.label}</span>
              <ChevronDown className="h-4 w-4 text-on-surface-muted" aria-hidden="true" />
            </Button>
            <Button variant="default" size="default" type="button" disabled title="Filter aktif di Tahap 2 (Integrasi Supabase)">
              Terapkan
            </Button>
          </>
        }
      />

      {/* Four KPIs — Minimalist Editorial open strip */}
      <EditorialKpiStrip items={BASELINE_KPIS} />

      {/* Main Story: 30% Narrative / 70% Hourly Curve */}
      <section className="grid grid-cols-1 lg:grid-cols-[30%_1fr] gap-5 lg:gap-6 pb-4 border-b border-outline items-center">
        <div className="flex flex-col gap-2.5 lg:gap-3 pr-2">
          <span className="font-caption text-[13px] font-medium text-on-surface-muted">
            Frekuensi hujan per jam · WIB
          </span>
          <h2 className="font-headline text-[22px] md:text-[26px] xl:text-[31px] leading-[1.18] tracking-[-0.015em] font-medium text-on-surface max-w-[330px]">
            Hujan paling sering turun pukul 15.00
          </h2>
          <p className="font-body text-[14.5px] leading-[1.45] text-on-surface-muted">
            Frekuensi terendah terjadi pukul 07.00 WIB (12,3%). Puncak sore hari
            mencapai 75,2% pada periode 2024–2025.
          </p>
          <div className="pt-0.5">
            <Link
              href="/pola-waktu"
              className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1.5 text-on-surface border-b border-accent pb-0.5 hover:text-accent transition-colors duration-[120ms] ease-out"
            >
              <span className="font-label text-[14px] font-semibold">
                Lihat pola waktu
              </span>
              <ArrowRight className="h-4 w-4 text-accent" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="h-[215px] border border-outline bg-surface-tinted/30 px-5 py-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[12px] text-on-surface-muted">
            <span>Kurva frekuensi hujan 24 jam (0–80%)</span>
            <span className="tabular-nums">Apache ECharts · Tahap 2</span>
          </div>
          <div className="flex flex-col gap-3">
            <div className="h-px w-full bg-outline/80" />
            <div className="flex items-center justify-between text-[12.5px] text-on-surface-muted tabular-nums">
              <span>Minimum: 07.00 WIB (12,3%)</span>
              <span className="font-semibold text-accent">
                Puncak: 15.00 WIB (75,2%)
              </span>
            </div>
            <div className="h-px w-full bg-outline/80" />
          </div>
          <div className="flex justify-between text-[12px] text-on-surface-muted tabular-nums">
            <span>00.00</span>
            <span>06.00</span>
            <span>12.00</span>
            <span>18.00</span>
            <span>23.00</span>
          </div>
        </div>
      </section>

      {/* Bottom Row: 39% Map / 28% Ranking / 33% Monthly Trend */}
      <section className="grid grid-cols-1 lg:grid-cols-[39fr_28fr_33fr] gap-6 pt-1 items-start">
        {/* Sebaran hujan */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-headline text-[20.5px] leading-[1.25] font-medium text-on-surface">
              Sebaran hujan
            </h3>
            <span className="font-caption text-[12px] text-on-surface-muted">
              12 titik Open-Meteo
            </span>
          </div>
          <div className="h-[236px] border border-outline bg-map-water/70 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[12px] text-on-surface-muted">
              <span>Peta interaktif Jawa Barat</span>
              <span>MapLibre GL JS · Tahap 2</span>
            </div>
            <div className="self-center px-3 py-1.5 bg-map-land border border-map-contour text-[13px] text-on-surface">
              Sorotan tertinggi:{" "}
              <span className="font-semibold text-accent">
                Tasikmalaya · 50,17%
              </span>
            </div>
            <div className="flex items-center justify-between text-[11.5px] text-on-surface-muted">
              <span>U ↑</span>
              <span>Natural Earth · GeoJSON Jabar</span>
            </div>
          </div>
        </div>

        {/* Peringkat 6 wilayah teratas */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-headline text-[20.5px] leading-[1.25] font-medium text-on-surface">
              Peringkat wilayah
            </h3>
            <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
              Skala 0–60%
            </span>
          </div>
          <div className="flex flex-col gap-2.5 pt-0.5">
            {TOP_SIX_CITIES.map((row) => {
              const widthPct = Math.min(100, (row.pct / 60) * 100);
              return (
                <div key={row.city} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between text-[14px]">
                    <span
                      className={
                        row.highlighted
                          ? "font-semibold text-on-surface"
                          : "font-normal text-on-surface"
                      }
                    >
                      {row.city}
                    </span>
                    <span
                      className={
                        row.highlighted
                          ? "font-semibold text-accent tabular-nums"
                          : "text-on-surface-muted tabular-nums"
                      }
                    >
                      {row.pctLabel}
                    </span>
                  </div>
                  <div className="h-[6px] w-full bg-surface-tinted overflow-hidden">
                    <div
                      className={
                        row.highlighted
                          ? "h-full bg-accent"
                          : "h-full bg-primary"
                      }
                      style={{ width: `${widthPct.toFixed(1)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="pt-1 flex items-center justify-between text-[12px] text-on-surface-muted">
            <span className="tabular-nums">0% — 60%</span>
            <Link
              href="/peta-cuaca"
              className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1 text-on-surface border-b border-accent pb-0.5 hover:text-accent transition-colors duration-[120ms] ease-out"
            >
              <span className="font-label text-[13.5px] font-semibold">
                Lihat 12 wilayah
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Tren bulanan */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-headline text-[20.5px] leading-[1.25] font-medium text-on-surface">
              Tren bulanan
            </h3>
            <div className="flex items-center gap-3 text-[12px] text-on-surface-muted tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[2px] w-4 bg-primary inline-block" />
                2024
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[2px] w-4 border-t-2 border-dashed border-accent inline-block" />
                2025
              </span>
            </div>
          </div>
          <div className="h-[220px] border border-outline bg-surface-tinted/30 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[12px] text-on-surface-muted">
              <span>Frekuensi hujan 12 bulan (0–60%)</span>
              <span>Apache ECharts · Tahap 2</span>
            </div>
            <div className="flex flex-col gap-3">
              <div className="h-px w-full bg-outline/80" />
              <div className="h-px w-full bg-outline/80" />
              <div className="h-px w-full bg-outline/80" />
            </div>
            <div className="flex justify-between text-[12px] text-on-surface-muted">
              <span>Jan</span>
              <span>Apr</span>
              <span>Jul</span>
              <span>Okt</span>
              <span>Des</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
