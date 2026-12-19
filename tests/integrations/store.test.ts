import { describe, expect, it } from "vitest";
import { databasePool, payoutRuntime, poolConfig, reconcile, sendPrepared } from "@/lib/payouts/runtime";
import { MemoryPayoutStore, preparePayout } from "@/lib/payouts/service";
import { SupabasePayoutStore } from "@/lib/payouts/supabase-store";
import { PgPayoutStore } from "@/lib/payouts/pg-store";
import { CFG, fakeHttp, TOKEN } from "./fakes";
import { clearTokenCache } from "@/lib/integrations/daraja";

const NOW = Date.UTC(2026, 11, 14, 9);
const row = { key: "payout-UR-8419-a", claim_id: "UR-8419", amount_cents: "1845000", msisdn: "254712345412", remarks: "r", state: "prepared", version: 1, conversation_id: null, status_query_id: null, reported: null, receipt: null, events: [] };

describe("Supabase payout store", () => {
  it("reads, inserts, compares-and-sets, posts and lists through PostgREST with the service key", async () => {
    const f = fakeHttp({
      "payouts?key=eq.": [{ status: 200, body: [row] }],
      "status_query_id=eq.": [{ status: 200, body: [] }],
      "rpc/payout_cas": [{ status: 200, body: [{ ...row, version: 2, state: "sending" }] }],
      "rpc/settle_payout_v2": [{status:200,body:[{...row,state:"confirmed",receipt:"R",status_query_id:"q",version:3}]}],
      "payouts?state=in.": [{ status: 200, body: [row] }],
      "/rest/v1/payouts": [{ status: 201 }],
    });
    const s = new SupabasePayoutStore("https://db.example/", "service-key", f.http);
    const p = (await s.get(row.key))!;
    expect(p).toMatchObject({ claimId: "UR-8419", amountCents: 1845000, conversationId: undefined });
    expect(f.calls[0]!.headers.apikey).toBe("service-key");
    expect(f.calls[0]!.url).toBe("https://db.example/rest/v1/payouts?key=eq.payout-UR-8419-a&limit=1");
    expect(await s.getByStatusQuery("q-1")).toBeUndefined();
    expect(await s.create({ ...p, conversationId: "AG", statusQueryId: "q", reported: { resultCode: 0, via: "result" }, receipt: "R" })).toBe(true);
    expect((await s.update(p.key, 1, { ...p, version: 2, state: "sending" }))!.state).toBe("sending");
    expect((await s.settle({...p,statusQueryId:"q"},"R",NOW)).state).toBe("confirmed");
    expect((await s.list(["prepared"])).length).toBe(1);
    expect(f.calls.find((c) => c.url.includes("state=in."))!.url).toContain("state=in.(prepared)");
  });
  it("reports duplicates as false and other failures as errors", async () => {
    const dup = new SupabasePayoutStore("https://db.example", "k", fakeHttp({ "/rest/v1/payouts": [{ status: 409 }], payout_postings: [{ status: 409 }], "rpc/payout_cas": [{ status: 200, body: [] }] }).http);
    expect(await dup.create({ key: "k", claimId: "c", amountCents: 100, msisdn: "254712345412", remarks: "", state: "prepared", version: 1, events: [] })).toBe(false);
    await expect(dup.settle({...row,reported:undefined,receipt:undefined,claimId:"c",amountCents:100,state:"submitted",statusQueryId:"q"},"R",NOW)).rejects.toThrow(/Atomic/);
    expect(await dup.update("k", 1, { key: "k", claimId: "c", amountCents: 100, msisdn: "254712345412", remarks: "", state: "sending", version: 2, events: [] })).toBeUndefined();
    const bad = new SupabasePayoutStore("https://db.example", "k", fakeHttp({ "/rest/v1/": [{ status: 500 }] }).http);
    await expect(bad.get("k")).rejects.toThrow(/read failed/);
    await expect(bad.create({ key: "k", claimId: "c", amountCents: 100, msisdn: "x", remarks: "", state: "prepared", version: 1, events: [] })).rejects.toThrow(/insert failed/);
    await expect(bad.update("k", 1, { key: "k", claimId: "c", amountCents: 100, msisdn: "x", remarks: "", state: "sending", version: 2, events: [] })).rejects.toThrow(/update failed/);
    await expect(bad.settle({...row,reported:undefined,receipt:undefined,claimId:"c",amountCents:100,state:"submitted",statusQueryId:"q"},"R",NOW)).rejects.toThrow(/Atomic/);
    await expect(bad.list(["prepared"])).rejects.toThrow(/list failed/);
    const unreadable = new SupabasePayoutStore("https://db.example", "k", fakeHttp({ "/rest/v1/": ["badjson"] }).http);
    await expect(unreadable.get("k")).rejects.toThrow();
  });
});

const ENV = {
  DARAJA_CONSUMER_KEY: CFG.consumerKey,
  DARAJA_CONSUMER_SECRET: CFG.consumerSecret,
  DARAJA_SHORTCODE: CFG.shortcode,
  DARAJA_INITIATOR_NAME: CFG.initiatorName,
  DARAJA_SECURITY_CREDENTIAL: CFG.securityCredential,
  DARAJA_CALLBACK_BASE_URL: CFG.callbackBaseUrl,
  DARAJA_CALLBACK_SECRET: CFG.callbackSecret,
};

describe("payout runtime", () => {
  it("is off without Daraja settings and refuses a memory store outside sandbox", () => {
    expect(payoutRuntime({})).toBeNull();
    expect(databasePool({})).toBeNull();
    const shared = databasePool({ DATABASE_URL: "postgres://u@127.0.0.1:1/db" });
    expect(shared).not.toBeNull();
    expect(databasePool({ DATABASE_URL: "postgres://u@127.0.0.1:1/db" })).toBe(shared); // one pool per URL per process
    expect(() => payoutRuntime(ENV)).toThrow(/durable store/);
    expect(() => payoutRuntime({ ...ENV, DARAJA_ENV: "production", URITHI_PAYOUT_STORE: "memory" })).toThrow(/durable store/);
    expect(payoutRuntime({ ...ENV, SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "k" })!.store).toBeInstanceOf(SupabasePayoutStore);
    // DATABASE_URL wins, and the pool is shared between runtimes (pg connects lazily, so no database is needed here).
    const a = payoutRuntime({ ...ENV, DATABASE_URL: "postgres://u@127.0.0.1:1/x", SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "k" })!;
    const b = payoutRuntime({ ...ENV, DATABASE_URL: "postgres://u@127.0.0.1:1/x", DATABASE_POOL_MAX: "4" })!;
    expect(a.store).toBeInstanceOf(PgPayoutStore);
    // Remote databases get verified TLS unless the URL chooses; every pool gets timeouts.
    expect(poolConfig("postgres://u@127.0.0.1:5432/x")).toMatchObject({ max: 10, statement_timeout: 10_000, lock_timeout: 3_000 });
    expect(poolConfig("postgres://u@127.0.0.1:5432/x")).not.toHaveProperty("ssl");
    expect(poolConfig("postgres://u@db.example.supabase.co:5432/x", "4")).toMatchObject({ max: 4, ssl: { rejectUnauthorized: true } });
    expect(poolConfig("postgres://u@db.example.co:5432/x?sslmode=require")).not.toHaveProperty("ssl");
    expect((a.store as unknown as { pool: unknown }).pool).toBe((b.store as unknown as { pool: unknown }).pool);
    const rt = payoutRuntime({ ...ENV, URITHI_PAYOUT_STORE: "memory", DARAJA_CALLBACK_CIDRS: "196.201.214.0/24, ,10.0.0.1" })!;
    expect(rt.store).toBeInstanceOf(MemoryPayoutStore);
    expect(rt.cidrs).toEqual(["196.201.214.0/24", "10.0.0.1"]);
  });
  it("sends a prepared payout and reconciles unknown outcomes", async () => {
    clearTokenCache();
    const f = fakeHttp({
      ...TOKEN,
      b2c: ["throw"],
      transactionstatus: [{ status: 200, body: { ConversationID: "AG_Q", OriginatorConversationID: "q-9", ResponseCode: "0" } }, { status: 500 }],
    });
    const store = new MemoryPayoutStore();
    const rt = { cfg: CFG, store, http: f.http, cidrs: [] };
    await preparePayout(store, "UR-8419", { key: "payout-UR-8419-a", amountCents: 1845000, msisdn: "254712345412", remarks: "r" }, NOW);
    expect((await sendPrepared(rt, "payout-UR-8419-a", NOW)).state).toBe("uncertain");
    expect(await reconcile(rt, NOW)).toEqual([{ key: "payout-UR-8419-a", outcome: "status_requested" }]);
    expect(await reconcile(rt, NOW)).toEqual([]);
    await preparePayout(store, "UR-8420", { key: "payout-UR-8420-a", amountCents: 100, msisdn: "254712345413", remarks: "r" }, NOW);
    await sendPrepared(rt, "payout-UR-8420-a", NOW);
    expect((await reconcile(rt, NOW))[0]!.outcome).toMatch(/not accepted/);
  });

  it("dispatches a payout that was saved but never sent, exactly once", async () => {
    clearTokenCache();
    const f = fakeHttp({ ...TOKEN, b2c: [{ status: 200, body: { ConversationID: "AG_9", OriginatorConversationID: "payout-UR-8421-a", ResponseCode: "0" } }] });
    const store = new MemoryPayoutStore();
    const rt = { cfg: CFG, store, http: f.http, cidrs: [] };
    await preparePayout(store, "UR-8421", { key: "payout-UR-8421-a", amountCents: 1395000, msisdn: "254712345414", remarks: "r" }, NOW);
    expect(await reconcile(rt, NOW + 2 * 60_000)).toEqual([{ key: "payout-UR-8421-a", outcome: "dispatched:submitted" }]);
    expect(await reconcile(rt, NOW + 3 * 60_000)).toEqual([]);
  });
});

describe("default HTTP client", () => {
  it("uses fetch (exercised with a data: URL, no network)", async () => {
    const rt = payoutRuntime({ ...ENV, URITHI_PAYOUT_STORE: "memory" })!;
    const res = await rt.http("data:application/json,%7B%22ok%22%3Atrue%7D", { method: "GET", headers: {} });
    expect(await res.json()).toEqual({ ok: true });
  });
});

