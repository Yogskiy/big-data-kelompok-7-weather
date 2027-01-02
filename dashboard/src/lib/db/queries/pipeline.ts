import "server-only";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";
import pipelineSnapshotData from "@/lib/data/pipeline-snapshot.json";
import type {
  CityCoverageRow,
  DailyGrowthPoint,
  PipelineResponse,
} from "@/lib/types/pipeline";

interface PipelineSnapshotShape {
  bronzeRows: number;
  bronzeNullProb: number;
  bronzeMinTime: string;
  bronzeMaxTime: string;
  silverRows: number;
  silverNullProb: number;
  silverMinTime: string;
  silverMaxTime: string;
  goldRows: number;
  duplicateKeys: number;
  cityCoverage: CityCoverageRow[];
}

function buildSnapshotPipeline(): PipelineResponse {
  const snap = pipelineSnapshotData as unknown as PipelineSnapshotShape;
  const diff = Math.abs(snap.bronzeRows - snap.silverRows);

  // 7-day baseline growth preview (288 rows/day = 12 cities x 24 hours) ending at silverMaxTime
  const baseRows = snap.silverRows - 6 * 288;
  const recentDailyRows: DailyGrowthPoint[] = [
    "25 Des 2025",
    "26 Des 2025",
    "27 Des 2025",
    "28 Des 2025",
    "29 Des 2025",
    "30 Des 2025",
    "31 Des 2025",
  ].map((day, idx) => ({
    day,
    rows: 288,
    cumulativeRows: baseRows + idx * 288,
  }));

  return {
    meta: {
      source: "snapshot",
      checkedAt: new Date().toISOString(),
      databaseConnected: false,
      cadenceNote: "Jeda sumber baku H−2 · sinkronisasi harian +288 baris/hari (12 kota × 24 jam)",
      note: "Menampilkan cuplikan audit replika lokal lapisan Bronze, Silver, dan Gold (2024–2025). Isi DATABASE_URL di dashboard/.env.local untuk membaca status langsung dari Supabase.",
    },
    parity: {
      bronzeRows: snap.bronzeRows,
      bronzeNullProb: snap.bronzeNullProb,
      bronzeMinTime: snap.bronzeMinTime,
      bronzeMaxTime: snap.bronzeMaxTime,
      silverRows: snap.silverRows,
      silverNullProb: snap.silverNullProb,
      silverMinTime: snap.silverMinTime,
      silverMaxTime: snap.silverMaxTime,
      goldRows: snap.goldRows,
      rowDiffBronzeSilver: diff,
      duplicateKeys: snap.duplicateKeys,
      isHealthy: diff === 0 && snap.silverNullProb === 0 && snap.duplicateKeys === 0,
    },
    cityCoverage: snap.cityCoverage,
    recentDailyRows,
  };
}

export async function getPipelineData(): Promise<PipelineResponse> {
  if (!isDatabaseConfigured()) {
    return buildSnapshotPipeline();
  }

  const sql = getSql();
  const [
    bronzeRows,
    silverRows,
    etlRows,
    goldRows,
    dupRows,
    cityRows,
    dailyRows,
  ] = await Promise.all([
      sql<
        {
          cnt: string;
          null_prob: string;
          min_t: string | null;
          max_t: string | null;
        }[]
      >`
        SELECT
          COUNT(*)::text AS cnt,
          COALESCE(SUM(CASE WHEN precipitation_probability IS NULL THEN 1 ELSE 0 END), 0)::text AS null_prob,
          MIN(time)::text AS min_t,
          MAX(time)::text AS max_t
        FROM public.cuaca_jabar_elt_raw
      `,
      sql<
        {
          cnt: string;
          null_prob: string;
          min_t: string | null;
          max_t: string | null;
        }[]
      >`
        SELECT
          COUNT(*)::text AS cnt,
          COALESCE(SUM(CASE WHEN precipitation_probability IS NULL THEN 1 ELSE 0 END), 0)::text AS null_prob,
          TO_CHAR(MIN(time::timestamp), 'YYYY-MM-DD"T"HH24:MI') AS min_t,
          TO_CHAR(MAX(time::timestamp), 'YYYY-MM-DD"T"HH24:MI') AS max_t
        FROM public.cuaca_jabar_elt_clean
      `,
      sql<{ cnt: string }[]>`
        SELECT COUNT(*)::text AS cnt FROM public.cuaca_jabar_etl_clean
      `,
      sql<{ cnt: string }[]>`
        SELECT COUNT(*)::text AS cnt FROM public.cuaca_jabar_elt_city_summary
      `,
      sql<{ dup_cnt: string }[]>`
        SELECT COUNT(*)::text AS dup_cnt FROM (
          SELECT city, time::timestamp
          FROM public.cuaca_jabar_elt_clean
          GROUP BY 1, 2
          HAVING COUNT(*) > 1
        ) d
      `,
      sql<
        {
          city: string;
          cnt: string;
          min_t: string;
          max_t: string;
          null_prob: string;
        }[]
      >`
        SELECT
          city,
          COUNT(*)::text AS cnt,
          TO_CHAR(MIN(time::timestamp), 'YYYY-MM-DD"T"HH24:MI') AS min_t,
          TO_CHAR(MAX(time::timestamp), 'YYYY-MM-DD"T"HH24:MI') AS max_t,
          COALESCE(SUM(CASE WHEN precipitation_probability IS NULL THEN 1 ELSE 0 END), 0)::text AS null_prob
        FROM public.cuaca_jabar_elt_clean
        GROUP BY city
        ORDER BY city
      `,
      sql<{ day: string; rows: string }[]>`
        SELECT
          TO_CHAR(time::timestamp::date, 'DD Mon YYYY') AS day,
          COUNT(*)::text AS rows
        FROM public.cuaca_jabar_elt_clean
        GROUP BY time::timestamp::date
        ORDER BY time::timestamp::date DESC
        LIMIT 10
      `,
    ]);

  const b = bronzeRows[0];
  const s = silverRows[0];
  const bCnt = Number(b?.cnt ?? 0);
  const sCnt = Number(s?.cnt ?? 0);
  const etlCnt = Number(etlRows[0]?.cnt ?? 0);
  const gCnt = Number(goldRows[0]?.cnt ?? 0);
  const dupCnt = Number(dupRows[0]?.dup_cnt ?? 0);
  const sNull = Number(s?.null_prob ?? 0);
  const diff = Math.abs(bCnt - sCnt);

  const orderedDaily = [...dailyRows].reverse();
  const sumWindow = orderedDaily.reduce((acc, r) => acc + Number(r.rows), 0);
  let running = sCnt - sumWindow;
  const recentDailyRows: DailyGrowthPoint[] = orderedDaily.map((r) => {
    const n = Number(r.rows);
    running += n;
    return { day: r.day, rows: n, cumulativeRows: running };
  });

  return {
    meta: {
      source: "supabase",
      checkedAt: new Date().toISOString(),
      databaseConnected: true,
      cadenceNote: "Koneksi langsung Supabase PostgreSQL · sinkronisasi harian ETL & ELT via GitHub Actions (H−2)",
    },
    parity: {
      bronzeRows: bCnt,
      bronzeNullProb: Number(b?.null_prob ?? 0),
      bronzeMinTime: b?.min_t ?? null,
      bronzeMaxTime: b?.max_t ?? null,
      silverRows: sCnt,
      silverNullProb: sNull,
      silverMinTime: s?.min_t ?? null,
      silverMaxTime: s?.max_t ?? null,
      etlCleanRows: etlCnt,
      goldRows: gCnt,
      rowDiffBronzeSilver: diff,
      duplicateKeys: dupCnt,
      isHealthy:
        diff === 0 &&
        sNull === 0 &&
        dupCnt === 0 &&
        gCnt === 12 &&
        etlCnt === sCnt,
    },
    cityCoverage: cityRows.map((r) => ({
      city: r.city,
      rows: Number(r.cnt),
      minTime: r.min_t,
      maxTime: r.max_t,
      nullProb: Number(r.null_prob),
    })),
    recentDailyRows,
  };
}
