import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { DEFAULT_DATE_RANGE } from "@/lib/constants";
import { getRainfallData } from "@/lib/db/queries/rainfall";
import { AnalisisHujanClient } from "@/components/rainfall/analisis-hujan-client";
import { ChartSkeleton, KpiRowSkeleton } from "@/components/ui/data-states";

export const metadata: Metadata = {
  title: "Analisis hujan",
};

async function AnalisisHujanDataBoundary() {
  await connection();
  const initialData = await getRainfallData({
    city: "all",
    startDate: DEFAULT_DATE_RANGE.startDate,
    endDate: DEFAULT_DATE_RANGE.endDate,
  });

  return <AnalisisHujanClient initialData={initialData} />;
}

export default function AnalisisHujanPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-5 py-2">
          <div className="h-10 w-64 bg-surface-tinted rounded-sm animate-pulse" />
          <KpiRowSkeleton />
          <ChartSkeleton heightClass="h-[260px]" />
        </div>
      }
    >
      <AnalisisHujanDataBoundary />
    </Suspense>
  );
}
