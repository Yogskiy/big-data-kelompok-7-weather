export interface CityCoverageRow {
  city: string;
  rows: number;
  minTime: string;
  maxTime: string;
  nullProb: number;
}

export interface DailyGrowthPoint {
  day: string;
  rows: number;
  cumulativeRows: number;
}

export interface PipelineResponse {
  meta: {
    source: "supabase" | "snapshot";
    checkedAt: string;
    databaseConnected: boolean;
    cadenceNote: string;
    note?: string;
  };
  parity: {
    bronzeRows: number;
    bronzeNullProb: number;
    bronzeMinTime: string | null;
    bronzeMaxTime: string | null;
    silverRows: number;
    silverNullProb: number;
    silverMinTime: string | null;
    silverMaxTime: string | null;
    etlCleanRows?: number;
    goldRows: number;
    rowDiffBronzeSilver: number;
    duplicateKeys: number;
    isHealthy: boolean;
  };
  cityCoverage: CityCoverageRow[];
  recentDailyRows: DailyGrowthPoint[];
}
