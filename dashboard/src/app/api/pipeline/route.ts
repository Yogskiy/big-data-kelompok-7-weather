import { connection, NextResponse } from "next/server";
import { getPipelineData } from "@/lib/db/queries/pipeline";

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const bypassCache = searchParams.get("fresh") === "1";
  try {
    const data = await getPipelineData({ bypassCache });
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Database error";
    return NextResponse.json(
      { error: "Gagal memeriksa status pipeline Supabase.", detail },
      { status: 503 },
    );
  }
}
