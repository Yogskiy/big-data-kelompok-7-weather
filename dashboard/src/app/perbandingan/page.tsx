import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { DEFAULT_DATE_RANGE } from "@/lib/constants";
import { getComparisonData } from "@/lib/db/queries/comparison";
import { PerbandinganClient } from "@/components/comparison/perbandingan-client";
import { ChartSkeleton } from "@/components/ui/data-states";

export const metadata: Metadata = {
  title: "Perbandingan wilayah",
};

async function PerbandinganDataBoundary() {
  await connection();
  const initialData = await getComparisonData({
    startDate: DEFAULT_DATE_RANGE.startDate,
    endDate: DEFAULT_DATE_RANGE.endDate,
  });

  return <PerbandinganClient initialData={initialData} />;
}

export default function PerbandinganPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-5 py-2">
          <div className="h-10 w-64 bg-surface-tinted rounded-sm animate-pulse" />
          <ChartSkeleton heightClass="h-[320px]" />
        </div>
      }
    >
      <PerbandinganDataBoundary />
    </Suspense>
  );
}
