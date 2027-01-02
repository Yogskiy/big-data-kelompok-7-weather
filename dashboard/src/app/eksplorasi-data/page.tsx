import type { Metadata } from "next";
import { APP_META } from "@/lib/constants";
import { RouteFoundationView } from "@/components/editorial/route-foundation-view";

export const metadata: Metadata = {
  title: "Eksplorasi data",
};

export default function EksplorasiDataPage() {
  return (
    <RouteFoundationView
      screenCode="09"
      title="Eksplorasi data"
      subtitle={APP_META.defaultSubtitle}
      summary="Menyediakan penjelajahan data observasi per jam langsung dari lapisan Silver Supabase dengan pencarian, filter multi-kriteria, pagination server-side, dan ekspor CSV."
      plannedBlocks={[
        "Tabel interaktif TanStack Table dengan pagination server-side dan pengurutan kolom",
        "Filter wilayah, rentang tanggal WIB, kategori intensitas hujan, dan kode cuaca WMO",
        "Tombol ekspor CSV yang mengikuti filter aktif secara konsisten",
      ]}
    />
  );
}
