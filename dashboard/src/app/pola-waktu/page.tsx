import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { DEFAULT_DATE_RANGE } from "@/lib/constants";
import { getTemporalData } from "@/lib/db/queries/temporal";
import { PolaWaktuClient } from "@/components/temporal/pola-waktu-client";
import { ChartSkeleton, KpiRowSkeleton } from "@/components/ui/data-states";

export const metadata: Metadata = {
  title: "Pola waktu hujan",
};

async function PolaWaktuDataBoundary() {
  await connection();
  const initialData = await getTemporalData({
    city: "all",
    startDate: DEFAULT_DATE_RANGE.startDate,
    endDate: DEFAULT_DATE_RANGE.endDate,
    hourBand: "all",
  });

  return <PolaWaktuClient initialData={initialData} />;
}

export default function PolaWaktuPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-5 py-2">
          <div className="h-10 w-64 bg-surface-tinted rounded-sm animate-pulse" />
          <KpiRowSkeleton />
          <ChartSkeleton heightClass="h-[220px]" />
        </div>
      }
    >
      <PolaWaktuDataBoundary />
    </Suspense>
  );
}
