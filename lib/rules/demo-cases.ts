import { CaseStatus, ClaimInput } from "./types";

export interface DemoCaseRecord {
  id: string;
  account_nickname: string;
  claimant_relationship: string;
  summary_tag: string;
  status: CaseStatus;
  checked_doc_ids: string[];
  created_at: string;
  input: ClaimInput;
}

/**
 * Four synthetic families (no real personal data). Each one shows a different
 * branch of the death rules:
 *  1. ≤ KSh 30k, plenty of time         → chief's letter route, green clock
 *  2. KSh 30k–200k, 20 months in         → DCC / Public Trustee route, amber clock
 *  3. > KSh 200k, 2+ years untouched     → routed to UFAA, red clock
 *  4. Balance unknown, will exists       → strictest tier shown, Grant of Probate
 */
export const DEMO_CASES: DemoCaseRecord[] = [
  {
    id: "demo-amina-30k-200k",
    account_nickname: "Baba's account (Demo)",
    claimant_relationship: "Daughter",
    summary_tag: "KSh 30,001 – 200,000 · Clock running out",
    status: "documents_gathering",
    checked_doc_ids: ["death_certificate", "claimant_id"],
    created_at: "2026-11-01",
    input: {
      approx_balance_band: "30k_to_200k",
      has_will: "no",
      date_of_death: "2025-04",
      last_known_activity_date: "2025-04-12",
      already_has_grant: "no",
      county: "Kisumu",
    },
  },
  {
    id: "demo-wanjiku-le-30k",
    account_nickname: "Mum's account (Demo)",
    claimant_relationship: "Son",
    summary_tag: "Up to KSh 30,000 · On track",
    status: "not_started",
    checked_doc_ids: ["death_certificate"],
    created_at: "2026-10-12",
    input: {
      approx_balance_band: "le_30k",
      has_will: "no",
      date_of_death: "2026-08",
      last_known_activity_date: "2026-08-03",
      already_has_grant: "no",
      county: "Kiambu",
    },
  },
  {
    id: "demo-otieno-ufaa",
    account_nickname: "Mzee Otieno's account (Demo)",
    claimant_relationship: "Son",
    summary_tag: "Above KSh 200,000 · Sent to UFAA",
    status: "routed_to_ufaa",
    checked_doc_ids: ["kra_pin_certificate"],
    created_at: "2026-09-05",
    input: {
      approx_balance_band: "gt_200k",
      has_will: "yes",
      date_of_death: "2024-06",
      last_known_activity_date: "2024-05-10",
      already_has_grant: "yes",
      county: "Nairobi",
    },
  },
  {
    id: "demo-chebet-unknown",
    account_nickname: "Grandma Chebet's account (Demo)",
    claimant_relationship: "Grandchild",
    summary_tag: "Balance unknown · Will left",
    status: "not_started",
    checked_doc_ids: [],
    created_at: "2026-11-28",
    input: {
      approx_balance_band: "unknown",
      has_will: "yes",
      date_of_death: "2026-02",
      already_has_grant: "no",
      county: "Uasin Gishu",
    },
  },
];

export function getDemoCaseById(caseId: string): DemoCaseRecord | undefined {
  return DEMO_CASES.find((c) => c.id === caseId);
}
