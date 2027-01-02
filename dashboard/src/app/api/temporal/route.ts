import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { ALLOWED_CITIES } from "@/lib/db/schema";
import { getTemporalData } from "@/lib/db/queries/temporal";

const temporalQuerySchema = z.object({
  city: z
    .string()
    .optional()
    .refine(
      (val) => !val || val === "all" || ALLOWED_CITIES.includes(val),
      "Wilayah tidak dikenali",
    ),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default("2024-01-01"),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default("2025-12-31"),
  hourBand: z
    .enum(["all", "dini-hari", "pagi", "siang-sore", "malam"])
    .default("all"),
});

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const parsed = temporalQuerySchema.safeParse({
    city: searchParams.get("city") ?? "all",
    startDate: searchParams.get("startDate") ?? "2024-01-01",
    endDate: searchParams.get("endDate") ?? "2025-12-31",
    hourBand: searchParams.get("hourBand") ?? "all",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Parameter filter pola waktu tidak valid." },
      { status: 400 },
    );
  }

  const { city = "all", startDate, endDate, hourBand } = parsed.data;
  if (startDate > endDate) {
    return NextResponse.json(
      { error: "Tanggal awal tidak boleh lebih besar daripada tanggal akhir." },
      { status: 400 },
    );
  }

  try {
    const data = await getTemporalData({ city, startDate, endDate, hourBand });
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "private, max-age=60" },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json(
      { error: "Gagal memuat analisis pola waktu.", detail },
      { status: 503 },
    );
  }
}
