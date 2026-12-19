/**
 * Server wiring for payouts: config, store and provider calls, read from the environment.
 * Payouts are OFF unless DARAJA_* variables are set. Server-only.
 */
import type { HttpClient } from "@/lib/integrations/core";
import { darajaConfigFromEnv, type DarajaConfig, requestStatus, submitB2C } from "@/lib/integrations/daraja";
import { Pool } from "pg";
import { PgPayoutStore } from "./pg-store";
import { MemoryPayoutStore, type PayoutStore, reconcilePayouts, sendPayout } from "./service";
import { SupabasePayoutStore } from "./supabase-store";

const fetchClient: HttpClient = (url, init) => fetch(url, init);

let memory: MemoryPayoutStore | undefined;

/**
 * Connection safety (OWASP Database Security Cheat Sheet):
 * - TLS is required for any database that is not on this machine, with the server certificate verified,
 *   unless the URL itself says otherwise (sslmode=...).
 * - Timeouts so a stuck query or a forgotten transaction can never hold a payout row hostage.
 */
export function poolConfig(url: string, max?: string) {
  const { hostname, searchParams } = new URL(url);
  const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname);
  return {
    connectionString: url,
    max: Number(max ?? 10),
    ...(!local && !searchParams.has("sslmode") ? { ssl: { rejectUnauthorized: true } } : {}),
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    lock_timeout: 3_000,
    idle_in_transaction_session_timeout: 15_000,
  };
}
const pools = new Map<string, Pool>();

export type PayoutRuntime = { cfg: DarajaConfig; store: PayoutStore; http: HttpClient; cidrs: string[] };

/** The process-wide Postgres pool for DATABASE_URL, or null when there is no database. */
export function databasePool(env: Record<string, string | undefined> = process.env): Pool | null {
  if (!env.DATABASE_URL) return null;
  let pool = pools.get(env.DATABASE_URL);
  if (!pool) pools.set(env.DATABASE_URL, (pool = new Pool(poolConfig(env.DATABASE_URL, env.DATABASE_POOL_MAX))));
  return pool;
}

export function payoutRuntime(env: Record<string, string | undefined> = process.env, http: HttpClient = fetchClient): PayoutRuntime | null {
  const cfg = darajaConfigFromEnv(env);
  if (!cfg) return null;
  let store: PayoutStore;
  const pool = databasePool(env);
  if (pool) {
    // Direct Postgres (Supabase's connection string works too). One pool per URL per process.
    store = new PgPayoutStore(pool);
  } else if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    store = new SupabasePayoutStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, http);
  } else if (cfg.env === "sandbox" && env.URITHI_PAYOUT_STORE === "memory") {
    store = memory ??= new MemoryPayoutStore();
  } else {
    throw new Error("Payouts need a durable store: set DATABASE_URL, or SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (memory is allowed in sandbox only)");
  }
  const cidrs = (env.DARAJA_CALLBACK_CIDRS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return { cfg, store, http, cidrs };
}

/** Send one prepared payout through Daraja (used by the approval step on the server). */
export function sendPrepared(rt: PayoutRuntime, key: string, now: number) {
  return sendPayout(rt.store, key, (ins) => submitB2C(rt.cfg, rt.http, ins, now), now);
}

/** One reconciliation pass (see reconcilePayouts). Run on a schedule and after every restart. */
export function reconcile(rt: PayoutRuntime, now: number) {
  return reconcilePayouts(
    rt.store,
    {
      send: (ins) => submitB2C(rt.cfg, rt.http, ins, now),
      requestStatus: (p) => requestStatus(rt.cfg, rt.http, p.key, p.reported?.receipt, now),
    },
    now,
  );
}
