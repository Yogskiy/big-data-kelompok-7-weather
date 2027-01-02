import { connection, NextResponse } from "next/server";
import { weatherFilterSchema } from "@/lib/db/schema";
import { getOverviewData } from "@/lib/db/queries/overview";

export async function GET(request: Request) {
  await connection();

  const { searchParams } = new URL(request.url);
  const parsed = weatherFilterSchema.safeParse({
    city: searchParams.get("city") ?? "all",
    startDate: searchParams.get("startDate") ?? "2024-01-01",
    endDate: searchParams.get("endDate") ?? "2025-12-31",
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Parameter filter tidak valid.",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const { city = "all", startDate, endDate } = parsed.data;
  if (startDate > endDate) {
    return NextResponse.json(
      {
        error: "Tanggal awal tidak boleh lebih besar daripada tanggal akhir.",
      },
      { status: 400 },
    );
  }

  try {
    const data = await getOverviewData({ city, startDate, endDate });
    return NextResponse.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal mengambil ringkasan data cuaca dari database.";
    return NextResponse.json(
      {
        error: "Gagal memuat ringkasan data cuaca.",
        detail: message,
      },
      { status: 503 },
    );
  }
}
