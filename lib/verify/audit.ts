import { AuditEvent } from "./types";

/**
 * Tamper-evident audit trail: each event's hash covers the previous hash and
 * the event's own fields, so editing or deleting any past event breaks every
 * hash after it. Uses Web Crypto (browser and Node 20+).
 */

const GENESIS = "0".repeat(64);

function payload(e: AuditEvent, prevHash: string): string {
  return JSON.stringify([prevHash, e.seq, e.at, e.actor, e.action, e.detail]);
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Seals any unsealed events at the end of the trail. Sealed events are left untouched. */
export async function sealAudit(events: AuditEvent[]): Promise<AuditEvent[]> {
  const out: AuditEvent[] = [];
  let prev = GENESIS;
  for (const e of events) {
    if (e.hash && e.prevHash) {
      out.push(e);
      prev = e.hash;
      continue;
    }
    const hash = await sha256Hex(payload(e, prev));
    out.push({ ...e, prevHash: prev, hash });
    prev = hash;
  }
  return out;
}

export async function verifyAudit(events: AuditEvent[]): Promise<{ ok: boolean; brokenAt?: number }> {
  let prev = GENESIS;
  for (const [i, e] of events.entries()) {
    if (e.seq !== i || e.prevHash !== prev || e.hash !== (await sha256Hex(payload(e, prev)))) {
      return { ok: false, brokenAt: i };
    }
    prev = e.hash;
  }
  return { ok: true };
}

export async function sha256OfBytes(buf: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
