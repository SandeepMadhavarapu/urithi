import { NextResponse } from "next/server";
import { databasePool } from "@/lib/payouts/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Health check for load balancers, container orchestrators and uptime monitors, on any host.
 * 200 when the app can serve families (and, if a database is configured, it answers within 2 s);
 * 503 otherwise. Says nothing about configuration, secrets or versions.
 */
export async function GET() {
  const pool = databasePool();
  let database: "ok" | "down" | "none" = "none";
  if (pool) {
    try {
      await Promise.race([
        pool.query("select 1"),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 2_000)),
      ]);
      database = "ok";
    } catch {
      database = "down";
    }
  }
  const ok = database !== "down";
  return NextResponse.json({ ok, database }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
