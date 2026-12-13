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
const pools = new Map<string, Pool>();

export type PayoutRuntime = { cfg: DarajaConfig; store: PayoutStore; http: HttpClient; cidrs: string[] };

export function payoutRuntime(env: Record<string, string | undefined> = process.env, http: HttpClient = fetchClient): PayoutRuntime | null {
  const cfg = darajaConfigFromEnv(env);
  if (!cfg) return null;
  let store: PayoutStore;
  if (env.DATABASE_URL) {
    // Direct Postgres (Supabase's connection string works too). One pool per URL per process.
    let pool = pools.get(env.DATABASE_URL);
    if (!pool) pools.set(env.DATABASE_URL, (pool = new Pool({ connectionString: env.DATABASE_URL, max: Number(env.DATABASE_POOL_MAX ?? 10) })));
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
