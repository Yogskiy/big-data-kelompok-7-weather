import type { Metadata } from "next";
import { APP_META } from "@/lib/constants";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Peta sebaran hujan",
};

export default function PetaCuacaPage() {
  return (
    <RouteFoundationView
      screenCode="04"
      title="Peta sebaran hujan"
      subtitle={APP_META.defaultSubtitle}
      summary="Menampilkan peta interaktif MapLibre GL JS untuk 12 kota/kabupaten Jawa Barat yang tersinkronisasi dengan tabel peringkat wilayah dan panel ringkasan lokasi terpilih."
      plannedBlocks={[
        "Peta interaktif MapLibre GL JS + GeoJSON Jawa Barat dengan 12 titik pengamatan Open-Meteo",
        "Peringkat lengkap 12 kota/kabupaten berdasarkan frekuensi hujan, curah hujan total, dan jam hujan lebat",
        "Kartu detail wilayah terpilih (elevasi, koordinat, suhu rata-rata, VPD, dan intensitas maksimum)",
      ]}
    />
  );
}
