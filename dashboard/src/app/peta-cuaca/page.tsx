import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { DEFAULT_DATE_RANGE } from "@/lib/constants";
import { getMapData } from "@/lib/db/queries/map";
import { PetaCuacaClient } from "@/components/map/peta-cuaca-client";
import { ChartSkeleton } from "@/components/ui/data-states";

export const metadata: Metadata = {
  title: "Peta sebaran hujan",
};

async function PetaCuacaDataBoundary() {
  await connection();
  const initialData = await getMapData({
    startDate: DEFAULT_DATE_RANGE.startDate,
    endDate: DEFAULT_DATE_RANGE.endDate,
  });

  return <PetaCuacaClient initialData={initialData} />;
}

export default function PetaCuacaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-5 py-2">
          <div className="h-10 w-64 bg-surface-tinted rounded-sm animate-pulse" />
          <ChartSkeleton heightClass="h-[440px]" />
        </div>
      }
    >
      <PetaCuacaDataBoundary />
    </Suspense>
  );
}
