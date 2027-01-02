import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getMapData } from "@/lib/db/queries/map";

const mapQuerySchema = z.object({
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default("2024-01-01"),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default("2025-12-31"),
});

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const parsed = mapQuerySchema.safeParse({
    startDate: searchParams.get("startDate") ?? "2024-01-01",
    endDate: searchParams.get("endDate") ?? "2025-12-31",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Parameter rentang tanggal tidak valid." },
      { status: 400 },
    );
  }

  const { startDate, endDate } = parsed.data;
  if (startDate > endDate) {
    return NextResponse.json(
      { error: "Tanggal awal tidak boleh lebih besar daripada tanggal akhir." },
      { status: 400 },
    );
  }

  try {
    const data = await getMapData({ startDate, endDate });
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "private, max-age=60" },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json(
      { error: "Gagal memuat data peta wilayah.", detail },
      { status: 503 },
    );
  }
}
