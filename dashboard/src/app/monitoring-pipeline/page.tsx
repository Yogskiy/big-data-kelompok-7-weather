import type { Metadata } from "next";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Monitoring pipeline",
};

export default function MonitoringPipelinePage() {
  return (
    <RouteFoundationView
      screenCode="11"
      title="Monitoring pipeline"
      subtitle="Status sinkronisasi & kualitas data · Bronze, Silver, Gold · WIB"
      summary="Memantau kelengkapan baris per lapisan storage Supabase, cakupan tanggal terbaru, nilai hilang, serta riwayat publikasi dari GitHub Actions."
      plannedBlocks={[
        "Ringkasan kesehatan koneksi database (/api/health) dan jumlah baris Bronze / Silver / Gold",
        "Kelengkapan cakupan jam per kota (deteksi jam hilang vs nilai curah hujan nol)",
        "Log sinkronisasi inkremental harian GitHub Actions dan pertumbuhan dataset",
      ]}
    />
  );
}
