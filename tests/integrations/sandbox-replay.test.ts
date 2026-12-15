/**
 * Replays the real Daraja sandbox run of 15 Dec 2026 through the payout engine.
 * The two callback bodies in the fixture are exactly what Safaricom's sandbox posted (shortcode 600992):
 * a B2C result for KSh 10 (receipt ULF030GX4F) and the TransactionStatus answer for it.
 * Nothing here calls Safaricom; the run itself is documented in docs/SANDBOX-RUN.md.
 */
import { describe, expect, it } from "vitest";
import fixture from "../fixtures/daraja-sandbox-2026-12-15.json";
import { parseResultCallback, readStatusResult } from "@/lib/integrations/daraja";
import {
  MemoryPayoutStore,
  preparePayout,
  recordProviderReport,
  recordStatusRequested,
  recordStatusResult,
  sendPayout,
} from "@/lib/payouts/service";

const KEY = fixture.b2cResult.Result.OriginatorConversationID; // our payout key, echoed back by Daraja
const STATUS_QUERY = fixture.statusResult.Result.OriginatorConversationID; // id Daraja gave the status request
const T0 = Date.UTC(2026, 11, 15, 19, 18);

describe("real Daraja sandbox run, replayed through the engine", () => {
  it("parses Safaricom's own bodies: completed, KSh 10, the same receipt in both", () => {
    const b2c = parseResultCallback(fixture.b2cResult)!;
    const status = readStatusResult(parseResultCallback(fixture.statusResult)!);
    expect(b2c.resultCode).toBe(0);
    expect(status).toMatchObject({ completed: true, amountCents: 1000, receipt: "ULF030GX4F" });
  });

  it("confirms only after the status answer, with one balanced ledger pair and no phone number in it", async () => {
    const store = new MemoryPayoutStore();
    await preparePayout(store, "UR-SBX-1", { key: KEY, amountCents: 1000, msisdn: "254708374149", remarks: "Urithi sandbox check" }, T0);
    await sendPayout(store, KEY, async () => ({ kind: "accepted", conversationId: "AG_20261215_010010031bnezoc5449g", originatorConversationId: KEY }), T0);

    const reported = await recordProviderReport(store, parseResultCallback(fixture.b2cResult)!, "result", T0 + 60_000);
    expect(reported.payout!.state).not.toBe("confirmed"); // a result callback alone never confirms
    expect(reported.needsStatusQuery).toBe(true);
    expect(store.postings).toHaveLength(0);

    await recordStatusRequested(store, KEY, STATUS_QUERY, T0 + 61_000);
    const done = (await recordStatusResult(store, parseResultCallback(fixture.statusResult)!, T0 + 120_000))!;
    expect(done).toMatchObject({ state: "confirmed", receipt: "ULF030GX4F", amountCents: 1000 });
    expect(store.postings.reduce((sum, e) => sum + e.deltaCents, 0)).toBe(0);
    expect(store.postings).toHaveLength(2);
    for (const e of store.postings) expect(e.account).not.toContain("708374149");

    // Safaricom repeating either answer changes nothing.
    await recordStatusResult(store, parseResultCallback(fixture.statusResult)!, T0 + 180_000);
    await recordProviderReport(store, parseResultCallback(fixture.b2cResult)!, "result", T0 + 181_000);
    expect(store.postings).toHaveLength(2);
    expect((await store.get(KEY))!.state).toBe("confirmed");
  });
});
