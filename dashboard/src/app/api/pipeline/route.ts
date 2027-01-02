import { connection, NextResponse } from "next/server";
import { getPipelineData } from "@/lib/db/queries/pipeline";

export async function GET() {
  await connection();
  try {
    const data = await getPipelineData();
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
