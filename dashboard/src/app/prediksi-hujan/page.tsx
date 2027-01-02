import type { Metadata } from "next";
import { APP_META } from "@/lib/constants";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Prediksi hujan",
};

export default function PrediksiHujanPage() {
  return (
    <RouteFoundationView
      screenCode="08"
      title="Prediksi hujan"
      subtitle={APP_META.defaultSubtitle}
      notice="Prediksi operasional (H−2 / satu jam ke depan) belum tersedia hingga model Machine Learning dari Wildan dan tabel prediksi Supabase siap diintegrasikan. Halaman ini akan menampilkan evaluasi baseline historis 2025 secara jujur tanpa data fiktif."
      summary="Menampilkan evaluasi baseline historis (persistence & climatology) serta ruang integrasi kontrak tabel prediksi Machine Learning dari Wildan."
      plannedBlocks={[
        "Status ketersediaan inferensi operasional (H−2) dan kontrak skema tabel prediksi Supabase",
        "Ringkasan metrik evaluasi baseline historis 2025 (precision, recall, F1, Brier/ROC-AUC)",
        "Kesiapan panel probabilitas hujan satu jam ke depan per wilayah setelah model Wildan dipublikasikan",
      ]}
    />
  );
}
