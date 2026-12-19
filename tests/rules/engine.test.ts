import { describe, expect, it } from "vitest";
import {
  calculateDeadlineStatus,
  classifyBalanceBand,
  computeReadiness,
  evaluateClaim,
  parsePartialIsoDate,
} from "@/lib/rules/engine";
import { loadRuleset } from "@/lib/rules/loader";
import { DEMO_CASES } from "@/lib/rules/demo-cases";
import { ClaimInput, RulesetSchema } from "@/lib/rules/types";

const AS_OF = new Date(Date.UTC(2026, 11, 11)); // 2026-12-11

const base: ClaimInput = {
  approx_balance_band: "le_30k",
  has_will: "no",
  last_known_activity_date: "2026-06-01",
  already_has_grant: "no",
  county: "Nairobi",
};

const optionIds = (input: ClaimInput) =>
  evaluateClaim(input, { asOfDate: AS_OF }).alternative_document_groups.flatMap(
    (g) => g.choose_one_of.map((o) => o.option_id)
  );

describe("ruleset integrity", () => {
  it("loads, validates and is death-only", () => {
    const rules = loadRuleset();
    expect(rules.version).toBe("1.2.0");
    expect(rules).not.toHaveProperty("incapacitated");
    expect(rules).not.toHaveProperty("phone_line");
  });

  it("every rule carries a source URL and a verification date", () => {
    const rules = loadRuleset();
    const all = [
      rules.dormancy,
      rules.deceased_safaricom,
      rules.ufaa_beneficiary,
      ...Object.values(rules.deceased_safaricom.tiers),
      ...rules.safety_rules,
    ];
    for (const r of all) {
      expect(r.source_url).toMatch(/^https:\/\//);
      expect(r.last_verified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("rejects a ruleset that references an undefined document", () => {
    const broken = structuredClone(loadRuleset()) as Record<string, any>;
    broken.deceased_safaricom.always_required.push("does_not_exist");
    expect(() => RulesetSchema.parse(broken)).toThrow(/undefined document/);
  });
});

describe("balance band boundaries (Safaricom tiers)", () => {
  it.each([
    [1, "le_30k"],
    [30_000, "le_30k"],
    [30_001, "30k_to_200k"],
    [200_000, "30k_to_200k"],
    [200_001, "gt_200k"],
    [null, "unknown"],
    [0, "unknown"],
  ] as const)("KSh %s → %s", (amount, band) => {
    expect(classifyBalanceBand(amount)).toBe(band);
  });

  it("rejects negative or non-finite balances", () => {
    expect(() => classifyBalanceBand(-1)).toThrow(RangeError);
    expect(() => classifyBalanceBand(Number.NaN)).toThrow(RangeError);
  });
});

describe("Safaricom next-of-kin tiers", () => {
  it("≤ 30k offers all four options, including affidavit + chief's letter", () => {
    expect(optionIds(base)).toEqual([
      "affidavit_plus_chief",
      "dcc_or_cc_letter",
      "public_trustee_letter",
      "grant_or_letters",
    ]);
  });

  it("30k–200k drops the chief's-letter option", () => {
    const ids = optionIds({ ...base, approx_balance_band: "30k_to_200k" });
    expect(ids).not.toContain("affidavit_plus_chief");
    expect(ids).toEqual([
      "dcc_cc_or_public_trustee",
      "public_trustee_letter",
      "grant_or_letters",
    ]);
  });

  it("> 200k accepts only a court grant", () => {
    expect(optionIds({ ...base, approx_balance_band: "gt_200k" })).toEqual([
      "grant_or_letters_only",
    ]);
  });

  it("always requires the claim form, death certificate and claimant ID", () => {
    const plan = evaluateClaim(base, { asOfDate: AS_OF });
    expect(plan.required_documents.map((d) => d.id)).toEqual([
      "safaricom_nok_form",
      "death_certificate",
      "claimant_id",
    ]);
    expect(plan.next_office_to_visit.payout_note).toMatch(
      /registered M-PESA account/
    );
  });

  it("unknown balance shows the strictest tier and explains why", () => {
    const plan = evaluateClaim(
      { ...base, approx_balance_band: "unknown" },
      { asOfDate: AS_OF }
    );
    expect(plan.effective_balance_band).toBe("gt_200k");
    expect(plan.unknown_balance_explanation).toMatch(/strictest tier/);
  });

  it.each([
    ["yes", /Grant of Probate \(because there is a will\)/],
    ["no", /Letters of Administration \(because there is no will\)/],
    ["unknown", /if there is a will.*if there is no will/],
  ] as const)("> 200k with will=%s names the right court document", (will, re) => {
    const plan = evaluateClaim(
      { ...base, approx_balance_band: "gt_200k", has_will: will },
      { asOfDate: AS_OF }
    );
    expect(plan.notes.join(" ")).toMatch(re);
  });

  it("an existing grant is acknowledged instead of asking for one", () => {
    const plan = evaluateClaim(
      { ...base, approx_balance_band: "gt_200k", already_has_grant: "yes" },
      { asOfDate: AS_OF }
    );
    expect(plan.notes.join(" ")).toMatch(/already have a court grant/);
  });

  it("always shows the PIN-misuse and anti-phishing warnings", () => {
    const ids = evaluateClaim(base, { asOfDate: AS_OF }).risk_flags.map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining(["safety-no-pin-withdrawal", "safety-never-asks-pin"])
    );
  });

  it("rejects unknown fields (no smuggling of names or IDs)", () => {
    expect(() =>
      evaluateClaim({ ...base, national_id: "12345678" } as unknown as ClaimInput)
    ).toThrow();
  });
});

describe("2-year dormancy clock", () => {
  it("green when more than 6 months remain", () => {
    const s = calculateDeadlineStatus("2026-06-01", undefined, AS_OF);
    expect(s.level).toBe("green");
    expect(s.ufaa_risk_date).toBe("2028-06-01");
  });

  it("amber within 183 days", () => {
    const s = calculateDeadlineStatus("2025-04-12", undefined, AS_OF);
    expect(s.level).toBe("amber");
    expect(s.days_remaining).toBe(122);
  });

  it("turns amber on exactly the 183rd day before remittance, not a day later", () => {
    const edge = calculateDeadlineStatus("2025-06-12", undefined, AS_OF);
    expect(edge.days_remaining).toBe(183);
    expect(edge.level).toBe("amber");
    const dayBefore = calculateDeadlineStatus("2025-06-13", undefined, AS_OF);
    expect(dayBefore.days_remaining).toBe(184);
    expect(dayBefore.level).toBe("green");
  });

  it("amber exactly on the remittance day (0 days left)", () => {
    expect(calculateDeadlineStatus("2024-12-11", undefined, AS_OF).level).toBe("amber");
  });

  it("red one day after the remittance date", () => {
    const s = calculateDeadlineStatus("2024-12-10", undefined, AS_OF);
    expect(s.level).toBe("red");
    expect(s.days_remaining).toBe(-1);
  });

  it("falls back to month of death and flags it as an estimate", () => {
    const s = calculateDeadlineStatus(undefined, "2026-02", AS_OF);
    expect(s.reference_date).toBe("2026-02-01");
    expect(s.reference_date_source).toBe("date_of_death");
    expect(s.guidance).toMatch(/estimate/);
  });

  it("prefers last activity over death date", () => {
    const s = calculateDeadlineStatus("2026-01-15", "2025-12", AS_OF);
    expect(s.reference_date_source).toBe("last_known_activity_date");
  });

  it("unknown when no date is given — and the plan tells them to check UFAA first", () => {
    const input = { ...base, last_known_activity_date: undefined };
    const plan = evaluateClaim(input, { asOfDate: AS_OF });
    expect(plan.deadline_status.level).toBe("unknown");
    expect(plan.risk_flags.map((f) => f.id)).toContain("dormancy-date-unknown");
  });

  it("handles 29 February (clamps to 28 Feb in non-leap years)", () => {
    const s = calculateDeadlineStatus("2024-02-29", undefined, AS_OF);
    expect(s.ufaa_risk_date).toBe("2026-02-28");
  });

  it("elapsed fraction runs from 0 to 1", () => {
    expect(calculateDeadlineStatus("2026-12-11", undefined, AS_OF).elapsed_fraction).toBe(0);
    expect(calculateDeadlineStatus("2023-01-01", undefined, AS_OF).elapsed_fraction).toBe(1);
  });

  it("rejects impossible calendar dates", () => {
    expect(() => parsePartialIsoDate("2026-02-30")).toThrow(RangeError);
  });
});

describe("UFAA routing", () => {
  const ufaaInput: ClaimInput = { ...base, last_known_activity_date: "2024-05-10" };

  it("routes to UFAA Form 4B once the window has passed", () => {
    const plan = evaluateClaim(ufaaInput, { asOfDate: AS_OF });
    expect(plan.routed_to_ufaa).toBe(true);
    expect(plan.rule_id).toBe("ke-ufaa-beneficiary-claim");
    expect(plan.required_documents.map((d) => d.id)).toEqual(
      expect.arrayContaining(["ufaa_form_4b", "ufaa_form_5", "kra_pin_certificate"])
    );
  });

  it("name-discrepancy affidavit is optional", () => {
    const plan = evaluateClaim(ufaaInput, { asOfDate: AS_OF });
    const affidavit = plan.required_documents.find(
      (d) => d.id === "name_discrepancy_affidavit"
    );
    expect(affidavit?.required).toBe(false);
  });

  it("accepts either a High Court confirmation or summary administration", () => {
    expect(optionIds(ufaaInput)).toEqual([
      "high_court_confirmation",
      "summary_administration",
    ]);
  });
});

describe("claim readiness", () => {
  const plan = evaluateClaim(
    { ...base, approx_balance_band: "30k_to_200k" },
    { asOfDate: AS_OF }
  );

  it("0% with nothing ticked", () => {
    const r = computeReadiness(plan, []);
    expect(r.percent).toBe(0);
    expect(r.ready_to_visit).toBe(false);
  });

  it("not ready with only the core documents", () => {
    const r = computeReadiness(plan, ["safaricom_nok_form", "death_certificate", "claimant_id"]);
    expect(r.ready_to_visit).toBe(false);
    expect(r.percent).toBe(75);
    expect(r.headline).toMatch(/1 document still missing/);
  });

  it("ready once core documents and one full option are ticked", () => {
    const r = computeReadiness(plan, [
      "safaricom_nok_form",
      "death_certificate",
      "claimant_id",
      "public_trustee_letter",
    ]);
    expect(r.ready_to_visit).toBe(true);
    expect(r.percent).toBe(100);
  });

  it("a half-finished two-document option counts as half", () => {
    const low = evaluateClaim(base, { asOfDate: AS_OF });
    const r = computeReadiness(low, [
      "safaricom_nok_form",
      "death_certificate",
      "claimant_id",
      "chief_letter",
    ]);
    expect(r.ready_to_visit).toBe(false);
    expect(r.best_option?.option_id).toBe("affidavit_plus_chief");
    expect(r.best_option_missing.map((d) => d.id)).toEqual(["affidavit_claimant"]);
  });

  it("optional UFAA documents never block readiness", () => {
    const ufaa = evaluateClaim(
      { ...base, last_known_activity_date: "2024-05-10" },
      { asOfDate: AS_OF }
    );
    const r = computeReadiness(ufaa, [
      "ufaa_form_4b",
      "ufaa_form_5",
      "certified_id_copy",
      "kra_pin_certificate",
      "ufaa_payment_details_form",
      "holder_remittance_letter",
      "certificate_summary_admin",
    ]);
    expect(r.ready_to_visit).toBe(true);
  });
});

describe("demo families", () => {
  it("cover the four death branches", () => {
    const plans = DEMO_CASES.map((c) => evaluateClaim(c.input, { asOfDate: AS_OF }));
    expect(plans.map((p) => p.deadline_status.level)).toEqual([
      "amber",
      "green",
      "red",
      "green",
    ]);
    expect(plans[2]!.routed_to_ufaa).toBe(true);
    expect(plans[3]!.unknown_balance_explanation).not.toBeNull();
  });
});

describe("plain-language explanations", () => {
  it("exist in English and Kiswahili for every rule the engine can return", async () => {
    const { PLAIN_LANGUAGE } = await import("@/lib/rules/explanations");
    const rules = loadRuleset();
    const ids = [
      ...Object.values(rules.deceased_safaricom.tiers).map((t) => t.id),
      rules.ufaa_beneficiary.id,
    ];
    for (const id of ids) {
      expect(PLAIN_LANGUAGE[id]?.en.length).toBeGreaterThan(40);
      expect(PLAIN_LANGUAGE[id]?.sw.length).toBeGreaterThan(40);
    }
  });
});

describe("defensive paths", () => {
  it("throws on a document ID missing from a hand-built ruleset", () => {
    const rules = structuredClone(loadRuleset());
    delete (rules.documents as Record<string, unknown>).claimant_id;
    expect(() => evaluateClaim(base, { asOfDate: AS_OF, ruleset: rules })).toThrow(/Unknown document ID/);
  });

  it("uses today's date when none is given", () => {
    expect(evaluateClaim(base).deadline_status.level).toMatch(/green|amber|red/);
    expect(calculateDeadlineStatus("2020-01-01", undefined).level).toBe("red");
  });

  it("UFAA route keeps a known balance band and nulls an unknown one", () => {
    const old = { ...base, last_known_activity_date: "2024-01-01" };
    expect(evaluateClaim(old, { asOfDate: AS_OF }).effective_balance_band).toBe("le_30k");
    expect(
      evaluateClaim({ ...old, approx_balance_band: "unknown" }, { asOfDate: AS_OF }).effective_balance_band
    ).toBeNull();
  });

  it("readiness is 100% for a plan with no documents at all", () => {
    const plan = evaluateClaim(base, { asOfDate: AS_OF });
    const empty = { ...plan, required_documents: [], alternative_document_groups: [] };
    expect(computeReadiness(empty, []).percent).toBe(100);
  });

  it("readiness on the UFAA route names UFAA as the office", () => {
    const plan = evaluateClaim({ ...base, last_known_activity_date: "2024-01-01" }, { asOfDate: AS_OF });
    expect(computeReadiness(plan, []).headline).toMatch(/to UFAA/);
  });
});
