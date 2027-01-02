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
    const rows = await sql<{ ok: number; silver_count: string; latest_time: string | null }[]>`
      SELECT
        1 AS ok,
        (SELECT COUNT(*)::text FROM public.cuaca_jabar_silver_clean) AS silver_count,
        (SELECT MAX(time)::text FROM public.cuaca_jabar_silver_clean) AS latest_time
    `;

    const row = rows[0];
    return NextResponse.json(
      {
        service: "sunda-intelligence",
        status: "ok",
        database: true,
        silverRows: Number(row?.silver_count ?? 0),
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
