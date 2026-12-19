import { describe, expect, it } from "vitest";
import { parseResultCallback, type SubmitOutcome } from "@/lib/integrations/daraja";
import {
  isTerminal,
  MemoryPayoutStore,
  type Payout,
  PayoutConflictError,
  payoutsNeedingStatus,
  preparePayout,
  recordProviderReport,
  recordStatusRequested,
  recordStatusResult,
  sendPayout,
} from "@/lib/payouts/service";
import { b2cResult } from "./fakes";

const NOW = Date.UTC(2026, 11, 14, 9);
const INS = { key: "payout-UR-8419-a", amountCents: 18_450_00, msisdn: "254712345412", remarks: "Estate payout" };
const accepted: SubmitOutcome = { kind: "accepted", conversationId: "AG_1", originatorConversationId: INS.key };

const result = (code: number, params: Record<string, string | number>) => parseResultCallback(b2cResult(INS.key, code, params))!;
const status = (queryId: string, params: Record<string, string | number>, code = 0) => parseResultCallback(b2cResult(queryId, code, params))!;
const DONE = { TransactionStatus: "Completed", Amount: "18450", ReceiptNo: "SBX8419K2Q" };

async function sent(outcome: SubmitOutcome = accepted) {
  const store = new MemoryPayoutStore();
  await preparePayout(store, "UR-8419", INS, NOW);
  let sends = 0;
  const p = await sendPayout(store, INS.key, async () => (sends++, outcome), NOW);
  return { store, p, sends: () => sends };
}

async function toStatus(store: MemoryPayoutStore, queryId = "q-1") {
  return recordStatusRequested(store, INS.key, queryId, NOW);
}

describe("prepare and send", () => {
  it("prepares idempotently and refuses a different instruction under the same key", async () => {
    const store = new MemoryPayoutStore();
    const a = await preparePayout(store, "UR-8419", INS, NOW);
    const b = await preparePayout(store, "UR-8419", INS, NOW + 1);
    expect(b).toEqual(a);
    await expect(preparePayout(store, "UR-8419", { ...INS, amountCents: 1_00 }, NOW)).rejects.toThrow(PayoutConflictError);
    await expect(preparePayout(store, "UR-9999", INS, NOW)).rejects.toThrow(PayoutConflictError);
    await expect(preparePayout(store, "UR-8419", { ...INS, msisdn: "254700000000" }, NOW)).rejects.toThrow(PayoutConflictError);
  });

  it("sends once, then never again, whatever happens", async () => {
    const { store, p, sends } = await sent();
    expect(p.state).toBe("submitted");
    expect(p.conversationId).toBe("AG_1");
    const again = await sendPayout(store, INS.key, async () => accepted, NOW);
    expect(again.state).toBe("submitted");
    expect(sends()).toBe(1);
    await expect(sendPayout(store, "missing-key-1", async () => accepted, NOW)).rejects.toThrow(/No payout/);
  });

  it("records a refusal and an unknown outcome, including a thrown send", async () => {
    expect((await sent({ kind: "refused", httpStatus: 400, code: "400.002.02", message: "Invalid Amount" })).p.state).toBe("refused");
    expect((await sent({ kind: "refused", httpStatus: 401, message: "OAuth" })).p.events.at(-1)!.detail).toMatch(/401/);
    expect((await sent({ kind: "unknown", reason: "timeout" })).p.state).toBe("uncertain");
    const store = new MemoryPayoutStore();
    await preparePayout(store, "UR-8419", INS, NOW);
    const p = await sendPayout(store, INS.key, async () => { throw new Error("crash"); }, NOW);
    expect(p.state).toBe("uncertain");
    const q = new MemoryPayoutStore();
    await preparePayout(q, "UR-8419", INS, NOW);
    const p2 = await sendPayout(q, INS.key, async () => { throw "weird"; }, NOW);
    expect(p2.events.at(-1)!.detail).toMatch(/Send failed/);
  });

  it("detects a concurrent update instead of overwriting it", async () => {
    const store = new MemoryPayoutStore();
    await preparePayout(store, "UR-8419", INS, NOW);
    const p = (await store.get(INS.key))!;
    await store.update(p.key, p.version, { ...p, version: p.version + 1 });
    expect(await store.update(p.key, p.version, { ...p, version: p.version + 1 })).toBeUndefined();
    expect(await store.update("nope", 1, { ...p, version: 2 })).toBeUndefined();
    const racing = new MemoryPayoutStore();
    await preparePayout(racing, "UR-8419", INS, NOW);
    const send = sendPayout(racing, INS.key, async () => {
      const cur = (await racing.get(INS.key))!;
      await racing.update(cur.key, cur.version, { ...cur, version: cur.version + 1 });
      return accepted;
    }, NOW);
    await expect(send).rejects.toThrow(PayoutConflictError);
  });
});

describe("a callback is a claim, the status check is proof", () => {
  it("confirms only after a matching status result, and posts the ledger once", async () => {
    const { store } = await sent();
    const r = await recordProviderReport(store, result(0, { TransactionAmount: 18450, TransactionReceipt: "SBX8419K2Q" }), "result", NOW);
    expect(r.payout!.state).toBe("result_reported");
    expect(r.needsStatusQuery).toBe(true);
    expect(isTerminal(r.payout!.state)).toBe(false);
    expect((await payoutsNeedingStatus(store)).map((p) => p.key)).toEqual([INS.key]);
    await toStatus(store);
    expect(await payoutsNeedingStatus(store)).toEqual([]);
    const done = await recordStatusResult(store, status("q-1", DONE), NOW);
    expect(done!.state).toBe("confirmed");
    expect(done!.receipt).toBe("SBX8419K2Q");
    expect(store.postings).toEqual([
      { key: INS.key, account: "estate:UR-8419", deltaCents: -1845000 },
      { key: INS.key, account: "beneficiary:payout-UR-8419-a", deltaCents: 1845000 },
    ]);
    expect(store.postings.reduce((s, e) => s + e.deltaCents, 0)).toBe(0);
    // Replays change nothing and never post twice.
    expect((await recordStatusResult(store, status("q-1", DONE), NOW))!.state).toBe("confirmed");
    await expect(store.settle(done!, "OTHER", NOW)).rejects.toThrow(PayoutConflictError);
    const dup = await recordProviderReport(store, result(0, { TransactionAmount: 18450, TransactionReceipt: "SBX8419K2Q" }), "result", NOW);
    expect(dup).toMatchObject({ needsStatusQuery: false });
    expect(dup.payout!.state).toBe("confirmed");
    expect(store.postings).toHaveLength(2);
  });

  it("ignores callbacks for payouts we never created", async () => {
    const store = new MemoryPayoutStore();
    expect(await recordProviderReport(store, result(0, {}), "result", NOW)).toEqual({ needsStatusQuery: false });
    expect(await recordStatusResult(store, status("unknown-q", DONE), NOW)).toBeUndefined();
  });

  it("does not re-ask when a duplicate report arrives before the status query", async () => {
    const { store } = await sent();
    await recordProviderReport(store, result(0, { TransactionAmount: 18450, TransactionReceipt: "R1" }), "result", NOW);
    expect((await recordProviderReport(store, result(0, { TransactionAmount: 18450, TransactionReceipt: "R1" }), "result", NOW)).needsStatusQuery).toBe(true);
    await toStatus(store);
    expect((await recordProviderReport(store, result(0, { TransactionAmount: 18450, TransactionReceipt: "R1" }), "result", NOW)).needsStatusQuery).toBe(false);
  });

  it("sends a wrong reported amount straight to review", async () => {
    const { store } = await sent();
    const r = await recordProviderReport(store, result(0, { TransactionAmount: 1, TransactionReceipt: "R1" }), "result", NOW);
    expect(r.payout!.state).toBe("review");
    expect(r.needsStatusQuery).toBe(false);
  });

  it("reviews a status check that does not match the instruction", async () => {
    for (const params of [{ ...DONE, Amount: "10" }, { ...DONE, ReceiptNo: "OTHER" }]) {
      const { store } = await sent();
      await recordProviderReport(store, result(0, { TransactionAmount: 18450, TransactionReceipt: "SBX8419K2Q" }), "result", NOW);
      await toStatus(store);
      expect((await recordStatusResult(store, status("q-1", params), NOW))!.state).toBe("review");
      expect(store.postings).toEqual([]);
    }
  });

  it("reviews a failure report that the status check contradicts", async () => {
    const { store } = await sent();
    await recordProviderReport(store, result(2001, {}), "result", NOW);
    await toStatus(store);
    expect((await recordStatusResult(store, status("q-1", DONE), NOW))!.events.at(-1)!.action).toBe("contradiction");
  });

  it("marks failed only when the report and the status check agree", async () => {
    const { store } = await sent();
    const r = await recordProviderReport(store, result(2001, {}), "result", NOW);
    expect(r.payout!.events.at(-1)!.detail).toMatch(/failure 2001/);
    await toStatus(store);
    expect((await recordStatusResult(store, status("q-1", { TransactionStatus: "Failed" }), NOW))!.state).toBe("failed");
  });

  it("confirms a queue timeout only through the status check, and reviews when it cannot", async () => {
    const a = await sent();
    const t = await recordProviderReport(a.store, result(1, {}), "timeout", NOW);
    expect(t.payout!.reported!.resultCode).toBe(-1);
    expect(t.payout!.events.at(-1)!.detail).toMatch(/timed out/);
    await toStatus(a.store);
    expect((await recordStatusResult(a.store, status("q-1", DONE), NOW))!.state).toBe("confirmed");

    const b = await sent({ kind: "unknown", reason: "timeout" });
    await toStatus(b.store);
    expect((await recordStatusResult(b.store, status("q-1", { TransactionStatus: "Unknown" }, 0), NOW))!.state).toBe("review");
  });

  it("confirms an uncertain send when the status check proves it", async () => {
    const { store } = await sent({ kind: "unknown", reason: "socket hang up" });
    expect((await payoutsNeedingStatus(store)).length).toBe(1);
    await toStatus(store);
    expect((await recordStatusResult(store, status("q-1", DONE), NOW))!.state).toBe("confirmed");
  });

  it("escalates a later report that contradicts a confirmed payment", async () => {
    const { store } = await sent();
    await recordProviderReport(store, result(0, { TransactionAmount: 18450, TransactionReceipt: "SBX8419K2Q" }), "result", NOW);
    await toStatus(store);
    await recordStatusResult(store, status("q-1", DONE), NOW);
    const late = await recordProviderReport(store, result(2001, {}), "result", NOW);
    expect(late.payout!.state).toBe("review");
    const b = await sent();
    await recordProviderReport(b.store, result(0, { TransactionAmount: 18450, TransactionReceipt: "SBX8419K2Q" }), "result", NOW);
    await toStatus(b.store);
    await recordStatusResult(b.store, status("q-1", DONE), NOW);
    expect((await recordProviderReport(b.store, result(0, { TransactionReceipt: "OTHER" }), "result", NOW)).payout!.state).toBe("review");
    expect((await recordProviderReport(b.store, result(0, {}), "result", NOW)).payout!.state).toBe("review");
  });

  it("leaves terminal non-confirmed payouts alone on late reports", async () => {
    const { store } = await sent({ kind: "refused", httpStatus: 400, message: "bad" });
    const r = await recordProviderReport(store, result(0, {}), "result", NOW);
    expect(r).toMatchObject({ needsStatusQuery: false });
    expect(r.payout!.state).toBe("refused");
  });

  it("keeps a callback transaction ID but requires independent status receipt evidence", async () => {
    const { store } = await sent();
    const raw = parseResultCallback({ Result: { ResultCode: 0, OriginatorConversationID: INS.key, TransactionID: "TXID123" } })!;
    expect((await recordProviderReport(store, raw, "result", NOW)).payout!.reported!.receipt).toBe("TXID123");
    await toStatus(store);
    const bare = parseResultCallback({ Result: { ResultCode: 0, OriginatorConversationID: "q-1", ResultParameters: { ResultParameter: [{ Key: "TransactionStatus", Value: "Completed" }, { Key: "Amount", Value: "18450" }] } } })!;
    const done = await recordStatusResult(store, bare, NOW);
    expect(done!.state).toBe("review");
    expect(done!.events.at(-1)!.action).toBe("missing_evidence");
    expect(store.postings).toHaveLength(0);
    const b = await sent();
    const bare2 = parseResultCallback({ Result: { ResultCode: 0, OriginatorConversationID: INS.key } })!;
    expect((await recordProviderReport(b.store, bare2, "result", NOW)).payout!.events.at(-1)!.detail).toBe("Provider reported success. Unverified until the status check.");
  });

  it("handles a success report with no amount, and lists only open states", async () => {
    const { store } = await sent();
    const r = await recordProviderReport(store, result(0, { TransactionReceipt: "R9", TransactionAmount: "x" }), "result", NOW);
    expect(r.payout!.reported).toMatchObject({ amountCents: undefined, receipt: "R9" });
    const all: Payout[] = await store.list(["confirmed"]);
    expect(all).toEqual([]);
  });
});

describe("crash between the ledger write and the state change", () => {
  it("an interrupted ledger write leaves the payout unconfirmed, and the replayed status result confirms it with one balanced pair", async () => {
    const { store } = await sent();
    await toStatus(store);
    const post = store.settle.bind(store);
    store.settle = async () => {
      throw new Error("synthetic write interruption");
    };
    await expect(recordStatusResult(store, status("q-1", DONE), NOW)).rejects.toThrow("synthetic write interruption");
    expect((await store.get(INS.key))!.state).not.toBe("confirmed");
    store.settle = post;
    const replay = await recordStatusResult(store, status("q-1", DONE), NOW + 1);
    expect(replay!.state).toBe("confirmed");
    expect(store.postings).toHaveLength(2);
    expect(store.postings.reduce((sum, e) => sum + e.deltaCents, 0)).toBe(0);
  });

  it("a confirmed payout whose postings are missing is repaired by a replayed status result, and never double-posted", async () => {
    const { store } = await sent();
    await toStatus(store);
    await recordStatusResult(store, status("q-1", DONE), NOW);
    store.postings.length = 0; // simulate a store that lost the entries after confirmation
    const again = await recordStatusResult(store, status("q-1", DONE), NOW + 1);
    expect(again!.state).toBe("confirmed");
    expect(store.postings).toHaveLength(2);
    await recordStatusResult(store, status("q-1", DONE), NOW + 2);
    expect(store.postings).toHaveLength(2);
  });

  it("a replayed status result for a failed payout changes nothing and posts nothing", async () => {
    const { store } = await sent();
    await recordProviderReport(store, result(2001, {}), "result", NOW);
    await toStatus(store);
    const failed = await recordStatusResult(store, status("q-1", { TransactionStatus: "Failed" }), NOW);
    expect(failed!.state).toBe("failed");
    const replay = await recordStatusResult(store, status("q-1", DONE), NOW + 1);
    expect(replay!.state).toBe("failed");
    expect(store.postings).toHaveLength(0);
  });
});

describe("withConflictRetry", () => {
  it("retries a step that lost a race, gives up after the limit, and never retries other errors", async () => {
    const { withConflictRetry, PayoutConflictError } = await import("@/lib/payouts/service");
    let n = 0;
    expect(await withConflictRetry(async () => (++n < 3 ? Promise.reject(new PayoutConflictError("race")) : "ok"))).toBe("ok");
    expect(n).toBe(3);
    n = 0;
    await expect(withConflictRetry(async () => { n++; throw new PayoutConflictError("race"); }, 2)).rejects.toThrow("race");
    expect(n).toBe(2);
    n = 0;
    await expect(withConflictRetry(async () => { n++; throw new Error("db down"); })).rejects.toThrow("db down");
    expect(n).toBe(1);
  });
});

describe("atomic settlement (memory store)", () => {
  it("refuses a stale or wrong-state settlement and a replay with another receipt", async () => {
    const { store } = await sent();
    const asked = await toStatus(store);
    const { PayoutConflictError } = await import("@/lib/payouts/service");
    await expect(store.settle({ ...asked, version: asked.version - 1 }, "SBX8419K2Q", NOW)).rejects.toThrow(PayoutConflictError); // stale version
    const done = (await recordStatusResult(store, status("q-1", DONE), NOW))!;
    expect(done.state).toBe("confirmed");
    await expect(store.settle(done, "SBXOTHER00", NOW)).rejects.toThrow(/Stale settlement/); // confirmed under another receipt
    expect(store.postings).toHaveLength(2);
  });

  it("refuses to settle over partial or altered ledger entries; a person must reconcile them", async () => {
    for (const damage of ["partial", "altered"] as const) {
      const { store } = await sent();
      await toStatus(store);
      const done = (await recordStatusResult(store, status("q-1", DONE), NOW))!;
      if (damage === "partial") store.postings.pop();
      else store.postings[0]!.deltaCents -= 100;
      await expect(store.settle(done, "SBX8419K2Q", NOW + 1)).rejects.toThrow(/Ledger mismatch/);
    }
  });

  it("an exact replay restores a missing pair; a contradicting one goes to review, never dropped", async () => {
    const { store } = await sent();
    await toStatus(store);
    await recordStatusResult(store, status("q-1", DONE), NOW);
    store.postings.length = 0; // a pair lost after confirmation
    expect((await recordStatusResult(store, status("q-1", DONE), NOW + 1))!.state).toBe("confirmed");
    expect(store.postings.reduce((s, e) => s + e.deltaCents, 0)).toBe(0);
    expect(store.postings).toHaveLength(2);
    const later = await recordStatusResult(store, status("q-1", { ...DONE, Amount: "18451" }), NOW + 2);
    expect(later!.state).toBe("review");
    expect(later!.events.at(-1)!.action).toBe("contradicting_status");
    expect(store.postings).toHaveLength(2); // the money record is untouched
  });

  it("treats fractional or oddly written amounts as not matching", async () => {
    for (const Amount of ["18450.5", "18,450", " 18450", "1.845e4"]) {
      const { store } = await sent();
      await toStatus(store);
      expect((await recordStatusResult(store, status("q-1", { ...DONE, Amount }), NOW))!.state).toBe("review");
      expect(store.postings).toHaveLength(0);
    }
  });
});

describe("uniqueness guards (memory store, mirroring the database's unique columns)", () => {
  it("refuses a status query or receipt already owned by another payout", async () => {
    const { store } = await sent();
    await toStatus(store, "q-shared");
    const other = { ...INS, key: "payout-UR-8420-a", msisdn: "254712345420" };
    await preparePayout(store, "UR-8420", other, NOW);
    const o = await sendPayout(store, other.key, async () => accepted, NOW);
    expect(await store.update(other.key, o.version, { ...o, version: o.version + 1, statusQueryId: "q-shared" })).toBeUndefined();
    await recordStatusResult(store, status("q-shared", DONE), NOW); // first payout takes receipt SBX8419K2Q
    const asked = await recordStatusRequested(store, other.key, "q-other", NOW);
    const { PayoutConflictError } = await import("@/lib/payouts/service");
    await expect(store.settle(asked, "SBX8419K2Q", NOW)).rejects.toThrow(PayoutConflictError);
  });
});

describe("payout amount limits", () => {
  it("refuses zero, cents and anything above M-PESA's KSh 250,000 per transaction, before saving", async () => {
    const store = new MemoryPayoutStore();
    for (const amountCents of [0, -100, 18_450_50, 250_001_00, 1.5])
      await expect(preparePayout(store, "UR-8419", { ...INS, amountCents }, NOW)).rejects.toThrow(RangeError);
    expect(await store.get(INS.key)).toBeUndefined();
    expect((await preparePayout(store, "UR-8419", { ...INS, amountCents: 250_000_00 }, NOW)).amountCents).toBe(250_000_00);
  });
});
