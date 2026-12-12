import { DeathRecordCheck, IdentityCheck } from "./types";

/**
 * SIMULATED external services for the concept prototype. All names, ID
 * numbers, phone numbers and balances below are invented demo data.
 *
 * In a real pilot these would be replaced by: the Civil Registration
 * Services death register, the national ID register (IPRS), the operator's
 * SIM-swap history, a certified face-match service, and the wallet ledger.
 */

const DAY = 86_400_000;

type DeathRecord = { entryNo: string; nationalId: string; name: string; dateOfDeath: string; walletBalanceCents: number };

const DEATH_REGISTER: DeathRecord[] = [
  { entryNo: "DR08491204", nationalId: "21489834", name: "Josephat Kamau Mwangi", dateOfDeath: "14 Oct 2026", walletBalanceCents: 18_450_00 },
  { entryNo: "DR07733019", nationalId: "10558821", name: "Rose Akinyi Otieno", dateOfDeath: "2 Sep 2026", walletBalanceCents: 9_200_00 },
  { entryNo: "DR09120587", nationalId: "13300476", name: "Hassan Ali Abdi", dateOfDeath: "27 Oct 2026", walletBalanceCents: 27_800_00 },
  { entryNo: "DR06618342", nationalId: "8890213", name: "Joseph Kiprop Cheruiyot", dateOfDeath: "19 Nov 2026", walletBalanceCents: 4_600_00 },
  { entryNo: "DR05502771", nationalId: "9921457", name: "Mary Wambui Njoroge", dateOfDeath: "3 Aug 2026", walletBalanceCents: 142_300_00 },
  { entryNo: "DR04418865", nationalId: "7712093", name: "Agnes Chebet Koech", dateOfDeath: "11 Jul 2026", walletBalanceCents: 12_750_00 },
  { entryNo: "DR08812345", nationalId: "12650934", name: "Lucy Njeri Waweru", dateOfDeath: "21 Nov 2026", walletBalanceCents: 6_350_00 },
  { entryNo: "DR03381920", nationalId: "11223344", name: "Peter Njoroge Gitau", dateOfDeath: "30 Nov 2026", walletBalanceCents: 21_300_00 },
];

type Citizen = { nationalId: string; name: string; msisdn: string; simChangedDaysAgo?: number };

const ID_REGISTER: Citizen[] = [
  { nationalId: "28910455", name: "Grace Wanjiku Kamau", msisdn: "0712345412", simChangedDaysAgo: 3 },
  { nationalId: "30112847", name: "Daniel Ochieng Otieno", msisdn: "0722118903" },
  { nationalId: "27765501", name: "Halima Hassan Ali", msisdn: "0733456127" },
  { nationalId: "35540982", name: "Samuel Kiprop Cheruiyot", msisdn: "0711908234" },
  { nationalId: "31987766", name: "Brian Mutua Kilonzo", msisdn: "0745667120", simChangedDaysAgo: 1 },
  { nationalId: "29873310", name: "James Waweru Mwangi", msisdn: "0723445566" },
  { nationalId: "33210984", name: "Kevin Kiplagat Koech", msisdn: "0798112233" },
];

/** Fresh demo case for "try it yourself": James claiming for his mother Lucy. */
export const DEMO_DEATH_RECORD = { entryNo: "DR 0881 2345", deceasedNationalId: "12650934" };
export const DEMO_CLAIMANT = { nationalId: "29873310" };

/** Demo selfies stand in for a camera; their "face hashes" are fixed. */
export const DEMO_SELFIES = [
  { id: "you", label: "Your live selfie (demo)", faceHash: "face-james-05", score: 96 },
  { id: "reused", label: "A face already used on another claim (fraud test)", faceHash: "face-shared-77", score: 93 },
] as const;

export function lookupDeathRecord(entryNo: string, deceasedNationalId: string, now: number): DeathRecordCheck {
  const clean = entryNo.replace(/\s+/g, "").toUpperCase();
  const byEntry = DEATH_REGISTER.find((r) => r.entryNo === clean);
  if (!byEntry) return { entryNo: clean, deceasedNationalId, outcome: "not_found", checkedAt: now };
  if (byEntry.nationalId !== deceasedNationalId.trim()) {
    return { entryNo: clean, deceasedNationalId, outcome: "mismatch", checkedAt: now };
  }
  return { entryNo: clean, deceasedNationalId, outcome: "matched", deceasedName: byEntry.name, dateOfDeath: byEntry.dateOfDeath, checkedAt: now };
}

export function walletBalanceFor(deceasedNationalId: string): number {
  return DEATH_REGISTER.find((r) => r.nationalId === deceasedNationalId)?.walletBalanceCents ?? 0;
}

export function lookupCitizen(nationalId: string): Citizen | undefined {
  return ID_REGISTER.find((c) => c.nationalId === nationalId.trim());
}

export function lastSimChangeAt(nationalId: string, now: number): number | undefined {
  const c = lookupCitizen(nationalId);
  return c?.simChangedDaysAgo === undefined ? undefined : now - c.simChangedDaysAgo * DAY;
}

export function identityCheck(nationalId: string, selfie: { faceHash: string; score: number }, now: number): IdentityCheck {
  const c = lookupCitizen(nationalId);
  return { idMatched: Boolean(c), faceMatchScore: c ? selfie.score : 0, faceHash: selfie.faceHash, checkedAt: now };
}
