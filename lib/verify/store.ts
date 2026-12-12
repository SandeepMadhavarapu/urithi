import { sealAudit } from "./audit";
import { buildSeed } from "./seed";
import { Claim, ClaimSchema } from "./types";

/**
 * Demo persistence for Urithi Verify. Claims live in this browser only
 * (localStorage, with an in-memory fallback when storage is blocked).
 * Nothing is sent to any server.
 */

const KEY = "urithi_verify_v1";
let memory: Claim[] | null = null;

function read(): Claim[] | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const claims = parsed.map((c) => ClaimSchema.safeParse(c)).filter((r) => r.success).map((r) => r.data);
    return claims.length ? claims : null;
  } catch {
    return null;
  }
}

function write(claims: Claim[]): void {
  memory = claims;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(claims));
  } catch {
    // Private mode or storage full: keep working from memory.
  }
}

export async function loadClaims(now = Date.now()): Promise<Claim[]> {
  const stored = memory ?? read();
  if (stored) return stored;
  const seeded = await Promise.all(buildSeed(now).map(async (c) => ({ ...c, audit: await sealAudit(c.audit) })));
  write(seeded);
  return seeded;
}

/** Seals the claim's new audit events, then saves it (insert or replace). */
export async function saveClaim(claim: Claim): Promise<Claim[]> {
  const sealed = { ...claim, audit: await sealAudit(claim.audit) };
  const all = await loadClaims();
  const next = all.some((c) => c.id === sealed.id) ? all.map((c) => (c.id === sealed.id ? sealed : c)) : [sealed, ...all];
  write(next);
  return next;
}

export async function resetDemo(now = Date.now()): Promise<Claim[]> {
  memory = null;
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // ignore
  }
  return loadClaims(now);
}

export function nextClaimId(claims: Claim[]): string {
  const max = claims.reduce((m, c) => Math.max(m, Number(c.id.slice(3))), 8420);
  return `UR-${max + 1}`;
}
