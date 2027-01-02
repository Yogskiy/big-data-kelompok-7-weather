import { AlertTriangle, FilterX, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function KpiRowSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat ringkasan metrik utama"
      className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 lg:gap-8 py-3 border-y border-outline animate-pulse"
    >
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <div className="h-3 w-24 bg-surface-tinted rounded-sm" />
          <div className="h-8 w-28 bg-surface-tinted rounded-sm" />
          <div className="h-3 w-32 bg-surface-tinted rounded-sm" />
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton({ heightClass = "h-[220px]" }: { heightClass?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat grafik"
      className="flex flex-col gap-2 animate-pulse"
    >
      <div className="h-4 w-48 bg-surface-tinted rounded-sm" />
      <div
        className={`w-full ${heightClass} border border-outline bg-surface-tinted/40 flex flex-col justify-between p-4`}
      >
        <div className="h-px w-full bg-outline" />
        <div className="h-px w-full bg-outline" />
        <div className="h-px w-full bg-outline" />
        <div className="h-px w-full bg-outline" />
      </div>
    </div>
  );
}

export function EmptyFilterState({
  title = "Tidak ada observasi yang cocok",
  description = "Ubah wilayah atau rentang tanggal yang dipilih untuk menampilkan data historis Jawa Barat.",
  onReset,
}: {
  title?: string;
  description?: string;
  onReset?: () => void;
}) {
  return (
    <div className="py-6 px-5 border border-outline bg-surface-tinted/40 flex flex-col items-start gap-2.5">
      <FilterX className="h-5 w-5 text-on-surface-muted" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <h3 className="font-headline text-[19px] font-medium text-on-surface">
          {title}
        </h3>
        <p className="font-body text-[14px] leading-[1.45] text-on-surface-muted max-w-xl">
          {description}
        </p>
      </div>
      {onReset ? (
        <Button variant="outline" size="filter" onClick={onReset} className="mt-1">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Reset filter</span>
        </Button>
      ) : null}
    </div>
  );
}

export function ErrorDataState({
  title = "Gagal memuat data",
  description = "Terjadi kendala saat mengambil data dari server. Periksa koneksi database atau coba muat ulang.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="py-6 px-5 border border-status-error/40 bg-surface-tinted/40 flex flex-col items-start gap-2.5"
    >
      <AlertTriangle className="h-5 w-5 text-status-error" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <h3 className="font-headline text-[19px] font-medium text-on-surface">
          {title}
        </h3>
        <p className="font-body text-[14px] leading-[1.45] text-on-surface-muted max-w-xl">
          {description}
        </p>
      </div>
      {onRetry ? (
        <Button variant="default" size="default" onClick={onRetry} className="mt-1">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Coba lagi</span>
        </Button>
      ) : null}
    </div>
  );
}
