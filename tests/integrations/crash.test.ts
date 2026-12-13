/**
 * Crash at every step.
 *
 * Runs the whole payout flow (save the instruction, send, provider callback, status request, status answer)
 * and kills the "process" at every single store operation, both before the write lands and right after it
 * lands. Then a fresh process restarts and recovers using only the reconciler and the provider's status
 * answers (lost callbacks are never redelivered). A second sweep also crashes the recovery pass itself at
 * every point. After recovery the money rules must hold:
 *
 *  - the provider was asked to send at most once;
 *  - the ledger always sums to zero and has either no entries or exactly one balanced pair;
 *  - "confirmed" happens if and only if the provider really paid, and always comes with its pair;
 *  - an unpaid payout never gets ledger entries;
 *  - every payout ends in a terminal state (nothing is stranded).
 */
import { describe, expect, it } from "vitest";
import type { PayoutInstruction, ProviderResult, SubmitOutcome } from "@/lib/integrations/daraja";
import { parseResultCallback } from "@/lib/integrations/daraja";
import {
  isTerminal,
  MemoryPayoutStore,
  type Payout,
  type PayoutState,
  type PayoutStore,
  preparePayout,
  reconcilePayouts,
  recordProviderReport,
  recordStatusRequested,
  recordStatusResult,
  sendPayout,
} from "@/lib/payouts/service";
import { b2cResult } from "./fakes";

const INS: PayoutInstruction = { key: "payout-UR-8419-crash", amountCents: 13_950_00, msisdn: "254712345412", remarks: "Estate payout" };
const T0 = Date.UTC(2026, 11, 14, 9);
const MIN = 60_000;

class Crash extends Error {}

/** Wraps a durable store; throws at one chosen operation, before or after it takes effect. */
class CrashingStore implements PayoutStore {
  calls = 0;
  constructor(
    private inner: PayoutStore,
    private crashAt: number,
    private mode: "before" | "after",
  ) {}
  private async op<T>(f: () => Promise<T>): Promise<T> {
    const i = this.calls++;
    if (i === this.crashAt && this.mode === "before") throw new Crash(`crash before op ${i}`);
    const r = await f();
    if (i === this.crashAt && this.mode === "after") throw new Crash(`crash after op ${i}`);
    return r;
  }
  get = (k: string) => this.op(() => this.inner.get(k));
  getByStatusQuery = (q: string) => this.op(() => this.inner.getByStatusQuery(q));
  create = (p: Payout) => this.op(() => this.inner.create(p));
  update = (k: string, v: number, n: Payout) => this.op(() => this.inner.update(k, v, n));
  settle = (p: Payout, r: string, at: number) => this.op(() => this.inner.settle(p, r, at));
  list = (s: PayoutState[]) => this.op(() => this.inner.list(s));
}

/** The provider's side of the world: what it actually did, and truthful status answers. */
class Provider {
  sends = 0;
  paid = false;
  private queries = new Map<string, string>();
  pending: string[] = [];
  private n = 0;
  send = async (ins: PayoutInstruction): Promise<SubmitOutcome> => {
    this.sends++;
    this.paid = true;
    return { kind: "accepted", conversationId: "AG_crash", originatorConversationId: ins.key };
  };
  requestStatus = async (p: Payout) => {
    const queryId = `q-${++this.n}`;
    this.queries.set(queryId, p.key);
    this.pending.push(queryId);
    return { kind: "requested" as const, queryId };
  };
  answer(queryId: string): ProviderResult {
    const params: Record<string, string> = this.paid ? { TransactionStatus: "Completed", Amount: "13950", ReceiptNo: "SBXCRASH01" } : { TransactionStatus: "Failed" };
    return parseResultCallback(b2cResult(queryId, 0, params))!;
  }
  callback(): ProviderResult {
    return parseResultCallback(b2cResult(INS.key, 0, { TransactionReceipt: "SBXCRASH01", TransactionAmount: 13950 }))!;
  }
}

/** The normal flow in one process. Any Crash ends the process. */
async function happyPath(store: PayoutStore, provider: Provider): Promise<void> {
  await preparePayout(store, "UR-8419", INS, T0);
  await sendPayout(store, INS.key, provider.send, T0);
  const r = await recordProviderReport(store, provider.callback(), "result", T0 + 1_000);
  if (r.needsStatusQuery) {
    const q = await provider.requestStatus(r.payout!);
    await recordStatusRequested(store, INS.key, q.queryId, T0 + 2_000);
    provider.pending = provider.pending.filter((x) => x !== q.queryId);
    await recordStatusResult(store, provider.answer(q.queryId), T0 + 3_000);
  }
}

/** A restarted process: reconcile, deliver whatever status answers come back, repeat. */
async function recover(store: PayoutStore, durable: PayoutStore, provider: Provider): Promise<void> {
  let now = T0 + 15 * MIN;
  for (let round = 0; round < 6; round++, now += 15 * MIN) {
    const s = round === 0 ? store : durable; // only the first recovery pass can be crashed
    try {
      await reconcilePayouts(s, provider, now);
      for (const q of provider.pending.splice(0)) await recordStatusResult(s, provider.answer(q), now + 1_000);
    } catch (e) {
      if (!(e instanceof Crash)) throw e;
    }
  }
}

function invariants(durable: MemoryPayoutStore, payout: Payout | undefined, provider: Provider, label: string) {
  const sum = durable.postings.reduce((a, e) => a + e.deltaCents, 0);
  expect(provider.sends, `${label}: sends`).toBeLessThanOrEqual(1);
  expect(sum, `${label}: ledger sum`).toBe(0);
  expect([0, 2], `${label}: posting count`).toContain(durable.postings.length);
  if (!payout) {
    expect(provider.sends, `${label}: nothing saved, nothing sent`).toBe(0);
    return;
  }
  expect(isTerminal(payout.state), `${label}: stranded in ${payout.state}`).toBe(true);
  if (provider.paid) {
    expect(payout.state, `${label}: paid but ${payout.state}`).toBe("confirmed");
    expect(durable.postings, `${label}: confirmed needs its pair`).toHaveLength(2);
  } else {
    expect(payout.state, `${label}: unpaid must not be confirmed`).not.toBe("confirmed");
    expect(durable.postings, `${label}: unpaid has no entries`).toHaveLength(0);
  }
}

/** How many store operations the clean happy path performs. */
async function countOps(): Promise<number> {
  const store = new CrashingStore(new MemoryPayoutStore(), -1, "before");
  await happyPath(store, new Provider());
  return store.calls;
}

describe("crash at every step of a payout", () => {
  it("recovers correctly from a crash before or after every store operation", async () => {
    const ops = await countOps();
    expect(ops).toBe(10); // prepare, send (3), callback (2), status request (2), answer (2): settle is one atomic write
    let runs = 0;
    for (const mode of ["before", "after"] as const) {
      for (let k = 0; k < ops; k++) {
        const durable = new MemoryPayoutStore();
        const provider = new Provider();
        try {
          await happyPath(new CrashingStore(durable, k, mode), provider);
        } catch (e) {
          if (!(e instanceof Crash)) throw e;
          provider.pending = []; // the process died: answers it was waiting for are lost with it
        }
        await recover(durable, durable, provider);
        invariants(durable, await durable.get(INS.key), provider, `${mode} op ${k}`);
        runs++;
      }
    }
    expect(runs).toBe(ops * 2);
  });

  it("also recovers when the first recovery pass crashes, at every pair of crash points", async () => {
    const ops = await countOps();
    let runs = 0;
    for (const mode of ["before", "after"] as const) {
      for (let k = 0; k < ops; k++) {
        for (let j = 0; j < 12; j++) {
          const durable = new MemoryPayoutStore();
          const provider = new Provider();
          try {
            await happyPath(new CrashingStore(durable, k, mode), provider);
          } catch (e) {
            if (!(e instanceof Crash)) throw e;
            provider.pending = [];
          }
          await recover(new CrashingStore(durable, j, mode), durable, provider);
          invariants(durable, await durable.get(INS.key), provider, `${mode} op ${k}, recovery op ${j}`);
          runs++;
        }
      }
    }
    expect(runs).toBe(ops * 2 * 12);
  });

  it("the reconciler re-asks an unanswered status check after the retry window, and never resends", async () => {
    const durable = new MemoryPayoutStore();
    const provider = new Provider();
    await preparePayout(durable, "UR-8419", INS, T0);
    await sendPayout(durable, INS.key, provider.send, T0);
    const first = await reconcilePayouts(durable, provider, T0 + 6 * MIN);
    expect(first.map((d) => d.outcome)).toEqual(["status_requested"]);
    provider.pending = []; // that answer is lost
    expect(await reconcilePayouts(durable, provider, T0 + 8 * MIN)).toEqual([]); // inside the retry window
    const again = await reconcilePayouts(durable, provider, T0 + 17 * MIN);
    expect(again.map((d) => d.outcome)).toEqual(["status_retried"]);
    for (const q of provider.pending.splice(0)) await recordStatusResult(durable, provider.answer(q), T0 + 18 * MIN);
    expect((await durable.get(INS.key))!.state).toBe("confirmed");
    expect(provider.sends).toBe(1);
  });

  it("the reconciler leaves fresh payouts alone and reports a failed status request", async () => {
    const durable = new MemoryPayoutStore();
    const provider = new Provider();
    await preparePayout(durable, "UR-8419", INS, T0);
    expect(await reconcilePayouts(durable, provider, T0 + 10_000)).toEqual([]); // too fresh to dispatch
    await sendPayout(durable, INS.key, provider.send, T0);
    expect(await reconcilePayouts(durable, provider, T0 + MIN)).toEqual([]); // too fresh for a status check
    const failing = { ...provider, send: provider.send, requestStatus: async () => ({ kind: "failed" as const, reason: "timeout" }) };
    expect(await reconcilePayouts(durable, failing, T0 + 6 * MIN)).toEqual([{ key: INS.key, outcome: "timeout" }]);
  });
});
