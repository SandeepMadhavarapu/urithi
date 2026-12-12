import { z } from "zod";

/**
 * Urithi Verify — online small-balance claim for a deceased customer's
 * mobile-money wallet. CONCEPT PROTOTYPE: every external check (civil
 * registry, national ID, SIM-swap, face match, payout) is SIMULATED.
 */

/** Online claims are capped at KSh 30,000, held as integer cents. */
export const ONLINE_CAP_CENTS = 30_000_00;
/** Next of kin get seven days to object before review can finish. */
export const OBJECTION_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** A SIM change this recent is treated as a fraud signal. */
export const SIM_SWAP_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
/** Two different reviewers must approve before any payout. */
export const REQUIRED_APPROVALS = 2;

export const RelationshipSchema = z.enum(["spouse", "child", "parent", "sibling", "other"]);
export type Relationship = z.infer<typeof RelationshipSchema>;

export const BalanceBandSchema = z.enum(["up_to_30k", "30k_to_200k", "not_sure"]);
export type BalanceBand = z.infer<typeof BalanceBandSchema>;

export const ClaimStatusSchema = z.enum([
  "draft",
  "family_notice",
  "on_hold",
  "in_review",
  "approved",
  "payout_pending",
  "paid",
  "routed_in_person",
]);
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>;

export const SignalCodeSchema = z.enum([
  "FACE_REUSED",
  "SIM_SWAP_RECENT",
  "RECORD_MISMATCH",
  "OBJECTION",
]);
export type SignalCode = z.infer<typeof SignalCodeSchema>;

export const RiskSignalSchema = z.object({
  id: z.string(),
  code: SignalCodeSchema,
  detail: z.string(),
  status: z.enum(["triggered", "cleared"]),
  raisedAt: z.number(),
  clearedBy: z.string().optional(),
  clearNote: z.string().optional(),
});
export type RiskSignal = z.infer<typeof RiskSignalSchema>;

export const PersonSchema = z.object({
  name: z.string().min(2).max(80),
  nationalId: z.string().regex(/^\d{7,9}$/, "ID numbers are 7–9 digits"),
  msisdn: z.string().regex(/^07\d{8}$/, "Use a 10-digit number starting 07"),
});
export type Person = z.infer<typeof PersonSchema>;

export const KinSchema = z.object({
  id: z.string(),
  name: z.string().min(2).max(80),
  relationship: z.string().min(2).max(40),
  msisdn: z.string().regex(/^07\d{8}$/),
  response: z.enum(["pending", "ok", "object"]),
  reason: z.string().max(280).optional(),
  respondedAt: z.number().optional(),
});
export type Kin = z.infer<typeof KinSchema>;

export const DeathRecordCheckSchema = z.object({
  entryNo: z.string(),
  deceasedNationalId: z.string(),
  outcome: z.enum(["matched", "not_found", "mismatch"]),
  deceasedName: z.string().optional(),
  dateOfDeath: z.string().optional(),
  checkedAt: z.number(),
});
export type DeathRecordCheck = z.infer<typeof DeathRecordCheckSchema>;

export const IdentityCheckSchema = z.object({
  idMatched: z.boolean(),
  /** 0–100 from the (simulated) face-match service. */
  faceMatchScore: z.number().min(0).max(100),
  faceHash: z.string(),
  checkedAt: z.number(),
});
export type IdentityCheck = z.infer<typeof IdentityCheckSchema>;

export const PayoutSchema = z.object({
  idempotencyKey: z.string(),
  amountCents: z.number().int().positive(),
  currency: z.literal("KES"),
  /** Always the claimant's own registered number — never user-supplied. */
  msisdn: z.string(),
  status: z.enum(["pending", "succeeded", "failed"]),
  receipt: z.string().optional(),
  attempts: z.number().int().nonnegative(),
  createdAt: z.number(),
  settledAt: z.number().optional(),
});
export type Payout = z.infer<typeof PayoutSchema>;

export const AuditEventSchema = z.object({
  seq: z.number().int().nonnegative(),
  at: z.number(),
  actor: z.string(),
  action: z.string(),
  detail: z.string(),
  prevHash: z.string().optional(),
  hash: z.string().optional(),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const ClaimSchema = z.object({
  id: z.string().regex(/^UR-\d{4,6}$/),
  createdAt: z.number(),
  claimant: PersonSchema,
  relationship: RelationshipSchema,
  balanceBand: BalanceBandSchema,
  status: ClaimStatusSchema,
  deathRecord: DeathRecordCheckSchema.optional(),
  identity: IdentityCheckSchema.optional(),
  declarationAcceptedAt: z.number().optional(),
  submittedAt: z.number().optional(),
  noticeEndsAt: z.number().optional(),
  kin: z.array(KinSchema),
  signals: z.array(RiskSignalSchema),
  approvals: z.array(z.object({ reviewer: z.string(), at: z.number() })),
  walletBalanceCents: z.number().int().nonnegative().optional(),
  payout: PayoutSchema.optional(),
  routedReason: z.string().optional(),
  audit: z.array(AuditEventSchema),
});
export type Claim = z.infer<typeof ClaimSchema>;

export class TransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransitionError";
  }
}
