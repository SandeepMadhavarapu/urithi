/**
 * Payout service: turns an approved instruction into money that has provably arrived.
 *
 * Rules (see docs/INTEGRATIONS.md):
 *  1. An instruction is written to the store BEFORE anything is sent (outbox).
 *  2. It is sent at most once, by a compare-and-set from "prepared" to "sending".
 *     If the process dies mid-send the payout stays "sending" and becomes uncertain;
 *     nobody resends it automatically, ever.
 *  3. A provider callback is a claim, not proof (Daraja callbacks are unsigned).
 *     Every callback moves the payout to "result_reported" and triggers a status query.
 *  4. Only a status query that says Completed, for the same amount and our key, confirms it.
 *     Confirmation writes exactly one pair of ledger entries.
 *  5. Anything contradictory goes to "review" for a person. Review is terminal here.
 *
 * Money is integer cents throughout.
 */
import type { PayoutInstruction, ProviderResult, SubmitOutcome } from "@/lib/integrations/daraja";
import { readStatusResult } from "@/lib/integrations/daraja";

export type PayoutState = "prepared" | "sending" | "submitted" | "uncertain" | "refused" | "result_reported" | "confirmed" | "failed" | "review";

export type PayoutEvent = { at: number; action: string; detail: string };

export type Payout = {
  key: string;
  claimId: string;
  amountCents: number;
  msisdn: string;
  remarks: string;
  state: PayoutState;
  version: number;
  conversationId?: string;
  statusQueryId?: string;
  reported?: { resultCode: number; receipt?: string; amountCents?: number; via: "result" | "timeout" };
  receipt?: string;
  events: PayoutEvent[];
};

export type Posting = { key: string; account: string; deltaCents: number };

/** Persistence port. The Postgres version is supabase/migrations/20261212000001_payouts.sql. */
export interface PayoutStore {
  get(key: string): Promise<Payout | undefined>;
  getByStatusQuery(queryId: string): Promise<Payout | undefined>;
  /** Insert; returns false if the key already exists. */
  create(p: Payout): Promise<boolean>;
  /** Compare-and-set on version. Returns the new record, or undefined if someone else changed it. */
  update(key: string, expectedVersion: number, next: Payout): Promise<Payout | undefined>;
  /** Insert ledger entries once per key; returns false if they already exist. */
  post(entries: Posting[]): Promise<boolean>;
  list(states: PayoutState[]): Promise<Payout[]>;
}

export class PayoutConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PayoutConflictError";
  }
}

const TERMINAL: PayoutState[] = ["confirmed", "failed", "refused", "review"];
/**
 * Run an idempotent payout step, re-reading and retrying when it loses a compare-and-set race to a
 * concurrent copy of itself (Daraja delivers callbacks more than once, sometimes at the same moment).
 * Every step re-reads the payout, so a retry sees what the winner did and usually has nothing left to do.
 */
export async function withConflictRetry<T>(step: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await step();
    } catch (e) {
      if (!(e instanceof PayoutConflictError) || i >= attempts) throw e;
    }
  }
}

export const isTerminal = (s: PayoutState) => TERMINAL.includes(s);

function step(p: Payout, state: PayoutState, at: number, action: string, detail: string, patch: Partial<Payout> = {}): Payout {
  return { ...p, ...patch, state, version: p.version + 1, events: [...p.events, { at, action, detail }] };
}

async function cas(store: PayoutStore, p: Payout, next: Payout): Promise<Payout> {
  const saved = await store.update(p.key, p.version, next);
  if (!saved) throw new PayoutConflictError(`Payout ${p.key} changed while it was being updated; reload and retry`);
  return saved;
}

/** Step 1: record the instruction. Idempotent for the same instruction; refuses a different one under the same key. */
export async function preparePayout(store: PayoutStore, claimId: string, ins: PayoutInstruction, now: number): Promise<Payout> {
  const fresh: Payout = { key: ins.key, claimId, amountCents: ins.amountCents, msisdn: ins.msisdn, remarks: ins.remarks, state: "prepared", version: 1, events: [{ at: now, action: "prepared", detail: `KSh ${ins.amountCents / 100} to the claimant's registered number` }] };
  if (await store.create(fresh)) return fresh;
  const existing = (await store.get(ins.key))!;
  if (existing.claimId !== claimId || existing.amountCents !== ins.amountCents || existing.msisdn !== ins.msisdn) {
    throw new PayoutConflictError(`Key ${ins.key} already belongs to a different instruction`);
  }
  return existing;
}

/** Step 2: send once. `send` is the provider call (submitB2C bound to config). */
export async function sendPayout(store: PayoutStore, key: string, send: (ins: PayoutInstruction) => Promise<SubmitOutcome>, now: number): Promise<Payout> {
  const p = await store.get(key);
  if (!p) throw new PayoutConflictError(`No payout ${key}`);
  if (p.state !== "prepared") return p; // already sent, or being sent: never again
  const sending = await cas(store, p, step(p, "sending", now, "sending", "Instruction handed to the provider"));
  let out: SubmitOutcome;
  try {
    out = await send({ key: p.key, amountCents: p.amountCents, msisdn: p.msisdn, remarks: p.remarks });
  } catch (e) {
    out = { kind: "unknown", reason: e instanceof Error ? e.message : "Send failed" };
  }
  if (out.kind === "accepted") return cas(store, sending, step(sending, "submitted", now, "accepted", "Provider queued the payment", { conversationId: out.conversationId }));
  if (out.kind === "refused") return cas(store, sending, step(sending, "refused", now, "refused", `Provider refused before sending (${out.code ?? out.httpStatus}): ${out.message}`));
  return cas(store, sending, step(sending, "uncertain", now, "uncertain", `Outcome unknown: ${out.reason}. Not resent; checking status.`));
}

/** Step 3: a B2C result or queue-timeout callback arrived. Never confirms; asks for a status check. */
export async function recordProviderReport(store: PayoutStore, r: ProviderResult, via: "result" | "timeout", now: number): Promise<{ payout?: Payout; needsStatusQuery: boolean }> {
  const p = await store.get(r.originatorConversationId);
  if (!p) return { needsStatusQuery: false };
  if (isTerminal(p.state)) {
    // A repeat of what we already know is harmless. A different story after the fact needs a person.
    const contradicts = p.state === "confirmed" ? r.resultCode !== 0 || (r.params.TransactionReceipt !== undefined && r.params.TransactionReceipt !== p.receipt) : false;
    if (!contradicts) return { payout: p, needsStatusQuery: false };
    return { payout: await cas(store, p, step(p, "review", now, "contradicting_report", "A later provider report disagrees with the confirmed payment")), needsStatusQuery: false };
  }
  if (p.state === "result_reported") return { payout: p, needsStatusQuery: !p.statusQueryId };
  const amount = r.params.TransactionAmount === undefined ? undefined : Math.round(Number(r.params.TransactionAmount) * 100);
  const success = via === "result" && r.resultCode === 0;
  // A receipt only means something on a success report; failures and timeouts carry none we trust.
  const reported = { resultCode: via === "timeout" ? -1 : r.resultCode, receipt: success ? (r.params.TransactionReceipt ?? r.transactionId) : undefined, amountCents: Number.isFinite(amount) ? amount : undefined, via };
  if (success && reported.amountCents !== undefined && reported.amountCents !== p.amountCents) {
    return { payout: await cas(store, p, step(p, "review", now, "amount_mismatch", `Provider reported ${reported.amountCents} cents, instruction was ${p.amountCents}`, { reported })), needsStatusQuery: false };
  }
  const detail = via === "timeout" ? "Provider queue timed out; outcome to be confirmed" : success ? `Provider reported success ${reported.receipt ?? ""}`.trim() : `Provider reported failure ${r.resultCode}: ${r.resultDesc}`;
  return { payout: await cas(store, p, step(p, "result_reported", now, "reported", `${detail}. Unverified until the status check.`, { reported })), needsStatusQuery: true };
}

/** Remember which status query belongs to which payout. */
export async function recordStatusRequested(store: PayoutStore, key: string, queryId: string, now: number): Promise<Payout> {
  const p = (await store.get(key))!;
  return cas(store, p, step(p, p.state, now, "status_requested", "Asked the provider for the transaction status", { statusQueryId: queryId }));
}

/** Step 4: the status query answered. This is the only path to "confirmed". */
/** The two ledger entries for a confirmed payout. Safe to repeat: the store keeps one pair per key. */
async function postFor(store: PayoutStore, p: Payout): Promise<void> {
  await store.post([
    { key: p.key, account: `estate:${p.claimId}`, deltaCents: -p.amountCents },
    { key: p.key, account: `beneficiary:${p.msisdn}`, deltaCents: p.amountCents },
  ]);
}

export async function recordStatusResult(store: PayoutStore, r: ProviderResult, now: number): Promise<Payout | undefined> {
  const p = await store.getByStatusQuery(r.originatorConversationId);
  if (!p) return p;
  // A replayed result for a confirmed payout re-applies its ledger entries, which repairs a crash between the two writes.
  if (p.state === "confirmed") {
    await postFor(store, p);
    return p;
  }
  if (isTerminal(p.state)) return p;
  const s = readStatusResult(r);
  const reportedReceipt = p.reported?.receipt;
  if (s.completed) {
    const sameAmount = s.amountCents === p.amountCents;
    const sameReceipt = !reportedReceipt || !s.receipt || reportedReceipt === s.receipt;
    if (!sameAmount || !sameReceipt) {
      return cas(store, p, step(p, "review", now, "status_mismatch", "Status check found a completed payment that does not match this instruction"));
    }
    if (p.reported && p.reported.resultCode !== 0 && p.reported.via === "result") {
      return cas(store, p, step(p, "review", now, "contradiction", "Provider first reported failure, status check says completed"));
    }
    // Ledger first, then the state change: an interruption between them leaves the payout unconfirmed, and the
    // next status result posts nothing new (same key) and confirms it. Confirmed always means balanced postings.
    await postFor(store, p);
    return cas(store, p, step(p, "confirmed", now, "confirmed", `Paid. Receipt ${s.receipt ?? "on file"}`, { receipt: s.receipt }));
  }
  if (p.reported && p.reported.via === "result" && p.reported.resultCode !== 0) {
    return cas(store, p, step(p, "failed", now, "failed", `Not paid. Provider report and status check agree (${p.reported.resultCode}). A new instruction needs fresh approval.`));
  }
  return cas(store, p, step(p, "review", now, "unresolved", "Status check did not confirm a completed payment. A person must check before anything else is sent."));
}

/** When this payout last changed, or last asked for a status check. */
const lastAt = (p: Payout, action?: string) => (action ? p.events.filter((e) => e.action === action) : p.events).at(-1)!.at;

/**
 * What the reconciler should look at: sent-but-unknown payouts. Without `now`, those with no status query yet.
 * With `now`, also those whose status query went unanswered for `retryAfterMs` (a lost answer must not strand a
 * payout; asking again is harmless because a status query moves no money).
 */
export async function payoutsNeedingStatus(store: PayoutStore, now?: number, retryAfterMs = 10 * 60_000): Promise<Payout[]> {
  const open = await store.list(["sending", "submitted", "uncertain", "result_reported"]);
  if (now === undefined) return open.filter((p) => !p.statusQueryId);
  return open.filter((p) => !p.statusQueryId || now - lastAt(p, "status_requested") >= retryAfterMs);
}

export type ReconcileDeps = {
  /** The provider send, exactly as given to sendPayout. */
  send: (ins: PayoutInstruction) => Promise<SubmitOutcome>;
  /** Ask the provider for the status of a payout; returns the query id its answer will carry. */
  requestStatus: (p: Payout) => Promise<{ kind: "requested"; queryId: string } | { kind: "failed"; reason: string }>;
};

export type ReconcileOptions = { dispatchAfterMs?: number; statusAfterMs?: number; retryAfterMs?: number };

/**
 * One reconciliation pass, run on a schedule and after every restart. It never resends money:
 *  - a "prepared" payout older than dispatchAfterMs was saved but never handed over (a crash right after the
 *    outbox write); sending it now is its first and only send, guarded by the same compare-and-set;
 *  - a payout whose outcome is unknown gets a status check: at once if it is uncertain or reported, after
 *    statusAfterMs if it is still waiting for its callback; an unanswered check is repeated after retryAfterMs.
 */
export async function reconcilePayouts(store: PayoutStore, deps: ReconcileDeps, now: number, opts: ReconcileOptions = {}) {
  const dispatchAfter = opts.dispatchAfterMs ?? 60_000;
  const statusAfter = opts.statusAfterMs ?? 5 * 60_000;
  const done: { key: string; outcome: string }[] = [];
  for (const p of await store.list(["prepared"])) {
    if (now - lastAt(p) < dispatchAfter) continue;
    const sent = await sendPayout(store, p.key, deps.send, now);
    done.push({ key: p.key, outcome: `dispatched:${sent.state}` });
  }
  for (const p of await payoutsNeedingStatus(store, now, opts.retryAfterMs)) {
    // A queued payout gets time for its callback to arrive; an uncertain or reported one is checked at once.
    const waitsForCallback = p.state === "submitted" || p.state === "sending";
    if (!p.statusQueryId && waitsForCallback && now - lastAt(p) < statusAfter) continue;
    const q = await deps.requestStatus(p);
    if (q.kind === "requested") {
      await recordStatusRequested(store, p.key, q.queryId, now);
      done.push({ key: p.key, outcome: p.statusQueryId ? "status_retried" : "status_requested" });
    } else {
      done.push({ key: p.key, outcome: q.reason });
    }
  }
  return done;
}

/** In-memory store for tests and the local demo. Not durable. */
export class MemoryPayoutStore implements PayoutStore {
  private rows = new Map<string, Payout>();
  readonly postings: Posting[] = [];
  async get(key: string) {
    return this.rows.get(key);
  }
  async getByStatusQuery(queryId: string) {
    return [...this.rows.values()].find((p) => p.statusQueryId === queryId);
  }
  async create(p: Payout) {
    if (this.rows.has(p.key)) return false;
    this.rows.set(p.key, p);
    return true;
  }
  async update(key: string, expectedVersion: number, next: Payout) {
    const cur = this.rows.get(key);
    if (!cur || cur.version !== expectedVersion || next.version !== expectedVersion + 1) return undefined;
    this.rows.set(key, next);
    return next;
  }
  async post(entries: Posting[]) {
    if (entries.some((e) => this.postings.some((x) => x.key === e.key && x.account === e.account))) return false;
    this.postings.push(...entries);
    return true;
  }
  async list(states: PayoutState[]) {
    return [...this.rows.values()].filter((p) => states.includes(p.state));
  }
}
