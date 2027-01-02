import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { EditorialPageHeader } from "@/components/layout/editorial-page-header";

interface RouteFoundationViewProps {
  screenCode: string;
  title: string;
  subtitle: string;
  summary: string;
  plannedBlocks: readonly string[];
  notice?: string;
}

export function RouteFoundationView({
  screenCode,
  title,
  subtitle,
  summary,
  plannedBlocks,
  notice,
}: RouteFoundationViewProps) {
  return (
    <div className="flex flex-col gap-5 pb-8">
      <EditorialPageHeader title={title} subtitle={subtitle} />

      {notice ? (
        <section
          aria-label="Status ketersediaan"
          className="border border-accent/40 bg-surface-tinted/70 px-4 py-3 flex flex-col gap-1"
        >
          <span className="font-label text-[12.5px] font-semibold text-accent">
            Catatan status data
          </span>
          <p className="font-body text-[14px] leading-[1.45] text-on-surface">
            {notice}
          </p>
        </section>
      ) : null}

      <section className="border-y border-outline py-5 grid grid-cols-1 lg:grid-cols-[1fr_1.4fr] gap-6">
        <div className="flex flex-col gap-2">
          <span className="font-caption text-[12.5px] font-medium text-on-surface-muted tabular-nums">
            Rute fondasi · Referensi Stitch layar {screenCode}
          </span>
          <h2 className="font-headline text-[22px] md:text-[26px] leading-[1.2] font-medium text-on-surface">
            Struktur halaman siap dihubungkan ke data Supabase
          </h2>
          <p className="font-body text-[14.5px] leading-[1.5] text-on-surface-muted">
            {summary}
          </p>
          <div className="pt-2">
            <Link
              href="/"
              className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1.5 text-on-surface border-b border-accent pb-0.5 hover:text-accent transition-colors duration-[120ms] ease-out"
            >
              <ArrowLeft className="h-4 w-4 text-accent" aria-hidden="true" />
              <span className="font-label text-[14px] font-semibold">
                Kembali ke Ringkasan
              </span>
            </Link>
          </div>
        </div>

        <div className="border-t lg:border-t-0 lg:border-l border-outline pt-4 lg:pt-0 lg:pl-6 flex flex-col gap-3">
          <span className="font-label text-[13px] font-medium text-on-surface-muted">
            Modul visualisasi & analitik pada halaman ini
          </span>
          <ul className="flex flex-col divide-y divide-outline border-y border-outline">
            {plannedBlocks.map((block, index) => (
              <li
                key={block}
                className="py-2.5 flex items-baseline gap-3 text-[14px]"
              >
                <span className="font-caption text-[12px] text-on-surface-muted tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="text-on-surface">{block}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
