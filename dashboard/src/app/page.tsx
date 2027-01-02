import { Suspense } from "react";
import { connection } from "next/server";
import { getOverviewData } from "@/lib/db/queries/overview";
import { RingkasanClient } from "@/components/overview/ringkasan-client";
import { DEFAULT_DATE_RANGE } from "@/lib/constants";
import { ChartSkeleton, KpiRowSkeleton } from "@/components/ui/data-states";

async function RingkasanDataBoundary() {
  await connection();
  const initialData = await getOverviewData({
    city: "all",
    startDate: DEFAULT_DATE_RANGE.startDate,
    endDate: DEFAULT_DATE_RANGE.endDate,
  });

  return <RingkasanClient initialData={initialData} />;
}

function RingkasanFallback() {
  return (
    <div className="flex flex-col gap-5 py-2">
      <div className="h-10 w-72 bg-surface-tinted rounded-sm animate-pulse" />
      <KpiRowSkeleton />
      <ChartSkeleton heightClass="h-[215px]" />
    </div>
  );
}

export default function RingkasanPage() {
  return (
    <Suspense fallback={<RingkasanFallback />}>
      <RingkasanDataBoundary />
    </Suspense>
  );
}
