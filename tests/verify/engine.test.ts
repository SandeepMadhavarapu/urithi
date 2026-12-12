import { describe, expect, it } from "vitest";
import {
  approve,
  attachDeathRecord,
  attachIdentity,
  checkSimSwap,
  clearSignal,
  closeNoticeWindow,
  createPayoutInstruction,
  newClaim,
  openSignals,
  recordKinResponse,
  recordPayoutResult,
  retryPayout,
  riskScore,
  routeInPerson,
  submitClaim,
} from "@/lib/verify/engine";
import { sealAudit, verifyAudit } from "@/lib/verify/audit";
import { buildSeed, faceIndex } from "@/lib/verify/seed";
import { identityCheck, lookupDeathRecord, walletBalanceFor } from "@/lib/verify/simulated";
import { Claim, OBJECTION_WINDOW_MS, TransitionError } from "@/lib/verify/types";

const T0 = Date.UTC(2026, 11, 6, 7, 0, 0);
const DAY = 86_400_000;
const GRACE = { name: "Grace Wanjiku Kamau", nationalId: "28910455", msisdn: "0712345412" };
const KIN = [{ id: "k1", name: "Beatrice Mwangi", relationship: "Aunt", msisdn: "0714800819" }];

function verifiedDraft(faces = new Map<string, string>(), score = 97): Claim {
  let c = newClaim({ id: "UR-9001", now: T0, claimant: GRACE, relationship: "child", balanceBand: "up_to_30k" });
  c = attachDeathRecord(c, lookupDeathRecord("DR 0849 1204", "21489834", T0));
  c = attachIdentity(c, identityCheck("28910455", { faceHash: "face-test", score }, T0), faces);
  return c;
}

function submitted(balance = 18_450_00): Claim {
  return submitClaim(verifiedDraft(), { declarationAccepted: true, kin: KIN, walletBalanceCents: balance, now: T0 });
}

function inReview(): Claim {
  return closeNoticeWindow(submitted(), T0 + OBJECTION_WINDOW_MS);
}

function approved(): Claim {
  return approve(approve(inReview(), "staff:a", T0 + 8 * DAY), "staff:b", T0 + 8 * DAY);
}

describe("death record check (simulated registry)", () => {
  it("matches a known entry and normalises spaces", () => {
    expect(lookupDeathRecord("dr 0849 1204", "21489834", T0)).toMatchObject({ outcome: "matched", deceasedName: "Josephat Kamau Mwangi" });
  });
  it("flags an entry whose ID does not match", () => {
    const c = attachDeathRecord(newClaim({ id: "UR-9002", now: T0, claimant: GRACE, relationship: "child", balanceBand: "up_to_30k" }), lookupDeathRecord("DR08491204", "99999999", T0));
    expect(openSignals(c).map((s) => s.code)).toEqual(["RECORD_MISMATCH"]);
  });
  it("reports unknown entries as not found", () => {
    expect(lookupDeathRecord("DR00000000", "1", T0).outcome).toBe("not_found");
  });
});

describe("submission", () => {
  it("requires the declaration", () => {
    expect(() => submitClaim(verifiedDraft(), { declarationAccepted: false, kin: KIN, walletBalanceCents: 100, now: T0 })).toThrow(TransitionError);
  });
  it("requires a confirmed death record and ID", () => {
    const bare = newClaim({ id: "UR-9003", now: T0, claimant: GRACE, relationship: "child", balanceBand: "up_to_30k" });
    expect(() => submitClaim(bare, { declarationAccepted: true, kin: KIN, walletBalanceCents: 100, now: T0 })).toThrow(/death record/);
  });
  it("rejects a weak face match", () => {
    expect(() => submitClaim(verifiedDraft(new Map(), 60), { declarationAccepted: true, kin: KIN, walletBalanceCents: 100, now: T0 })).toThrow(/selfie/);
  });
  it("starts a 7-day family notice for small balances", () => {
    const c = submitted();
    expect(c.status).toBe("family_notice");
    expect(c.noticeEndsAt).toBe(T0 + OBJECTION_WINDOW_MS);
    expect(c.kin[0]!.response).toBe("pending");
  });
  it("routes balances above KSh 30,000 to a Help Point", () => {
    expect(submitted(30_000_01).status).toBe("routed_in_person");
    expect(submitted(30_000_00).status).toBe("family_notice");
  });
  it("never mutates the claim it was given", () => {
    const draft = verifiedDraft();
    const before = JSON.stringify(draft);
    submitClaim(draft, { declarationAccepted: true, kin: KIN, walletBalanceCents: 100, now: T0 });
    expect(JSON.stringify(draft)).toBe(before);
  });
});

describe("fraud signals", () => {
  it("flags a face already used on another claim and holds the claim", () => {
    const faces = new Map([["face-test", "UR-1234"]]);
    const c = submitClaim(verifiedDraft(faces), { declarationAccepted: true, kin: KIN, walletBalanceCents: 100, now: T0 });
    expect(c.status).toBe("on_hold");
    expect(openSignals(c)[0]!.code).toBe("FACE_REUSED");
  });
  it("refuses to clear a reused face online", () => {
    const faces = new Map([["face-test", "UR-1234"]]);
    const c = submitClaim(verifiedDraft(faces), { declarationAccepted: true, kin: KIN, walletBalanceCents: 100, now: T0 });
    expect(() => clearSignal(c, openSignals(c)[0]!.id, "staff:a", "Looks fine to me honestly", T0)).toThrow(/Help Point/);
  });
  it("flags a SIM change in the last 7 days, not an old one", () => {
    expect(openSignals(checkSimSwap(inReview(), T0 + 6 * DAY, T0 + 7 * DAY))).toHaveLength(1);
    expect(openSignals(checkSimSwap(inReview(), T0 - 30 * DAY, T0 + 7 * DAY))).toHaveLength(0);
  });
  it("blocks approval until a flag is cleared with a reason", () => {
    const c = checkSimSwap(inReview(), T0 + 6 * DAY, T0 + 7 * DAY);
    expect(() => approve(c, "staff:a", T0 + 8 * DAY)).toThrow(/risk flag/);
    const id = openSignals(c)[0]!.id;
    expect(() => clearSignal(c, id, "staff:a", "ok", T0)).toThrow(/10 characters/);
    const cleared = clearSignal(c, id, "staff:a", "Customer replaced a stolen SIM at a shop with original ID.", T0 + 8 * DAY);
    expect(approve(cleared, "staff:a", T0 + 8 * DAY).approvals).toHaveLength(1);
  });
});

describe("family notice", () => {
  it("puts the claim on hold when a relative objects", () => {
    const c = recordKinResponse(submitted(), "k1", "object", "We have not agreed as a family.", T0 + DAY);
    expect(c.status).toBe("on_hold");
    expect(openSignals(c)[0]!.code).toBe("OBJECTION");
  });
  it("accepts one response per relative, only inside the window", () => {
    const c = recordKinResponse(submitted(), "k1", "ok", undefined, T0 + DAY);
    expect(() => recordKinResponse(c, "k1", "object", "changed my mind", T0 + 2 * DAY)).toThrow(/already/);
    expect(() => recordKinResponse(submitted(), "k1", "ok", undefined, T0 + 8 * DAY)).toThrow(/closed/);
    expect(() => recordKinResponse(submitted(), "nobody", "ok", undefined, T0 + DAY)).toThrow(/not notified/);
  });
  it("cannot move to review before 7 days", () => {
    expect(() => closeNoticeWindow(submitted(), T0 + OBJECTION_WINDOW_MS - 1)).toThrow(/not ended/);
  });
});

describe("maker-checker approval", () => {
  it("needs two different staff reviewers", () => {
    const one = approve(inReview(), "staff:a", T0 + 8 * DAY);
    expect(one.status).toBe("in_review");
    expect(() => approve(one, "staff:a", T0 + 8 * DAY)).toThrow(/different reviewer/);
    expect(approve(one, "staff:b", T0 + 8 * DAY).status).toBe("approved");
  });
  it("only accepts staff identities", () => {
    expect(() => approve(inReview(), "claimant", T0 + 8 * DAY)).toThrow(/staff/);
  });
  it("can route any open claim to a Help Point", () => {
    expect(routeInPerson(inReview(), "staff:a", "Customer asked for an in-person visit.", T0).status).toBe("routed_in_person");
  });
});

describe("payout (instruction only, settled by a verified provider result)", () => {
  const ok = (c: Claim, receipt = "RCPT1") => ({
    idempotencyKey: c.payout!.idempotencyKey,
    receipt,
    amountCents: c.payout!.amountCents,
    msisdn: c.payout!.msisdn,
    outcome: "succeeded" as const,
  });

  it("is only possible after approval, and pays the claimant's registered number", () => {
    expect(() => createPayoutInstruction(inReview(), T0)).toThrow(/approved/);
    const c = createPayoutInstruction(approved(), T0 + 9 * DAY);
    expect(c.status).toBe("payout_pending");
    expect(c.payout).toMatchObject({ msisdn: GRACE.msisdn, amountCents: 18_450_00, currency: "KES", status: "pending" });
  });
  it("marks paid only on a matching provider result", () => {
    const c = createPayoutInstruction(approved(), T0 + 9 * DAY);
    expect(() => recordPayoutResult(c, { ...ok(c), amountCents: 1 }, T0)).toThrow(/amount/);
    expect(() => recordPayoutResult(c, { ...ok(c), msisdn: "0700000000" }, T0)).toThrow(/Recipient/);
    expect(() => recordPayoutResult(c, { ...ok(c), idempotencyKey: "x" }, T0)).toThrow(/belong/);
    expect(recordPayoutResult(c, ok(c), T0).claim.status).toBe("paid");
  });
  it("ignores a duplicate confirmation", () => {
    const c = createPayoutInstruction(approved(), T0 + 9 * DAY);
    const first = recordPayoutResult(c, ok(c), T0).claim;
    const again = recordPayoutResult(first, ok(c), T0 + 1);
    expect(again.duplicate).toBe(true);
    expect(again.claim).toBe(first);
    expect(() => recordPayoutResult(first, ok(c, "OTHER"), T0 + 2)).toThrow(/already settled/);
  });
  it("lets a failed payout be retried with the same key", () => {
    const c = createPayoutInstruction(approved(), T0 + 9 * DAY);
    const failed = recordPayoutResult(c, { ...ok(c, "F1"), outcome: "failed" }, T0).claim;
    expect(failed.status).toBe("payout_pending");
    const retried = retryPayout(failed, T0 + 1);
    expect(retried.payout).toMatchObject({ status: "pending", attempts: 2, idempotencyKey: c.payout!.idempotencyKey });
  });
});

describe("audit trail", () => {
  it("logs every transition and detects tampering", async () => {
    const c = createPayoutInstruction(approved(), T0 + 9 * DAY);
    const sealed = await sealAudit(c.audit);
    expect(await verifyAudit(sealed)).toEqual({ ok: true });
    const tampered = sealed.map((e, i) => (i === 3 ? { ...e, detail: "edited" } : e));
    expect(await verifyAudit(tampered)).toEqual({ ok: false, brokenAt: 3 });
    expect(await verifyAudit(sealed.filter((_, i) => i !== 2))).toMatchObject({ ok: false });
  });
});

describe("demo seed", () => {
  it("builds consistent claims through the engine", () => {
    const claims = buildSeed(T0 + 30 * DAY);
    const byId = Object.fromEntries(claims.map((c) => [c.id, c]));
    expect(byId["UR-8419"]!.status).toBe("in_review");
    expect(openSignals(byId["UR-8419"]!).map((s) => s.code)).toEqual(["SIM_SWAP_RECENT"]);
    expect(byId["UR-8397"]!.status).toBe("on_hold");
    expect(openSignals(byId["UR-8397"]!).map((s) => s.code).sort()).toEqual(["FACE_REUSED", "SIM_SWAP_RECENT"]);
    expect(byId["UR-8390"]!.status).toBe("paid");
    expect(faceIndex(claims).get("face-shared-77")).toBe("UR-8390");
    expect(walletBalanceFor("21489834")).toBe(18_450_00);
  });
});

describe("duplicate claims", () => {
  it("finds an open claim already filed for the same deceased", async () => {
    const { openClaimForDeceased } = await import("@/lib/verify/engine");
    const claims = buildSeed(T0 + 30 * DAY);
    expect(openClaimForDeceased(claims, "21489834")?.id).toBe("UR-8419");
    expect(openClaimForDeceased(claims, "7712093")).toBeUndefined();
  });
});

describe("guards and edge cases", () => {
  it("releases a hold when a staff member clears the objection", () => {
    const held = recordKinResponse(submitted(), "k1", "object", "Not sure who should claim.", T0 + DAY);
    const id = openSignals(held)[0]!.id;
    expect(clearSignal(held, id, "staff:a", "Spoke to the family; they agreed in writing.", T0 + 2 * DAY).status).toBe("family_notice");
    expect(clearSignal(held, id, "staff:a", "Spoke to the family; they agreed in writing.", T0 + 8 * DAY).status).toBe("in_review");
  });
  it("rejects actions in the wrong state", () => {
    const s = submitted();
    expect(() => attachDeathRecord(s, lookupDeathRecord("DR08491204", "21489834", T0))).toThrow(/draft/);
    expect(() => attachIdentity(s, identityCheck("28910455", { faceHash: "x", score: 90 }, T0), new Map())).toThrow(/draft/);
    expect(() => submitClaim(s, { declarationAccepted: true, kin: KIN, walletBalanceCents: 1, now: T0 })).toThrow(/already/);
    expect(() => recordKinResponse(inReview(), "k1", "ok", undefined, T0)).toThrow(/no longer/);
    expect(() => closeNoticeWindow(inReview(), T0 + 9 * DAY)).toThrow(/family notice/);
    expect(() => approve(s, "staff:a", T0)).toThrow(/in review/);
    expect(() => clearSignal(s, "nope", "staff:a", "a long enough reason", T0)).toThrow(/No open flag/);
    expect(() => createPayoutInstruction(s, T0)).toThrow(/approved/);
    expect(() => recordPayoutResult(s, { idempotencyKey: "k", receipt: "r", amountCents: 1, msisdn: GRACE.msisdn, outcome: "succeeded" }, T0)).toThrow(/No payout/);
    expect(() => retryPayout(s, T0)).toThrow(/failed payout/);
  });
  it("refuses bad money values", () => {
    expect(() => submitClaim(verifiedDraft(), { declarationAccepted: true, kin: KIN, walletBalanceCents: 10.5, now: T0 })).toThrow(/cents/);
    const zero = approve(approve(closeNoticeWindow(submitted(0), T0 + OBJECTION_WINDOW_MS), "staff:a", T0 + 8 * DAY), "staff:b", T0 + 8 * DAY);
    expect(() => createPayoutInstruction(zero, T0 + 9 * DAY)).toThrow(/no balance/);
    expect(() => createPayoutInstruction({ ...approved(), walletBalanceCents: 30_000_01 }, T0)).toThrow(/online limit/);
  });
  it("cannot reroute a paid claim, and fails an unverified ID", () => {
    const c = createPayoutInstruction(approved(), T0 + 9 * DAY);
    const paidClaim = recordPayoutResult(c, { idempotencyKey: c.payout!.idempotencyKey, receipt: "R", amountCents: c.payout!.amountCents, msisdn: c.payout!.msisdn, outcome: "succeeded" }, T0).claim;
    expect(() => routeInPerson(paidClaim, "staff:a", "x", T0)).toThrow(/no longer/);
    let d = newClaim({ id: "UR-9009", now: T0, claimant: GRACE, relationship: "child", balanceBand: "up_to_30k" });
    d = attachDeathRecord(d, lookupDeathRecord("DR08491204", "21489834", T0));
    d = attachIdentity(d, identityCheck("00000000", { faceHash: "y", score: 99 }, T0), new Map([["y", "UR-9009"]]));
    expect(d.identity!.idMatched).toBe(false);
    expect(openSignals(d)).toHaveLength(0);
    expect(() => submitClaim(d, { declarationAccepted: true, kin: KIN, walletBalanceCents: 1, now: T0 })).toThrow(/ID/);
  });
  it("writes singular and plural SIM-swap wording and scores risk", () => {
    expect(openSignals(checkSimSwap(inReview(), T0, T0 + 3_600_000))[0]!.detail).toMatch(/1 day ago/);
    expect(openSignals(checkSimSwap(inReview(), T0, T0 + 3 * DAY))[0]!.detail).toMatch(/3 days ago/);
    const faces = new Map([["face-test", "UR-1234"]]);
    const risky = checkSimSwap(submitClaim(verifiedDraft(faces), { declarationAccepted: true, kin: KIN, walletBalanceCents: 1, now: T0 }), T0, T0);
    expect(riskScore(risky)).toBe(94);
    expect(riskScore(inReview())).toBe(4);
  });
  it("records an objection without a reason and trims long reasons", () => {
    const quiet = recordKinResponse(submitted(), "k1", "object", undefined, T0 + DAY);
    expect(openSignals(quiet)[0]!.detail).toMatch(/objected\.$/);
    const long = recordKinResponse(submitted(), "k1", "object", "x".repeat(400), T0 + DAY);
    expect(long.kin[0]!.reason).toHaveLength(280);
  });
});

describe("audit helpers", () => {
  it("seals new events onto an already-sealed trail", async () => {
    const first = await sealAudit(submitted().audit);
    const more = [...first, { seq: first.length, at: T0, actor: "system", action: "X", detail: "" }];
    const sealed = await sealAudit(more);
    expect(sealed.slice(0, first.length)).toEqual(first);
    expect(await verifyAudit(sealed)).toEqual({ ok: true });
  });
  it("hashes raw bytes", async () => {
    const { sha256OfBytes } = await import("@/lib/verify/audit");
    expect(await sha256OfBytes(new TextEncoder().encode("abc").buffer as ArrayBuffer)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("signal de-duplication", () => {
  it("does not raise the same open flag twice, and logs when no SIM change exists", () => {
    const twice = checkSimSwap(checkSimSwap(inReview(), T0, T0 + DAY), T0, T0 + DAY);
    expect(openSignals(twice)).toHaveLength(1);
    const none = checkSimSwap(inReview(), undefined, T0);
    expect(none.audit.at(-1)!.detail).toBe("No recent SIM change");
    expect(() => createPayoutInstruction({ ...approved(), walletBalanceCents: undefined }, T0)).toThrow(/no balance/);
  });
});
