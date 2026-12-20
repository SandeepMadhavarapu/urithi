import { NextResponse, type NextRequest } from "next/server";
import { CALLBACK_ACK, callbackSecretMatches, ipAllowed, parseResultCallback, requestStatus } from "@/lib/integrations/daraja";
import { databasePool, payoutRuntime } from "@/lib/payouts/runtime";
import { PgRateLimitStore } from "@/lib/security/pg-rate-limit";
import { MemoryRateLimitStore, clientIp, rateLimitConfig, rateLimitHeaders, type RateLimitStore } from "@/lib/security/rate-limit";
import { PayoutConflictError, recordProviderReport, recordStatusRequested, recordStatusResult, withConflictRetry } from "@/lib/payouts/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = new Set(["b2c-result", "b2c-timeout", "status-result", "status-timeout"]);
const MAX_BODY = 16_384;

// Shared limit for the money routes: in Postgres when there is a database (every instance sees the same
// buckets), otherwise in this process. Checked before anything else, so the secret path can't be guessed
// by brute force and a flood never reaches the payout engine.
const memoryBuckets = new MemoryRateLimitStore();
let pgBuckets: PgRateLimitStore | undefined;
function limiter(): RateLimitStore {
  const pool = databasePool();
  return pool ? (pgBuckets ??= new PgRateLimitStore(pool)) : memoryBuckets;
}

/** Reads the body but stops at `max` bytes, so a huge upload is refused without ever being held in memory. */
async function readCapped(req: NextRequest, max: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Daraja result callbacks. Unsigned by design on Safaricom's side, so:
 *  secret in the path (constant-time), optional source-IP allowlist, strict body parsing,
 *  correlation to a payout we created, and a status query before anything is confirmed.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ kind: string; secret: string }> }) {
  const limits = rateLimitConfig(process.env);
  // The caller's address comes only from the header our own proxy sets, counted from the right (never the
  // client-written left end of X-Forwarded-For). Used for both the rate limit and the IP allowlist.
  const ip = clientIp((n) => req.headers.get(n), limits.ipHeader, limits.ipHops);
  if (limits.enabled) {
    const d = await limiter().hit(ip ?? "unknown", limits.payoutCallback, Date.now());
    if (!d.allowed) {
      console.warn(JSON.stringify({ event: "rate_limited", scope: "payout-callback" }));
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: rateLimitHeaders(d, limits.payoutCallback) });
    }
  }
  const { kind, secret } = await ctx.params;
  let rt;
  try {
    rt = payoutRuntime();
  } catch {
    return NextResponse.json({ error: "Payouts misconfigured" }, { status: 503 });
  }
  if (!rt || !KINDS.has(kind) || !callbackSecretMatches(rt.cfg, secret)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!ipAllowed(ip, rt.cidrs)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const text = await readCapped(req, MAX_BODY);
  if (text === null) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const result = parseResultCallback(json);
  if (!result) return NextResponse.json({ error: "Not a Daraja result" }, { status: 400 });

  const now = Date.now();
  try {
    if (kind === "b2c-result" || kind === "b2c-timeout") {
      const { payout, needsStatusQuery } = await withConflictRetry(() => recordProviderReport(rt.store, result, kind === "b2c-timeout" ? "timeout" : "result", now));
      if (payout && needsStatusQuery) {
        const q = await requestStatus(rt.cfg, rt.http, payout.key, payout.reported?.receipt, now);
        if (q.kind === "requested") await withConflictRetry(() => recordStatusRequested(rt.store, payout.key, q.queryId, now));
        // If the status request fails, the scheduled reconciler retries it. Nothing is confirmed meanwhile.
      }
    } else if (kind === "status-result") {
      await withConflictRetry(() => recordStatusResult(rt.store, result, now));
    }
  } catch (e) {
    // Still racing after retries: acknowledge anyway. Nothing was confirmed by this request, and the
    // reconciler re-asks for the status of anything left open, so no answer is lost by acking here.
    if (!(e instanceof PayoutConflictError)) throw e;
  }
  // status-timeout: the reconciler will ask again.
  return NextResponse.json(CALLBACK_ACK);
}
