import type { Metadata } from "next";
import { APP_META } from "@/lib/constants";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Analisis hujan",
};

export default function AnalisisHujanPage() {
  return (
    <RouteFoundationView
      screenCode="06"
      title="Analisis hujan"
      subtitle={APP_META.defaultSubtitle}
      summary="Membedah distribusi kategori intensitas hujan, kejadian hujan ekstrem di atas 10 mm/jam, serta probabilitas hujan berlanjut (persistence) satu jam berikutnya."
      plannedBlocks={[
        "Distribusi kategori intensitas hujan (Tidak Hujan, Ringan, Sedang, Lebat, Sangat Lebat)",
        "Daftar kejadian hujan ekstrem tertinggi per wilayah lengkap dengan waktu kejadian (WIB)",
        "Analisis rain persistence (pasangan jam berurutan per wilayah) dan distribusi curah hujan per jam",
      ]}
    />
  );
}
