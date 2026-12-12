import { z } from "zod";

/**
 * Urithi v1.1 is death-only: it covers a deceased M-PESA customer's
 * next-of-kin claim at Safaricom, and the UFAA claim once funds are remitted.
 */

export const BalanceBandSchema = z.enum([
  "unknown",
  "le_30k",
  "30k_to_200k",
  "gt_200k",
]);
export type BalanceBand = z.infer<typeof BalanceBandSchema>;
export type KnownBalanceBand = Exclude<BalanceBand, "unknown">;

export const TriStateSchema = z.enum(["yes", "no", "unknown"]);
export type TriState = z.infer<typeof TriStateSchema>;

export const YesNoSchema = z.enum(["yes", "no"]);
export type YesNo = z.infer<typeof YesNoSchema>;

export const CaseStatusSchema = z.enum([
  "not_started",
  "documents_gathering",
  "submitted_retail_centre",
  "paid",
  "routed_to_ufaa",
]);
export type CaseStatus = z.infer<typeof CaseStatusSchema>;

export const PartialIsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}(-\d{2})?$/, "Date must be YYYY-MM or YYYY-MM-DD");

export const ClaimInputSchema = z
  .object({
    approx_balance_band: BalanceBandSchema,
    has_will: TriStateSchema,
    date_of_death: PartialIsoDateSchema.optional(),
    last_known_activity_date: PartialIsoDateSchema.optional(),
    already_has_grant: YesNoSchema,
    county: z.string().trim().min(1, "County is required").max(80),
  })
  .strict();

export type ClaimInput = z.infer<typeof ClaimInputSchema>;

const DocumentDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  what_it_is: z.string().min(1),
  where_to_get_it: z.string().min(1),
  typical_issuer: z.string().min(1),
  bring_as: z.string().min(1),
});

const RuleMetadataSchema = z.object({
  id: z.string().min(1),
  source_url: z.string().url(),
  last_verified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().min(1),
});

const DocumentOptionRuleSchema = z.object({
  option_id: z.string().min(1),
  label: z.string().min(1),
  document_ids: z.array(z.string().min(1)).min(1),
});

const TierRuleSchema = RuleMetadataSchema.extend({
  label: z.string().min(1),
  min_ksh: z.number().int().positive().optional(),
  max_ksh: z.number().int().positive().optional(),
  options: z.array(DocumentOptionRuleSchema).min(1),
});

const SafetyRuleSchema = RuleMetadataSchema.extend({
  severity: z.enum(["critical", "warning", "info"]),
  title: z.string().min(1),
  message: z.string().min(1),
});

export const RulesetSchema = z
  .object({
    version: z.string().min(1),
    jurisdiction: z.literal("KE"),
    last_verified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    source_urls: z.array(z.string().url()).min(1),
    dormancy: RuleMetadataSchema.extend({
      years_until_remittance: z.number().int().positive(),
      amber_threshold_days: z.number().int().positive(),
      ufaa_ussd: z.string().min(1),
      ufaa_portal_label: z.string().min(1),
      beneficiary_processing_days: z.number().int().positive(),
      original_owner_processing_days: z.number().int().positive(),
    }),
    safety_rules: z.array(SafetyRuleSchema).min(1),
    documents: z.record(z.string(), DocumentDefinitionSchema),
    deceased_safaricom: RuleMetadataSchema.extend({
      always_required: z.array(z.string().min(1)).min(1),
      office_name: z.string().min(1),
      office_action: z.string().min(1),
      payout_note: z.string().min(1),
      tiers: z.object({
        le_30k: TierRuleSchema,
        "30k_to_200k": TierRuleSchema,
        gt_200k: TierRuleSchema,
      }),
    }),
    ufaa_beneficiary: RuleMetadataSchema.extend({
      required_documents: z.array(z.string().min(1)).min(1),
      conditional_documents: z.array(
        z.object({
          document_id: z.string().min(1),
          condition: z.string().min(1),
        })
      ),
      estate_authority_options: z.array(DocumentOptionRuleSchema).min(1),
      office_name: z.string().min(1),
      office_action: z.string().min(1),
    }),
  })
  .superRefine((rules, ctx) => {
    // Every document referenced anywhere must be defined — catches typos at load time.
    const known = new Set(Object.keys(rules.documents));
    const referenced = [
      ...rules.deceased_safaricom.always_required,
      ...Object.values(rules.deceased_safaricom.tiers).flatMap((t) =>
        t.options.flatMap((o) => o.document_ids)
      ),
      ...rules.ufaa_beneficiary.required_documents,
      ...rules.ufaa_beneficiary.conditional_documents.map((c) => c.document_id),
      ...rules.ufaa_beneficiary.estate_authority_options.flatMap(
        (o) => o.document_ids
      ),
    ];
    for (const id of referenced) {
      if (!known.has(id)) {
        ctx.addIssue({
          code: "custom",
          message: `Rules reference undefined document "${id}"`,
        });
      }
    }
  });

export type Ruleset = z.infer<typeof RulesetSchema>;

export interface ChecklistDocument {
  id: string;
  name: string;
  what_it_is: string;
  where_to_get_it: string;
  typical_issuer: string;
  bring_as: string;
  required: boolean;
  conditional_note?: string;
}

export interface DocumentOption {
  option_id: string;
  label: string;
  documents: ChecklistDocument[];
}

export interface DocumentOptionGroup {
  group_title: string;
  choose_one_of: DocumentOption[];
}

export interface DeadlineStatus {
  level: "green" | "amber" | "red" | "unknown";
  reference_date: string | null;
  reference_date_source: "last_known_activity_date" | "date_of_death" | null;
  ufaa_risk_date: string | null;
  days_remaining: number | null;
  /** 0–1: share of the 2-year dormancy window already used (null if unknown). */
  elapsed_fraction: number | null;
  label: string;
  guidance: string;
}

export interface RiskFlag {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  message: string;
  source_url?: string;
}

export interface NextOffice {
  name: string;
  action: string;
  county_note: string;
  payout_note?: string;
}

export interface ClaimPlan {
  rules_version: string;
  rules_last_verified: string;
  source_urls: string[];
  rule_id: string;
  path_name: string;
  routed_to_ufaa: boolean;
  effective_balance_band: KnownBalanceBand | null;
  unknown_balance_explanation: string | null;
  required_documents: ChecklistDocument[];
  alternative_document_groups: DocumentOptionGroup[];
  next_office_to_visit: NextOffice;
  deadline_status: DeadlineStatus;
  risk_flags: RiskFlag[];
  notes: string[];
}

export interface ClaimReadiness {
  /** 0–100 */
  percent: number;
  ready_to_visit: boolean;
  missing_required: ChecklistDocument[];
  /** The option that is complete, or the one closest to complete. */
  best_option: DocumentOption | null;
  best_option_missing: ChecklistDocument[];
  headline: string;
}
