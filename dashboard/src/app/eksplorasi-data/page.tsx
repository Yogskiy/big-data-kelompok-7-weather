import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { DEFAULT_DATE_RANGE } from "@/lib/constants";
import { getExplorerData } from "@/lib/db/queries/explorer";
import { EksplorasiClient } from "@/components/explorer/eksplorasi-client";
import { ChartSkeleton } from "@/components/ui/data-states";

export const metadata: Metadata = {
  title: "Eksplorasi data",
};

async function EksplorasiDataBoundary() {
  await connection();
  const initialData = await getExplorerData({
    city: "all",
    startDate: DEFAULT_DATE_RANGE.startDate,
    endDate: DEFAULT_DATE_RANGE.endDate,
    rainCategory: "all",
    search: "",
    sortBy: "time",
    sortDir: "desc",
    page: 1,
    pageSize: 25,
  });

  return <EksplorasiClient initialData={initialData} />;
}

export default function EksplorasiDataPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-5 py-2">
          <div className="h-10 w-64 bg-surface-tinted rounded-sm animate-pulse" />
          <ChartSkeleton heightClass="h-[360px]" />
        </div>
      }
    >
      <EksplorasiDataBoundary />
    </Suspense>
  );
}
