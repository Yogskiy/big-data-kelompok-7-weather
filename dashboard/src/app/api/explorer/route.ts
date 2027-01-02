import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { ALLOWED_CITIES } from "@/lib/db/schema";
import { getExplorerCsv, getExplorerData } from "@/lib/db/queries/explorer";

const explorerSchema = z.object({
  city: z
    .string()
    .optional()
    .refine(
      (v) => !v || v === "all" || ALLOWED_CITIES.includes(v),
      "Wilayah tidak dikenali",
    )
    .default("all"),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default("2024-01-01"),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default("2025-12-31"),
  rainCategory: z
    .enum(["all", "kering", "ringan", "sedang", "lebat", "sangat_lebat"])
    .default("all"),
  search: z.string().max(80).default(""),
  sortBy: z
    .enum(["time", "city", "precipitation", "temperature", "humidity", "wind"])
    .default("time"),
  sortDir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(100).default(25),
  format: z.enum(["json", "csv"]).default("json"),
});

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const parsed = explorerSchema.safeParse({
    city: searchParams.get("city") ?? "all",
    startDate: searchParams.get("startDate") ?? "2024-01-01",
    endDate: searchParams.get("endDate") ?? "2025-12-31",
    rainCategory: searchParams.get("rainCategory") ?? "all",
    search: searchParams.get("search") ?? "",
    sortBy: searchParams.get("sortBy") ?? "time",
    sortDir: searchParams.get("sortDir") ?? "desc",
    page: searchParams.get("page") ?? 1,
    pageSize: searchParams.get("pageSize") ?? 25,
    format: searchParams.get("format") ?? "json",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Parameter eksplorasi data tidak valid." },
      { status: 400 },
    );
  }

  const { format, ...queryParams } = parsed.data;
  if (queryParams.startDate > queryParams.endDate) {
    return NextResponse.json(
      { error: "Tanggal awal tidak boleh lebih besar daripada tanggal akhir." },
      { status: 400 },
    );
  }

  try {
    if (format === "csv") {
      const { csv } = await getExplorerCsv(queryParams);
      const citySlug =
        queryParams.city === "all"
          ? "semua-wilayah"
          : queryParams.city.toLowerCase();
      const filename = `sunda-intelligence-${citySlug}-${queryParams.startDate}_${queryParams.endDate}.csv`;
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const data = await getExplorerData(queryParams);
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "private, max-age=30" },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json(
      { error: "Gagal mengambil baris observasi.", detail },
      { status: 503 },
    );
  }
}
