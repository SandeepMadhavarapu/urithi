import { NextResponse, type NextRequest } from "next/server";
import { CALLBACK_ACK, callbackSecretMatches, ipAllowed, parseResultCallback, requestStatus } from "@/lib/integrations/daraja";
import { payoutRuntime } from "@/lib/payouts/runtime";
import { recordProviderReport, recordStatusRequested, recordStatusResult } from "@/lib/payouts/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = new Set(["b2c-result", "b2c-timeout", "status-result", "status-timeout"]);
const MAX_BODY = 16_384;

/**
 * Daraja result callbacks. Unsigned by design on Safaricom's side, so:
 *  secret in the path (constant-time), optional source-IP allowlist, strict body parsing,
 *  correlation to a payout we created, and a status query before anything is confirmed.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ kind: string; secret: string }> }) {
  const { kind, secret } = await ctx.params;
  let rt;
  try {
    rt = payoutRuntime();
  } catch {
    return NextResponse.json({ error: "Payouts misconfigured" }, { status: 503 });
  }
  if (!rt || !KINDS.has(kind) || !callbackSecretMatches(rt.cfg, secret)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (!ipAllowed(ip, rt.cidrs)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const result = parseResultCallback(json);
  if (!result) return NextResponse.json({ error: "Not a Daraja result" }, { status: 400 });

  const now = Date.now();
  if (kind === "b2c-result" || kind === "b2c-timeout") {
    const { payout, needsStatusQuery } = await recordProviderReport(rt.store, result, kind === "b2c-timeout" ? "timeout" : "result", now);
    if (payout && needsStatusQuery) {
      const q = await requestStatus(rt.cfg, rt.http, payout.key, payout.reported?.receipt, now);
      if (q.kind === "requested") await recordStatusRequested(rt.store, payout.key, q.queryId, now);
      // If the status request fails, the scheduled reconciler retries it. Nothing is confirmed meanwhile.
    }
  } else if (kind === "status-result") {
    await recordStatusResult(rt.store, result, now);
  }
  // status-timeout: the reconciler will ask again.
  return NextResponse.json(CALLBACK_ACK);
}
