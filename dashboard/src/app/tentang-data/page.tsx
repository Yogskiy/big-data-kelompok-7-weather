import type { Metadata } from "next";
import { APP_META } from "@/lib/constants";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Tentang data & metodologi",
};

export default function TentangDataPage() {
  return (
    <RouteFoundationView
      screenCode="10"
      title="Tentang data & metodologi"
      subtitle={APP_META.defaultSubtitle}
      summary="Mendokumentasikan sumber data Open-Meteo, definisi empat KPI analitik, kamus variabel cuaca, serta perbandingan arsitektur ETL (Minggu 10) dan ELT Medallion (Minggu 11)."
      plannedBlocks={[
        "Deskripsi sumber Open-Meteo Historical Forecast API dan cakupan 12 wilayah Jawa Barat (WIB)",
        "Arsitektur pipeline Bronze → Silver → Gold di Supabase PostgreSQL",
        "Definisi matematis 4 KPI utama (frekuensi hujan, hujan lebat >10 mm, maksimum per jam, rain persistence)",
      ]}
    />
  );
}
