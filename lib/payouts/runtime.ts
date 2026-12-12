/**
 * Server wiring for payouts: config, store and provider calls, read from the environment.
 * Payouts are OFF unless DARAJA_* variables are set. Server-only.
 */
import type { HttpClient } from "@/lib/integrations/core";
import { darajaConfigFromEnv, type DarajaConfig, requestStatus, submitB2C } from "@/lib/integrations/daraja";
import { MemoryPayoutStore, payoutsNeedingStatus, type PayoutStore, recordStatusRequested, sendPayout } from "./service";
import { SupabasePayoutStore } from "./supabase-store";

const fetchClient: HttpClient = (url, init) => fetch(url, init);

let memory: MemoryPayoutStore | undefined;

export type PayoutRuntime = { cfg: DarajaConfig; store: PayoutStore; http: HttpClient; cidrs: string[] };

export function payoutRuntime(env: Record<string, string | undefined> = process.env, http: HttpClient = fetchClient): PayoutRuntime | null {
  const cfg = darajaConfigFromEnv(env);
  if (!cfg) return null;
  let store: PayoutStore;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    store = new SupabasePayoutStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, http);
  } else if (cfg.env === "sandbox" && env.URITHI_PAYOUT_STORE === "memory") {
    store = memory ??= new MemoryPayoutStore();
  } else {
    throw new Error("Payouts need a durable store: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (memory is allowed in sandbox only)");
  }
  const cidrs = (env.DARAJA_CALLBACK_CIDRS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return { cfg, store, http, cidrs };
}

/** Send one prepared payout through Daraja (used by the approval step on the server). */
export function sendPrepared(rt: PayoutRuntime, key: string, now: number) {
  return sendPayout(rt.store, key, (ins) => submitB2C(rt.cfg, rt.http, ins, now), now);
}

/** Ask for status on every payout whose outcome is still unknown. Run on a schedule. */
export async function reconcile(rt: PayoutRuntime, now: number) {
  const pending = await payoutsNeedingStatus(rt.store);
  const results: { key: string; outcome: string }[] = [];
  for (const p of pending) {
    const q = await requestStatus(rt.cfg, rt.http, p.key, p.reported?.receipt, now);
    if (q.kind === "requested") {
      await recordStatusRequested(rt.store, p.key, q.queryId, now);
      results.push({ key: p.key, outcome: "status_requested" });
    } else {
      results.push({ key: p.key, outcome: q.reason });
    }
  }
  return results;
}
