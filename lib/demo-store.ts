"use client";

import { DEMO_CASES, DemoCaseRecord } from "@/lib/rules/demo-cases";
import { CaseStatus, CaseStatusSchema, ClaimInputSchema } from "@/lib/rules/types";

/**
 * Demo persistence: everything lives in this browser's localStorage.
 * No server ever receives case data in the demo.
 */
const STORAGE_KEY = "urithi_cases_v2";
const LEGACY_KEYS = ["urithi_cases_v1", "urithi_vault_demo_v1", "urithi_consent_v1"];

function isValidRecord(value: unknown): value is DemoCaseRecord {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    /^[a-z0-9-]{3,64}$/.test(r.id) &&
    typeof r.account_nickname === "string" &&
    typeof r.claimant_relationship === "string" &&
    Array.isArray(r.checked_doc_ids) &&
    r.checked_doc_ids.every((d) => typeof d === "string") &&
    CaseStatusSchema.safeParse(r.status).success &&
    ClaimInputSchema.safeParse(r.input).success
  );
}

function readStored(): DemoCaseRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidRecord) : [];
  } catch {
    return [];
  }
}

function writeStored(records: DemoCaseRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Storage full or blocked (private mode) — the plan still renders from memory.
  }
}

/** Stored cases first, then any demo family the user hasn't modified. */
export function loadAllCases(): DemoCaseRecord[] {
  if (typeof window === "undefined") return DEMO_CASES;
  const stored = readStored();
  const ids = new Set(stored.map((c) => c.id));
  return [...stored, ...DEMO_CASES.filter((d) => !ids.has(d.id))];
}

export function loadUserCases(): DemoCaseRecord[] {
  if (typeof window === "undefined") return [];
  const demoIds = new Set(DEMO_CASES.map((d) => d.id));
  return readStored().filter((c) => !demoIds.has(c.id));
}

export function saveCase(record: DemoCaseRecord): void {
  if (typeof window === "undefined") return;
  const stored = readStored();
  const idx = stored.findIndex((c) => c.id === record.id);
  if (idx >= 0) stored[idx] = record;
  else stored.unshift(record);
  writeStored(stored);
}

export function getCaseById(caseId: string): DemoCaseRecord | undefined {
  return loadAllCases().find((c) => c.id === caseId);
}

export function updateCaseStatus(caseId: string, status: CaseStatus): void {
  const existing = getCaseById(caseId);
  if (existing) saveCase({ ...existing, status });
}

export function toggleCheckedDocument(caseId: string, docId: string): string[] {
  const existing = getCaseById(caseId);
  if (!existing) return [];
  const next = existing.checked_doc_ids.includes(docId)
    ? existing.checked_doc_ids.filter((id) => id !== docId)
    : [...existing.checked_doc_ids, docId];
  saveCase({ ...existing, checked_doc_ids: next });
  return next;
}

/** Removes a user case; for a demo family, resets it to its original state. */
export function deleteCaseById(caseId: string): void {
  if (typeof window === "undefined") return;
  writeStored(readStored().filter((c) => c.id !== caseId));
}

export function deleteAllLocalData(): void {
  if (typeof window === "undefined") return;
  for (const key of [STORAGE_KEY, ...LEGACY_KEYS]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}
