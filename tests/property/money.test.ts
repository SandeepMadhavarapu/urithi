/**
 * Property-based tests (fast-check): instead of a handful of examples, each rule is checked against
 * thousands of generated inputs, and any failure is shrunk to the smallest input that breaks it.
 *
 *  1. Money crosses the provider boundary without drift: cents -> shillings -> cents is exact.
 *  2. Phone numbers: every accepted spelling normalises to one canonical form; it is idempotent.
 *  3. The payout state machine, driven by random sequences of provider behaviour (duplicates,
 *     reorderings, failures, timeouts, lost answers, wrong amounts), never breaks the money rules.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toMsisdn254 } from "@/lib/integrations/core";
import { buildB2CRequest, type DarajaConfig, parseResultCallback, type PayoutInstruction, readStatusResult, type SubmitOutcome } from "@/lib/integrations/daraja";
import {
  MemoryPayoutStore,
  PayoutConflictError,
  preparePayout,
  reconcilePayouts,
  recordProviderReport,
  recordStatusRequested,
  recordStatusResult,
  sendPayout,
} from "@/lib/payouts/service";
import { b2cResult } from "../integrations/fakes";

const RUNS = Number(process.env.FC_RUNS ?? 2000);
const CFG = {
  env: "sandbox",
  consumerKey: "k",
  consumerSecret: "s",
  shortcode: "600989",
  initiatorName: "testapi",
  securityCredential: "cred",
  callbackBaseUrl: "https://urithi.example",
  callbackSecret: "0123456789abcdef0123456789abcdef",
} as DarajaConfig;

describe("money at the provider boundary", () => {
  // M-PESA B2C moves whole shillings, from KSh 10 up to KSh 250,000 per transaction.
  const shillings = fc.integer({ min: 10, max: 250_000 });

  it("cents -> request Amount -> provider's reported Amount -> cents is exact", () => {
    fc.assert(
      fc.property(shillings, fc.constantFrom("int", "2dp", "string"), (ksh, style) => {
        const cents = ksh * 100;
        const req = buildB2CRequest(CFG, { key: "payout-prop-0001", amountCents: cents, msisdn: "0712345678", remarks: "r" });
        expect(Number.isInteger(req.Amount)).toBe(true);
        expect(req.Amount * 100).toBe(cents);
        const reported = style === "int" ? req.Amount : style === "2dp" ? req.Amount.toFixed(2) : String(req.Amount);
        const back = readStatusResult(parseResultCallback(b2cResult("q", 0, { TransactionStatus: "Completed", Amount: reported }))!);
        expect(back.amountCents).toBe(cents);
      }),
      { numRuns: RUNS },
    );
  });

  it("refuses any amount that is not a positive whole number of shillings, rather than rounding it", () => {
    const bad = fc.oneof(
      fc.integer({ min: 1, max: 25_000_000 }).filter((c) => c % 100 !== 0),
      fc.integer({ min: -25_000_000, max: 0 }),
      fc.double({ noInteger: true, noNaN: true, min: -1e9, max: 1e9 }),
      fc.constantFrom(Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 2),
    );
    fc.assert(
      fc.property(bad, (amountCents) => {
        expect(() => buildB2CRequest(CFG, { key: "payout-prop-0002", amountCents, msisdn: "0712345678", remarks: "r" })).toThrow();
      }),
      { numRuns: RUNS },
    );
  });
});

describe("phone numbers", () => {
  const subscriber = fc.tuple(fc.constantFrom("7", "1"), fc.stringMatching(/^\d{8}$/)).map(([a, b]) => a + b);
  const spelling = (s: string) => fc.constantFrom(`0${s}`, `254${s}`, `+254${s}`, `+254 ${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6)}`, `0${s.slice(0, 3)}-${s.slice(3)}`, s);

  it("every accepted spelling of one number normalises to the same canonical form, idempotently", () => {
    fc.assert(
      fc.property(subscriber.chain((s) => fc.tuple(fc.constant(s), spelling(s))), ([s, written]) => {
        const canon = toMsisdn254(written);
        expect(canon).toBe(`254${s}`);
        expect(toMsisdn254(canon)).toBe(canon);
      }),
      { numRuns: RUNS },
    );
  });

  it("anything else is refused", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }).filter((x) => !/^(?:\+?254|0)?[17]\d{8}$/.test(x.replace(/[\s-]/g, ""))), (junk) => {
        expect(() => toMsisdn254(junk)).toThrow();
      }),
      { numRuns: RUNS },
    );
  });
});

/* ---------------- state machine under random provider behaviour ---------------- */

type Step =
  | { t: "send"; outcome: "accepted" | "refused" | "unknown" | "throw" }
  | { t: "callback"; ok: boolean; amountOff: boolean; via: "result" | "timeout" }
  | { t: "askStatus" }
  | { t: "answer"; pick: number; lie: "none" | "amount" | "receipt" }
  | { t: "reconcile"; minutes: number };

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ t: fc.constant("send" as const), outcome: fc.constantFrom("accepted" as const, "refused" as const, "unknown" as const, "throw" as const) }),
  fc.record({ t: fc.constant("callback" as const), ok: fc.boolean(), amountOff: fc.boolean(), via: fc.constantFrom("result" as const, "timeout" as const) }),
  fc.record({ t: fc.constant("askStatus" as const) }),
  fc.record({ t: fc.constant("answer" as const), pick: fc.nat(), lie: fc.constantFrom("none" as const, "none" as const, "amount" as const, "receipt" as const) }),
  fc.record({ t: fc.constant("reconcile" as const), minutes: fc.integer({ min: 1, max: 30 }) }),
);

const INS: PayoutInstruction = { key: "payout-UR-8419-prop", amountCents: 13_950_00, msisdn: "254712345412", remarks: "Estate payout" };

describe("payout state machine under random provider behaviour", () => {
  it("never sends twice, never unbalances the ledger, and confirms only money that really moved", async () => {
    const reached = new Set<string>();
    await fc.assert(
      fc.asyncProperty(fc.boolean(), fc.array(stepArb, { minLength: 1, maxLength: 25 }), async (providerPays, steps) => {
        const store = new MemoryPayoutStore();
        let now = Date.UTC(2026, 11, 14, 9);
        let sends = 0;
        let moved = false; // did money actually leave the business account?
        const queries: string[] = [];
        let q = 0;
        const send = (outcome: Step & { t: "send" }) => async (): Promise<SubmitOutcome> => {
          sends++;
          if (outcome.outcome === "refused") return { kind: "refused", httpStatus: 400, code: "401.002.01", message: "Bad request" };
          moved = providerPays; // accepted, unknown or a thrown connection error: the provider may still pay
          if (outcome.outcome === "throw") throw new Error("socket hang up");
          if (outcome.outcome === "unknown") return { kind: "unknown", reason: "timeout" };
          return { kind: "accepted", conversationId: "AG_prop", originatorConversationId: INS.key };
        };
        const requestStatus = async () => {
          const id = `q-${++q}`;
          queries.push(id);
          return { kind: "requested" as const, queryId: id };
        };
        const answer = (id: string, lie: "none" | "amount" | "receipt") => {
          const amount = lie === "amount" ? "13951" : "13950";
          const receipt = lie === "receipt" ? "SBXOTHER9" : "SBXPROP01";
          const params: Record<string, string> = moved ? { TransactionStatus: "Completed", Amount: amount, ReceiptNo: receipt } : { TransactionStatus: "Failed" };
          return parseResultCallback(b2cResult(id, 0, params))!;
        };

        await preparePayout(store, "UR-8419", INS, now);
        for (const s of steps) {
          now += 60_000;
          try {
            if (s.t === "send") await sendPayout(store, INS.key, send(s), now);
            else if (s.t === "callback") {
              const params: Record<string, string | number> = s.ok ? { TransactionReceipt: "SBXPROP01", TransactionAmount: s.amountOff ? 13951 : 13950 } : {};
              const r = await recordProviderReport(store, parseResultCallback(b2cResult(INS.key, s.ok ? 0 : 2001, params))!, s.via, now);
              if (r.needsStatusQuery) await recordStatusRequested(store, INS.key, (await requestStatus()).queryId, now);
            } else if (s.t === "askStatus") {
              const p = (await store.get(INS.key))!;
              if (p.state !== "prepared") await recordStatusRequested(store, INS.key, (await requestStatus()).queryId, now);
            } else if (s.t === "answer") {
              if (queries.length) {
                const prior = (await store.get(INS.key))!;
                const after = (await recordStatusResult(store, answer(queries[s.pick % queries.length]!, s.lie), now))?.state;
                // A status answer must never confirm a payout when its amount differs from the instruction, or its
                // receipt differs from one the provider already reported. (With no earlier receipt there is nothing to contradict.)
                const contradicts = s.lie === "amount" || (s.lie === "receipt" && prior.reported?.receipt !== undefined);
                if (prior.state !== "confirmed" && after === "confirmed") expect(contradicts).toBe(false);
              }
            } else {
              now += s.minutes * 60_000;
              await reconcilePayouts(store, { send: send({ t: "send", outcome: "accepted" }), requestStatus }, now);
            }
          } catch (e) {
            if (!(e instanceof PayoutConflictError)) throw e;
          }

          const p = (await store.get(INS.key))!;
          const sum = store.postings.reduce((a, e) => a + e.deltaCents, 0);
          expect(sends).toBeLessThanOrEqual(1);
          expect(sum).toBe(0);
          expect([0, 2]).toContain(store.postings.length);
          if (p.state === "confirmed") {
            expect(moved).toBe(true);
            expect(store.postings).toHaveLength(2);
          }
          if (store.postings.length) expect(moved).toBe(true);
          if (!moved) expect(p.state).not.toBe("confirmed");
          for (const e of store.postings) {
            expect(Number.isSafeInteger(e.deltaCents)).toBe(true);
            expect(e.account).not.toContain(INS.msisdn.slice(3)); // the append-only ledger never holds the phone number
          }
        }
        reached.add((await store.get(INS.key))!.state);
      }),
      { numRuns: RUNS * 5 },
    );
    // Not vacuous: random runs end in every kind of outcome, including real confirmations.
    for (const st of ["prepared", "submitted", "uncertain", "refused", "result_reported", "confirmed", "failed", "review"]) expect(reached).toContain(st);
  });
});
