import "server-only";
import postgres, { type Sql } from "postgres";

declare global {
  var __sundaIntelligenceSql: Sql | undefined;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "DATABASE_URL belum dikonfigurasi di environment server (.env.local).",
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

/**
 * Mengembalikan singleton koneksi PostgreSQL (server-side only).
 * Kredensial tidak pernah terekspos ke client bundle.
 */
export function getSql(): Sql {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalThis.__sundaIntelligenceSql) {
    const queryTimeoutMs = Number(process.env.DB_QUERY_TIMEOUT_MS ?? 15000);
    globalThis.__sundaIntelligenceSql = postgres(url, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false, // Aman untuk Supabase Transaction Pooler (PgBouncer)
      ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : "require",
      connection: {
        statement_timeout: Number.isFinite(queryTimeoutMs) ? queryTimeoutMs : 15000,
      },
    });
  }

  return globalThis.__sundaIntelligenceSql;
}
