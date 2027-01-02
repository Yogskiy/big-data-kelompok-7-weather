import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getPipelineData } from "@/lib/db/queries/pipeline";
import { MonitoringClient } from "@/components/pipeline/monitoring-client";
import { ChartSkeleton, KpiRowSkeleton } from "@/components/ui/data-states";

export const metadata: Metadata = {
  title: "Monitoring pipeline",
};

async function MonitoringDataBoundary() {
  await connection();
  const initialData = await getPipelineData();
  return <MonitoringClient initialData={initialData} />;
}

export default function MonitoringPipelinePage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-5 py-2">
          <div className="h-10 w-64 bg-surface-tinted rounded-sm animate-pulse" />
          <KpiRowSkeleton />
          <ChartSkeleton heightClass="h-[230px]" />
        </div>
      }
    >
      <MonitoringDataBoundary />
    </Suspense>
  );
}
