import { loadRuleset } from "./loader";
import {
  BalanceBand,
  ChecklistDocument,
  ClaimInput,
  ClaimInputSchema,
  ClaimPlan,
  ClaimReadiness,
  DeadlineStatus,
  DocumentOption,
  DocumentOptionGroup,
  KnownBalanceBand,
  RiskFlag,
  Ruleset,
} from "./types";

const MS_PER_DAY = 86_400_000;

export function classifyBalanceBand(
  amountKsh: number | null | undefined
): BalanceBand {
  if (amountKsh === null || amountKsh === undefined) {
    return "unknown";
  }
  if (!Number.isFinite(amountKsh) || amountKsh < 0) {
    throw new RangeError("Balance amount must be a non-negative finite number");
  }
  if (amountKsh === 0) {
    return "unknown";
  }
  if (amountKsh <= 30_000) {
    return "le_30k";
  }
  if (amountKsh <= 200_000) {
    return "30k_to_200k";
  }
  return "gt_200k";
}

export function parsePartialIsoDate(value: string): Date {
  const parts = value.split("-").map(Number);
  const year = parts[0]!;
  const month = parts[1]!;
  const day = parts[2] ?? 1;

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${value}`);
  }
  return parsed;
}

function formatUtcDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function humanDate(date: Date): string {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function toUtcMidnight(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

function addYearsUtc(date: Date, years: number): Date {
  const targetYear = date.getUTCFullYear() + years;
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const isTargetLeap =
    (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
  const clampedDay = month === 1 && day === 29 && !isTargetLeap ? 28 : day;
  return new Date(Date.UTC(targetYear, month, clampedDay));
}

export function calculateDeadlineStatus(
  lastKnownActivityDate: string | undefined,
  dateOfDeath: string | undefined,
  asOfDate: Date = new Date(),
  ruleset: Ruleset = loadRuleset()
): DeadlineStatus {
  const years = ruleset.dormancy.years_until_remittance;
  const referenceSource = lastKnownActivityDate
    ? "last_known_activity_date"
    : dateOfDeath
      ? "date_of_death"
      : null;

  const rawRef = lastKnownActivityDate ?? dateOfDeath;
  if (!rawRef || !referenceSource) {
    return {
      level: "unknown",
      reference_date: null,
      reference_date_source: null,
      ufaa_risk_date: null,
      days_remaining: null,
      elapsed_fraction: null,
      label: "Dormancy date unknown",
      guidance: `M-PESA funds left untouched for ${years} years are sent to UFAA. Because we don't know when the account was last used, check UFAA first via ${ruleset.dormancy.ufaa_ussd} or ${ruleset.dormancy.ufaa_portal_label}, then go to Safaricom.`,
    };
  }

  const refDate = parsePartialIsoDate(rawRef);
  const riskDate = addYearsUtc(refDate, years);
  const todayUtc = toUtcMidnight(asOfDate);
  const daysRemaining = Math.round(
    (riskDate.getTime() - todayUtc.getTime()) / MS_PER_DAY
  );
  const windowDays = Math.round(
    (riskDate.getTime() - refDate.getTime()) / MS_PER_DAY
  );
  const elapsedFraction = Math.min(
    1,
    Math.max(0, (windowDays - daysRemaining) / windowDays)
  );

  const formattedRef = formatUtcDate(refDate);
  const formattedRisk = formatUtcDate(riskDate);
  const humanRisk = humanDate(riskDate);
  const estimateNote =
    referenceSource === "date_of_death"
      ? " This is an estimate from the month of passing — the real clock starts from the account's last transaction."
      : "";

  const base = {
    reference_date: formattedRef,
    reference_date_source: referenceSource,
    ufaa_risk_date: formattedRisk,
    days_remaining: daysRemaining,
    elapsed_fraction: elapsedFraction,
  } as const;

  if (daysRemaining < 0) {
    return {
      ...base,
      level: "red",
      label: "Check UFAA first",
      guidance: `The ${years}-year dormancy window passed on ${humanRisk}. The money has most likely been sent to UFAA, and Safaricom can no longer pay it out. Search UFAA via ${ruleset.dormancy.ufaa_ussd} or ${ruleset.dormancy.ufaa_portal_label}. UFAA has no deadline — the money is not lost.${estimateNote}`,
    };
  }

  if (daysRemaining <= ruleset.dormancy.amber_threshold_days) {
    return {
      ...base,
      level: "amber",
      label: `Urgent — ${daysRemaining} days left`,
      guidance: `Less than 6 months remain before ${humanRisk}, when the money may be sent to UFAA. Start gathering documents now and visit a Safaricom retail centre as soon as you can.${estimateNote}`,
    };
  }

  return {
    ...base,
    level: "green",
    label: `On track — ${daysRemaining} days left`,
    guidance: `You have until about ${humanRisk} before the money may be sent to UFAA. That is enough time to complete the Safaricom claim — but don't wait.${estimateNote}`,
  };
}

function getDocument(
  ruleset: Ruleset,
  docId: string,
  required: boolean,
  conditionalNote?: string
): ChecklistDocument {
  const def = ruleset.documents[docId];
  if (!def) {
    throw new Error(`Unknown document ID in ruleset: ${docId}`);
  }
  return {
    id: def.id,
    name: def.name,
    what_it_is: def.what_it_is,
    where_to_get_it: def.where_to_get_it,
    typical_issuer: def.typical_issuer,
    bring_as: def.bring_as,
    required,
    ...(conditionalNote ? { conditional_note: conditionalNote } : {}),
  };
}

function buildSafetyFlags(ruleset: Ruleset): RiskFlag[] {
  return ruleset.safety_rules.map((rule) => ({
    id: rule.id,
    severity: rule.severity,
    title: rule.title,
    message: rule.message,
    source_url: rule.source_url,
  }));
}

function grantLabelFor(hasWill: ClaimInput["has_will"]): string {
  if (hasWill === "yes") return "a Grant of Probate (because there is a will)";
  if (hasWill === "no") return "Letters of Administration (because there is no will)";
  return "a Grant of Probate (if there is a will) or Letters of Administration (if there is no will)";
}

export interface EvaluateOptions {
  asOfDate?: Date;
  ruleset?: Ruleset;
}

/**
 * Pure, deterministic: same input + same date + same rules = same plan.
 * No network, no storage, no AI.
 */
export function evaluateClaim(
  rawInput: ClaimInput,
  options: EvaluateOptions = {}
): ClaimPlan {
  const input = ClaimInputSchema.parse(rawInput);
  const ruleset = options.ruleset ?? loadRuleset();
  const asOfDate = options.asOfDate ?? new Date();

  const deadlineStatus = calculateDeadlineStatus(
    input.last_known_activity_date,
    input.date_of_death,
    asOfDate,
    ruleset
  );
  const riskFlags = buildSafetyFlags(ruleset);
  const baseMeta = {
    rules_version: ruleset.version,
    rules_last_verified: ruleset.last_verified,
    source_urls: [...ruleset.source_urls],
  };

  if (deadlineStatus.level === "unknown") {
    riskFlags.push({
      id: "dormancy-date-unknown",
      severity: "warning",
      title: "Check UFAA before travelling to a Safaricom shop",
      message: `We can't tell how long the account has been untouched. Dial ${ruleset.dormancy.ufaa_ussd} or search ufaa.go.ke first — if the money is already with UFAA, Safaricom cannot pay it.`,
      source_url: ruleset.dormancy.source_url,
    });
  }

  // ── Path B: funds likely remitted to UFAA ────────────────────────────────
  if (deadlineStatus.level === "red") {
    const ufaa = ruleset.ufaa_beneficiary;
    const requiredDocs = [
      ...ufaa.required_documents.map((id) => getDocument(ruleset, id, true)),
      ...ufaa.conditional_documents.map((c) =>
        getDocument(ruleset, c.document_id, false, c.condition)
      ),
    ];

    const alternativeGroups: DocumentOptionGroup[] = [
      {
        group_title: "Estate authority document — bring ANY ONE",
        choose_one_of: ufaa.estate_authority_options.map((opt) => ({
          option_id: opt.option_id,
          label: opt.label,
          documents: opt.document_ids.map((id) =>
            getDocument(ruleset, id, true)
          ),
        })),
      },
    ];

    return {
      ...baseMeta,
      rule_id: ufaa.id,
      path_name: "UFAA Beneficiary Claim (Form 4B)",
      routed_to_ufaa: true,
      effective_balance_band:
        input.approx_balance_band === "unknown"
          ? null
          : input.approx_balance_band,
      unknown_balance_explanation: null,
      required_documents: requiredDocs,
      alternative_document_groups: alternativeGroups,
      next_office_to_visit: {
        name: ufaa.office_name,
        action: ufaa.office_action,
        county_note: `From ${input.county} County you can search first via ${ruleset.dormancy.ufaa_ussd} or at ufaa.go.ke — no travel needed for the search.`,
      },
      deadline_status: deadlineStatus,
      risk_flags: riskFlags,
      notes: [
        ufaa.notes,
        `UFAA has no deadline. A fully supported beneficiary claim usually takes about ${ruleset.dormancy.beneficiary_processing_days} days.`,
        "If the UFAA search shows no record yet, ask at a Safaricom retail centre — remittance may still be pending.",
      ],
    };
  }

  // ── Path A: Safaricom next-of-kin claim ──────────────────────────────────
  const nok = ruleset.deceased_safaricom;
  const isUnknownBalance = input.approx_balance_band === "unknown";
  const effectiveBand: KnownBalanceBand = isUnknownBalance
    ? "gt_200k"
    : (input.approx_balance_band as KnownBalanceBand);
  const tier = nok.tiers[effectiveBand];

  const requiredDocs = nok.always_required.map((id) =>
    getDocument(ruleset, id, true)
  );

  const alternativeGroups: DocumentOptionGroup[] = [
    {
      group_title:
        effectiveBand === "gt_200k"
          ? "Court document — required above KSh 200,000"
          : `Supporting document for ${tier.label} — bring ANY ONE option`,
      choose_one_of: tier.options.map((opt) => ({
        option_id: opt.option_id,
        label: opt.label,
        documents: opt.document_ids.map((id) => getDocument(ruleset, id, true)),
      })),
    },
  ];

  const notes: string[] = [tier.notes];
  if (input.already_has_grant === "yes") {
    notes.push(
      "You already have a court grant, which satisfies the supporting-document requirement in every balance tier."
    );
  } else if (effectiveBand === "gt_200k") {
    notes.push(
      `For this tier you need ${grantLabelFor(input.has_will)} from the court before visiting Safaricom.`
    );
  }

  return {
    ...baseMeta,
    rule_id: tier.id,
    path_name: `Safaricom Next-of-Kin Claim · ${tier.label}`,
    routed_to_ufaa: false,
    effective_balance_band: effectiveBand,
    unknown_balance_explanation: isUnknownBalance
      ? "You don't know the balance, so Urithi shows the strictest tier (above KSh 200,000). That way your family is never turned away for missing paperwork. When you report the death at a Safaricom shop, ask which tier applies — a lower tier needs fewer documents."
      : null,
    required_documents: requiredDocs,
    alternative_document_groups: alternativeGroups,
    next_office_to_visit: {
      name: nok.office_name,
      action: nok.office_action,
      county_note: `Any Safaricom retail centre in or near ${input.county} County can take the claim.`,
      payout_note: nok.payout_note,
    },
    deadline_status: deadlineStatus,
    risk_flags: riskFlags,
    notes,
  };
}

/**
 * How ready is the family to walk into the office?
 * Ready = every required document ticked AND at least one full supporting option ticked.
 * Conditional ("if applicable") documents never block readiness.
 */
export function computeReadiness(
  plan: ClaimPlan,
  checkedDocIds: readonly string[]
): ClaimReadiness {
  const checked = new Set(checkedDocIds);
  const strictlyRequired = plan.required_documents.filter((d) => d.required);
  const missingRequired = strictlyRequired.filter((d) => !checked.has(d.id));

  const options: DocumentOption[] = plan.alternative_document_groups.flatMap(
    (g) => g.choose_one_of
  );

  let bestOption: DocumentOption | null = null;
  let bestMissing: ChecklistDocument[] = [];
  let bestScore = -1;
  for (const opt of options) {
    const have = opt.documents.filter((d) => checked.has(d.id)).length;
    const score = have / opt.documents.length;
    if (score > bestScore) {
      bestScore = score;
      bestOption = opt;
      bestMissing = opt.documents.filter((d) => !checked.has(d.id));
    }
  }

  const optionDone = options.length === 0 || bestMissing.length === 0;
  const totalSlots = strictlyRequired.length + (options.length > 0 ? 1 : 0);
  const filledSlots =
    strictlyRequired.length -
    missingRequired.length +
    (options.length > 0 ? Math.max(0, bestScore) : 0);
  const percent =
    totalSlots === 0 ? 100 : Math.round((filledSlots / totalSlots) * 100);

  const ready = missingRequired.length === 0 && optionDone;
  const office = plan.routed_to_ufaa ? "UFAA" : "a Safaricom retail centre";
  const missingCount =
    missingRequired.length + (optionDone ? 0 : bestMissing.length);

  return {
    percent: ready ? 100 : Math.min(percent, 99),
    ready_to_visit: ready,
    missing_required: missingRequired,
    best_option: bestOption,
    best_option_missing: optionDone ? [] : bestMissing,
    headline: ready
      ? `Ready — you can go to ${office}.`
      : `${missingCount} document${missingCount === 1 ? "" : "s"} still missing before you go to ${office}.`,
  };
}
