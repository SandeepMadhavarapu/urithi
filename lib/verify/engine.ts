import {
  Claim,
  DeathRecordCheck,
  IdentityCheck,
  Kin,
  OBJECTION_WINDOW_MS,
  ONLINE_CAP_CENTS,
  Person,
  REQUIRED_APPROVALS,
  Relationship,
  BalanceBand,
  RiskSignal,
  SIM_SWAP_LOOKBACK_MS,
  SignalCode,
  TransitionError,
} from "./types";

/**
 * Pure claim state machine. Every function takes a claim and returns a NEW
 * claim with an audit event appended; it never mutates its input. Anything
 * that is not allowed throws a TransitionError and changes nothing.
 *
 *   draft ──submit──▶ family_notice ──window ends──▶ in_review ──2 approvals──▶ approved
 *     │                    │  objection                │ risk flag
 *     │                    ▼                           ▼
 *     └─ band > 30k ─▶ routed_in_person ◀── on_hold ◀──┘
 *   approved ──instruction──▶ payout_pending ──verified provider result──▶ paid
 */

const FACE_MATCH_THRESHOLD = 85;

function clone(c: Claim): Claim {
  return structuredClone(c);
}

function log(c: Claim, at: number, actor: string, action: string, detail: string): Claim {
  c.audit.push({ seq: c.audit.length, at, actor, action, detail });
  return c;
}

function fail(msg: string): never {
  throw new TransitionError(msg);
}

function activeSignals(c: Claim): RiskSignal[] {
  return c.signals.filter((s) => s.status === "triggered");
}

function raise(c: Claim, code: SignalCode, detail: string, at: number): void {
  if (c.signals.some((s) => s.code === code && s.status === "triggered")) return;
  c.signals.push({ id: `${code}-${c.signals.length + 1}`, code, detail, status: "triggered", raisedAt: at });
}

export function newClaim(args: {
  id: string;
  now: number;
  claimant: Person;
  relationship: Relationship;
  balanceBand: BalanceBand;
}): Claim {
  const c: Claim = {
    id: args.id,
    createdAt: args.now,
    claimant: args.claimant,
    relationship: args.relationship,
    balanceBand: args.balanceBand,
    status: "draft",
    kin: [],
    signals: [],
    approvals: [],
    audit: [],
  };
  return log(c, args.now, "claimant", "CLAIM_STARTED", `Relationship: ${args.relationship}; band: ${args.balanceBand}`);
}

export function attachDeathRecord(claim: Claim, check: DeathRecordCheck): Claim {
  if (claim.status !== "draft") fail("Records can only be checked while the claim is a draft.");
  const c = clone(claim);
  c.deathRecord = check;
  if (check.outcome === "mismatch") raise(c, "RECORD_MISMATCH", "Death record details do not match the ID given.", check.checkedAt);
  return log(c, check.checkedAt, "system", "DEATH_RECORD_CHECKED", `Entry ${check.entryNo}: ${check.outcome}`);
}

export function attachIdentity(claim: Claim, check: IdentityCheck, knownFaceHashes: Map<string, string>): Claim {
  if (claim.status !== "draft") fail("Identity can only be checked while the claim is a draft.");
  const c = clone(claim);
  c.identity = check;
  const other = knownFaceHashes.get(check.faceHash);
  if (other && other !== c.id) raise(c, "FACE_REUSED", `This face was already used on claim ${other}.`, check.checkedAt);
  return log(c, check.checkedAt, "system", "IDENTITY_CHECKED", `ID ${check.idMatched ? "matched" : "not matched"}; face score ${check.faceMatchScore}`);
}

export function checkSimSwap(claim: Claim, lastSimChangeAt: number | undefined, now: number): Claim {
  const c = clone(claim);
  if (lastSimChangeAt !== undefined && now - lastSimChangeAt < SIM_SWAP_LOOKBACK_MS) {
    const days = Math.max(1, Math.round((now - lastSimChangeAt) / 86_400_000));
    raise(c, "SIM_SWAP_RECENT", `Claimant's SIM was replaced ${days} day${days === 1 ? "" : "s"} ago.`, now);
  }
  return log(c, now, "system", "SIM_CHECKED", lastSimChangeAt === undefined ? "No recent SIM change" : "SIM change history read");
}

export function submitClaim(
  claim: Claim,
  args: { declarationAccepted: boolean; kin: Omit<Kin, "response">[]; walletBalanceCents: number; now: number },
): Claim {
  if (claim.status !== "draft") fail("This claim has already been submitted.");
  if (!args.declarationAccepted) fail("The declaration must be accepted before submitting.");
  if (claim.deathRecord?.outcome !== "matched") fail("The death record has not been confirmed.");
  if (!claim.identity?.idMatched) fail("The claimant's ID has not been confirmed.");
  if (claim.identity.faceMatchScore < FACE_MATCH_THRESHOLD) fail("The selfie did not match the ID photo closely enough.");
  if (!Number.isInteger(args.walletBalanceCents) || args.walletBalanceCents < 0) fail("Wallet balance must be whole cents.");

  const c = clone(claim);
  c.declarationAcceptedAt = args.now;
  c.submittedAt = args.now;
  c.walletBalanceCents = args.walletBalanceCents;
  c.kin = args.kin.map((k) => ({ ...k, response: "pending" as const }));
  log(c, args.now, "claimant", "DECLARATION_ACCEPTED", "Claimant confirmed entitlement and truthfulness.");

  if (args.walletBalanceCents > ONLINE_CAP_CENTS) {
    c.status = "routed_in_person";
    c.routedReason = "Balance is above the KSh 30,000 online limit.";
    return log(c, args.now, "system", "ROUTED_IN_PERSON", c.routedReason);
  }
  c.status = activeSignals(c).length ? "on_hold" : "family_notice";
  c.noticeEndsAt = args.now + OBJECTION_WINDOW_MS;
  log(c, args.now, "system", "FAMILY_NOTICE_SENT", `SMS sent to ${c.kin.length} next of kin; window ends in 7 days.`);
  if (c.status === "on_hold") log(c, args.now, "system", "PLACED_ON_HOLD", "Risk signal raised before submission.");
  return c;
}

export function recordKinResponse(claim: Claim, kinId: string, response: "ok" | "object", reason: string | undefined, now: number): Claim {
  if (!["family_notice", "on_hold"].includes(claim.status)) fail("This claim is no longer taking family responses.");
  if (claim.noticeEndsAt !== undefined && now > claim.noticeEndsAt) fail("The 7-day notice window has closed.");
  const idx = claim.kin.findIndex((k) => k.id === kinId);
  if (idx < 0) fail("This person was not notified about this claim.");
  const c = clone(claim);
  const kin = c.kin[idx]!;
  if (kin.response !== "pending") fail("This person has already responded.");
  kin.response = response;
  kin.reason = reason?.slice(0, 280);
  kin.respondedAt = now;
  if (response === "object") {
    raise(c, "OBJECTION", `${kin.name} (${kin.relationship}) objected${reason ? `: “${kin.reason}”` : "."}`, now);
    c.status = "on_hold";
  }
  return log(c, now, `kin:${kin.name}`, response === "ok" ? "KIN_CONFIRMED" : "KIN_OBJECTED", reason ?? "");
}

export function closeNoticeWindow(claim: Claim, now: number): Claim {
  if (claim.status !== "family_notice") fail("Only a claim in family notice can move to review.");
  if (claim.noticeEndsAt === undefined || now < claim.noticeEndsAt) fail("The 7-day family notice has not ended yet.");
  const c = clone(claim);
  c.status = "in_review";
  const pending = c.kin.filter((k) => k.response === "pending").length;
  return log(c, now, "system", "NOTICE_WINDOW_CLOSED", `No objections. ${pending} relative(s) did not reply.`);
}

function assertReviewer(reviewer: string): void {
  if (!reviewer.startsWith("staff:")) fail("Only staff reviewers can do this.");
}

export function clearSignal(claim: Claim, signalId: string, reviewer: string, note: string, now: number): Claim {
  assertReviewer(reviewer);
  if (note.trim().length < 10) fail("Explain why the flag is safe to clear (at least 10 characters).");
  const idx = claim.signals.findIndex((s) => s.id === signalId && s.status === "triggered");
  if (idx < 0) fail("No open flag with that id.");
  const c = clone(claim);
  const s = c.signals[idx]!;
  if (s.code === "FACE_REUSED") fail("A reused face cannot be cleared online. Route the claim to a Help Point.");
  s.status = "cleared";
  s.clearedBy = reviewer;
  s.clearNote = note.trim();
  log(c, now, reviewer, "FLAG_CLEARED", `${s.code}: ${s.clearNote}`);
  if (c.status === "on_hold" && !activeSignals(c).length) {
    c.status = c.noticeEndsAt !== undefined && now < c.noticeEndsAt ? "family_notice" : "in_review";
    log(c, now, "system", "HOLD_RELEASED", `Claim returned to ${c.status.replace("_", " ")}.`);
  }
  return c;
}

export function approve(claim: Claim, reviewer: string, now: number): Claim {
  assertReviewer(reviewer);
  if (claim.status !== "in_review") fail("Only a claim in review can be approved.");
  if (activeSignals(claim).length) fail("Resolve every risk flag before approving.");
  if (claim.approvals.some((a) => a.reviewer === reviewer)) fail("The second approval must come from a different reviewer.");
  const c = clone(claim);
  c.approvals.push({ reviewer, at: now });
  log(c, now, reviewer, "APPROVED", `Approval ${c.approvals.length} of ${REQUIRED_APPROVALS}`);
  if (c.approvals.length >= REQUIRED_APPROVALS) {
    c.status = "approved";
    log(c, now, "system", "CLAIM_APPROVED", "Two independent approvals recorded.");
  }
  return c;
}

export function routeInPerson(claim: Claim, reviewer: string, reason: string, now: number): Claim {
  assertReviewer(reviewer);
  if (["paid", "payout_pending", "routed_in_person"].includes(claim.status)) fail("This claim can no longer be routed.");
  const c = clone(claim);
  c.status = "routed_in_person";
  c.routedReason = reason;
  return log(c, now, reviewer, "ROUTED_IN_PERSON", reason);
}

/**
 * Creates the payout INSTRUCTION only. Nothing is paid here: the claim moves
 * to payout_pending and can only become `paid` through recordPayoutResult
 * with a provider result that matches this instruction exactly.
 */
export function createPayoutInstruction(claim: Claim, now: number): Claim {
  if (claim.status !== "approved") fail("Only an approved claim can be paid out.");
  const amount = claim.walletBalanceCents ?? 0;
  if (amount <= 0) fail("There is no balance to pay.");
  if (amount > ONLINE_CAP_CENTS) fail("Amount is above the online limit.");
  const c = clone(claim);
  c.status = "payout_pending";
  c.payout = {
    idempotencyKey: `payout-${c.id}`,
    amountCents: amount,
    currency: "KES",
    msisdn: c.claimant.msisdn,
    status: "pending",
    attempts: 1,
    createdAt: now,
  };
  return log(c, now, "system", "PAYOUT_INSTRUCTED", `KES ${(amount / 100).toFixed(2)} to the claimant's registered number.`);
}

export function recordPayoutResult(
  claim: Claim,
  result: { idempotencyKey: string; receipt: string; amountCents: number; msisdn: string; outcome: "succeeded" | "failed" },
  now: number,
): { claim: Claim; duplicate: boolean } {
  const p = claim.payout;
  if (!p) fail("No payout instruction exists for this claim.");
  if (result.idempotencyKey !== p.idempotencyKey) fail("Result does not belong to this payout.");
  if (p.receipt === result.receipt) return { claim, duplicate: true };
  if (p.status === "succeeded") fail("This payout is already settled with a different receipt.");
  if (result.amountCents !== p.amountCents) fail("Paid amount does not match the instruction.");
  if (result.msisdn !== p.msisdn) fail("Recipient number does not match the claimant's registered number.");
  const c = clone(claim);
  const cp = c.payout!;
  cp.receipt = result.receipt;
  if (result.outcome === "succeeded") {
    cp.status = "succeeded";
    cp.settledAt = now;
    c.status = "paid";
    log(c, now, "provider", "PAYOUT_CONFIRMED", `Receipt ${result.receipt}`);
  } else {
    cp.status = "failed";
    log(c, now, "provider", "PAYOUT_FAILED", `Receipt ${result.receipt}; can be retried.`);
  }
  return { claim: c, duplicate: false };
}

export function retryPayout(claim: Claim, now: number): Claim {
  if (claim.status !== "payout_pending" || claim.payout?.status !== "failed") fail("Only a failed payout can be retried.");
  const c = clone(claim);
  const p = c.payout!;
  p.status = "pending";
  p.attempts += 1;
  p.receipt = undefined;
  return log(c, now, "system", "PAYOUT_RETRIED", `Attempt ${p.attempts}, same idempotency key.`);
}

export const STATUS_LABEL: Record<Claim["status"], string> = {
  draft: "Draft",
  family_notice: "Family notice",
  on_hold: "On hold",
  in_review: "In review",
  approved: "Approved",
  payout_pending: "Payout pending",
  paid: "Paid",
  routed_in_person: "Help Point visit",
};

/** An open (unpaid, not routed) claim already filed for the same deceased person. */
export function openClaimForDeceased(claims: Claim[], deceasedNationalId: string): Claim | undefined {
  return claims.find(
    (c) => c.deathRecord?.deceasedNationalId === deceasedNationalId && !["paid", "routed_in_person", "draft"].includes(c.status),
  );
}

export function openSignals(c: Claim): RiskSignal[] {
  return activeSignals(c);
}

export function riskScore(c: Claim): number {
  const w: Record<SignalCode, number> = { FACE_REUSED: 60, RECORD_MISMATCH: 35, SIM_SWAP_RECENT: 30, OBJECTION: 25 };
  return Math.min(99, activeSignals(c).reduce((n, s) => n + w[s.code], 4));
}
