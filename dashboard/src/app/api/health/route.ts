import { connection, NextResponse } from "next/server";
import { getSql, isDatabaseConfigured } from "@/lib/db/client";

export async function GET() {
  await connection();
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        service: "sunda-intelligence",
        status: "unconfigured",
        database: false,
        message:
          "DATABASE_URL belum disetel di .env.local. Salin .env.local.example menjadi .env.local untuk mengaktifkan koneksi Supabase.",
      },
      { status: 200 },
    );
  }

  try {
    const sql = getSql();
    const rows = await sql<
      {
        ok: number;
        elt_clean_count: string;
        etl_clean_count: string;
        latest_time: string | null;
      }[]
    >`
      SELECT
        1 AS ok,
        (SELECT COUNT(*)::text FROM public.cuaca_jabar_elt_clean) AS elt_clean_count,
        (SELECT COUNT(*)::text FROM public.cuaca_jabar_etl_clean) AS etl_clean_count,
        (SELECT MAX(time)::text FROM public.cuaca_jabar_elt_clean) AS latest_time
    `;

    const row = rows[0];
    const eltCleanRows = Number(row?.elt_clean_count ?? 0);
    const etlCleanRows = Number(row?.etl_clean_count ?? 0);
    return NextResponse.json(
      {
        service: "sunda-intelligence",
        status: "ok",
        database: true,
        table: "public.cuaca_jabar_elt_clean",
        eltCleanRows,
        etlCleanRows,
        silverRows: eltCleanRows,
        latestObservationWib: row?.latest_time ?? null,
      },
      { status: 200 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Koneksi PostgreSQL gagal";
    return NextResponse.json(
      {
        service: "sunda-intelligence",
        status: "error",
        database: false,
        message,
      },
      { status: 503 },
    );
  }
}
