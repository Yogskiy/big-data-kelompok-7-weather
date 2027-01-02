import type { Metadata } from "next";
import { APP_META } from "@/lib/constants";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Perbandingan wilayah",
};

export default function PerbandinganPage() {
  return (
    <RouteFoundationView
      screenCode="07"
      title="Perbandingan wilayah"
      subtitle={APP_META.defaultSubtitle}
      summary="Membandingkan dua hingga beberapa kota/kabupaten Jawa Barat secara berdampingan pada grafik metrik cuaca dan matriks statistik lengkap."
      plannedBlocks={[
        "Pemilih multi-wilayah untuk membandingkan pola jam dan bulanan secara langsung",
        "Grafik batang & garis perbandingan frekuensi hujan, curah hujan total, suhu rata-rata, dan kelembapan",
        "Matriks statistik ringkas seluruh wilayah (TanStack Table) dengan pengurutan kolom",
      ]}
    />
  );
}
