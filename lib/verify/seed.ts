import {
  approve,
  attachDeathRecord,
  attachIdentity,
  checkSimSwap,
  closeNoticeWindow,
  createPayoutInstruction,
  newClaim,
  recordKinResponse,
  recordPayoutResult,
  submitClaim,
} from "./engine";
import { identityCheck, lastSimChangeAt, lookupCitizen, lookupDeathRecord, walletBalanceFor } from "./simulated";
import { Claim, Relationship } from "./types";

/**
 * Demo claims, built by running the real state machine so every seeded
 * claim (and its audit trail) is one the engine itself could produce.
 */

const DAY = 86_400_000;

function start(id: string, at: number, claimantId: string, relationship: Relationship, entryNo: string, deceasedId: string, faceHash: string, score: number, faces: Map<string, string>): Claim {
  const person = lookupCitizen(claimantId)!;
  let c = newClaim({ id, now: at, claimant: { name: person.name, nationalId: person.nationalId, msisdn: person.msisdn }, relationship, balanceBand: "up_to_30k" });
  c = attachDeathRecord(c, lookupDeathRecord(entryNo, deceasedId, at + 60_000));
  c = attachIdentity(c, identityCheck(claimantId, { faceHash, score }, at + 120_000), faces);
  faces.set(faceHash, id);
  return c;
}

function kin(...people: [string, string, string][]) {
  return people.map(([name, relationship, msisdn], i) => ({ id: `k${i + 1}`, name, relationship, msisdn }));
}

export function buildSeed(now: number): Claim[] {
  const faces = new Map<string, string>();

  // Paid last month: Kevin, for his mother Agnes.
  let paid = start("UR-8390", now - 30 * DAY, "33210984", "child", "DR04418865", "7712093", "face-shared-77", 95, faces);
  paid = submitClaim(paid, { declarationAccepted: true, kin: kin(["Ruth Koech", "Sister", "0701223344"]), walletBalanceCents: walletBalanceFor("7712093"), now: now - 30 * DAY + 300_000 });
  paid = recordKinResponse(paid, "k1", "ok", undefined, now - 28 * DAY);
  paid = closeNoticeWindow(paid, now - 23 * DAY + 400_000);
  paid = approve(paid, "staff:amina.o", now - 22 * DAY);
  paid = approve(paid, "staff:peter.k", now - 22 * DAY + 3_600_000);
  paid = createPayoutInstruction(paid, now - 22 * DAY + 3_700_000);
  paid = recordPayoutResult(paid, { idempotencyKey: paid.payout!.idempotencyKey, receipt: "SIM7QX21ZP", amountCents: paid.payout!.amountCents, msisdn: paid.payout!.msisdn, outcome: "succeeded" }, now - 22 * DAY + 3_800_000).claim;

  // Grace, for her father Josephat: notice window over, SIM swap flagged at review.
  let grace = start("UR-8419", now - 8 * DAY, "28910455", "child", "DR08491204", "21489834", "face-grace-01", 97, faces);
  grace = submitClaim(grace, {
    declarationAccepted: true,
    kin: kin(["Beatrice Mwangi", "Aunt", "0714800819"], ["Samuel Kamau", "Uncle", "0727330204"]),
    walletBalanceCents: walletBalanceFor("21489834"),
    now: now - 8 * DAY + 300_000,
  });
  grace = recordKinResponse(grace, "k1", "ok", undefined, now - 7 * DAY);
  grace = closeNoticeWindow(grace, now - 1 * DAY + 300_000);
  grace = checkSimSwap(grace, lastSimChangeAt("28910455", now), now - 3_600_000);

  // Daniel: clean, one approval already in.
  let daniel = start("UR-8415", now - 9 * DAY, "30112847", "child", "DR07733019", "10558821", "face-daniel-02", 94, faces);
  daniel = submitClaim(daniel, { declarationAccepted: true, kin: kin(["Beryl Otieno", "Sister", "0710556677"]), walletBalanceCents: walletBalanceFor("10558821"), now: now - 9 * DAY + 300_000 });
  daniel = closeNoticeWindow(daniel, now - 2 * DAY + 300_000);
  daniel = approve(daniel, "staff:amina.o", now - 2 * DAY + 7_200_000);

  // Halima: a relative objected.
  let halima = start("UR-8408", now - 4 * DAY, "27765501", "child", "DR09120587", "13300476", "face-halima-03", 92, faces);
  halima = submitClaim(halima, { declarationAccepted: true, kin: kin(["Abdi Hassan", "Brother", "0722001122"]), walletBalanceCents: walletBalanceFor("13300476"), now: now - 4 * DAY + 300_000 });
  halima = recordKinResponse(halima, "k1", "object", "Another family member is handling the estate; we need to talk first.", now - 3 * DAY);

  // Samuel: day 4 of 7.
  let samuel = start("UR-8402", now - 4 * DAY, "35540982", "child", "DR06618342", "8890213", "face-samuel-04", 96, faces);
  samuel = submitClaim(samuel, { declarationAccepted: true, kin: kin(["Esther Chepkoech", "Mother", "0712778899"]), walletBalanceCents: walletBalanceFor("8890213"), now: now - 4 * DAY + 300_000 });

  // Brian: someone else's face and a brand-new SIM. Held automatically.
  let fraud = start("UR-8397", now - 1 * DAY, "31987766", "child", "DR03381920", "11223344", "face-shared-77", 93, faces);
  fraud = checkSimSwap(fraud, lastSimChangeAt("31987766", now), now - 1 * DAY + 180_000);
  fraud = submitClaim(fraud, { declarationAccepted: true, kin: kin(["Jane Gitau", "Widow", "0700112299"]), walletBalanceCents: walletBalanceFor("11223344"), now: now - 1 * DAY + 300_000 });

  return [grace, daniel, halima, samuel, fraud, paid];
}

export function faceIndex(claims: Claim[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of [...claims].sort((a, b) => a.createdAt - b.createdAt)) {
    if (c.identity && !m.has(c.identity.faceHash)) m.set(c.identity.faceHash, c.id);
  }
  return m;
}
