import type { Metadata } from "next";
import { APP_META } from "@/lib/constants";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Pola waktu hujan",
};

export default function PolaWaktuPage() {
  return (
    <RouteFoundationView
      screenCode="05"
      title="Pola waktu hujan"
      subtitle={APP_META.defaultSubtitle}
      summary="Menganalisis pola temporal hujan per jam dan per bulan dalam zona waktu WIB untuk membantu perencanaan kegiatan luar ruang."
      plannedBlocks={[
        "Heatmap 24 jam × 12 bulan (Apache ECharts) untuk identifikasi jendela waktu kering vs puncak hujan",
        "Kurva perbandingan siklus diurnal antarwilayah dan perbandingan musiman 2024 vs 2025",
        "Rekomendasi jendela waktu luar ruang berbasis probabilitas historis per jam (WIB)",
      ]}
    />
  );
}
