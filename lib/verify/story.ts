import {
  approve,
  attachDeathRecord,
  attachIdentity,
  checkSimSwap,
  closeNoticeWindow,
  createPayoutInstruction,
  newClaim,
  openClaimForDeceased,
  recordKinResponse,
  recordPayoutResult,
  submitClaim,
} from "./engine";
import { identityCheck, lookupDeathRecord, walletBalanceFor } from "./simulated";
import { AuditEvent, Claim } from "./types";

/**
 * Grace's claim, played through the REAL state machine so the story mode's
 * "behind the screen" feed shows genuine engine events (and, once sealed,
 * genuine SHA-256 audit hashes). Nothing here is saved.
 */

const T = Date.UTC(2026, 11, 6, 7, 14, 0);
const MIN = 60_000;
const DAY = 86_400_000;
const GRACE = { name: "Grace Wanjiku Kamau", nationalId: "28910455", msisdn: "0712345412" };

export type StoryEvent = AuditEvent & { claimId: string; beat: number };

/** Which story beat reveals each engine action, by claim. */
const MAIN_BEATS: Record<string, number> = {
  CLAIM_STARTED: 6,
  DEATH_RECORD_CHECKED: 6,
  IDENTITY_CHECKED: 7,
  SIM_CHECKED: 7,
  DECLARATION_ACCEPTED: 8,
  FAMILY_NOTICE_SENT: 9,
  KIN_CONFIRMED: 10,
  NOTICE_WINDOW_CLOSED: 12,
  APPROVED: 13,
  CLAIM_APPROVED: 13,
  PAYOUT_INSTRUCTED: 13,
  PAYOUT_CONFIRMED: 14,
};
export const FRAUD_BEAT = 11;

export function buildStory(): { grace: Claim; fraud: Claim; duplicateOf: string | undefined; events: StoryEvent[] } {
  let g = newClaim({ id: "UR-8419", now: T, claimant: GRACE, relationship: "child", balanceBand: "up_to_30k" });
  g = attachDeathRecord(g, lookupDeathRecord("DR08491204", "21489834", T + MIN));
  g = attachIdentity(g, identityCheck(GRACE.nationalId, { faceHash: "face-grace-01", score: 97 }, T + 2 * MIN), new Map());
  g = checkSimSwap(g, undefined, T + 2 * MIN);
  g = submitClaim(g, {
    declarationAccepted: true,
    kin: [
      { id: "k1", name: "Beatrice Mwangi", relationship: "Aunt", msisdn: "0714800819" },
      { id: "k2", name: "Samuel Kamau", relationship: "Uncle", msisdn: "0727330204" },
    ],
    walletBalanceCents: walletBalanceFor("21489834"),
    now: T + 5 * MIN,
  });
  g = recordKinResponse(g, "k1", "ok", undefined, T + DAY);

  // Someone tries to claim Baba's money with a stolen ID and Grace's photo.
  let f = newClaim({
    id: "UR-8420",
    now: T + 2 * DAY,
    claimant: { name: "Brian Mutua Kilonzo", nationalId: "31987766", msisdn: "0745667120" },
    relationship: "child",
    balanceBand: "up_to_30k",
  });
  f = attachDeathRecord(f, lookupDeathRecord("DR08491204", "21489834", T + 2 * DAY + MIN));
  f = attachIdentity(f, identityCheck("31987766", { faceHash: "face-grace-01", score: 93 }, T + 2 * DAY + 2 * MIN), new Map([["face-grace-01", g.id]]));
  f = checkSimSwap(f, T + DAY + 20 * 3_600_000, T + 2 * DAY + 2 * MIN);
  const duplicateOf = openClaimForDeceased([g], "21489834")?.id;
  f = submitClaim(f, { declarationAccepted: true, kin: [], walletBalanceCents: walletBalanceFor("21489834"), now: T + 2 * DAY + 3 * MIN });

  g = closeNoticeWindow(g, T + 7 * DAY + 5 * MIN);
  g = approve(g, "staff:amina.o", T + 7 * DAY + 2 * 3_600_000);
  g = approve(g, "staff:peter.k", T + 7 * DAY + 3 * 3_600_000);
  g = createPayoutInstruction(g, T + 7 * DAY + 3 * 3_600_000 + MIN);
  g = recordPayoutResult(
    g,
    { idempotencyKey: g.payout!.idempotencyKey, receipt: "SBX8419K2Q", amountCents: g.payout!.amountCents, msisdn: g.payout!.msisdn, outcome: "succeeded" },
    T + 7 * DAY + 3 * 3_600_000 + 2 * MIN,
  ).claim;

  const events: StoryEvent[] = [
    ...g.audit.map((e) => ({ ...e, claimId: g.id, beat: MAIN_BEATS[e.action] ?? 6 })),
    ...f.audit.map((e) => ({ ...e, claimId: f.id, beat: FRAUD_BEAT })),
  ];
  return { grace: g, fraud: f, duplicateOf, events };
}
