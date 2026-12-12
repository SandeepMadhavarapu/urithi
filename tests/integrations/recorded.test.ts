import { describe, expect, it } from "vitest";
import rec from "./recorded/sandbox-2026-12-12.json";
import { ipAllowed, parseResultCallback } from "@/lib/integrations/daraja";
import { MemoryPayoutStore, preparePayout, recordProviderReport, recordStatusRequested, recordStatusResult, sendPayout } from "@/lib/payouts/service";

const NOW = Date.UTC(2026, 11, 12, 6, 9);

describe("real Safaricom sandbox payloads (2026-12-12)", () => {
  it("parse with our schema", () => {
    const b2c = parseResultCallback(rec.b2cResult)!;
    expect(b2c).toMatchObject({ originatorConversationId: "sbx-23d6f7f7-3177-4228", resultCode: 8006, transactionId: "ULC030GV22", params: {} });
    expect(parseResultCallback(rec.statusResult)!.originatorConversationId).toBe(rec.statusAck.OriginatorConversationID);
  });

  it("came from an address inside the range integrators document", () => {
    expect(ipAllowed("196.201.214.200", ["196.201.214.0/24"])).toBe(true);
  });

  it("end to end: a failure report confirmed by the status check ends as failed, with no money posted", async () => {
    const store = new MemoryPayoutStore();
    await preparePayout(store, "UR-SBX", { key: "sbx-23d6f7f7-3177-4228", amountCents: 10_00, msisdn: "254708374149", remarks: "Urithi sandbox check" }, NOW);
    const sent = await sendPayout(store, "sbx-23d6f7f7-3177-4228", async () => ({ kind: "accepted", conversationId: "AG_20261212_010010030jkzzg3wtho3", originatorConversationId: "sbx-23d6f7f7-3177-4228" }), NOW);
    expect(sent.state).toBe("submitted");
    const reported = await recordProviderReport(store, parseResultCallback(rec.b2cResult)!, "result", NOW);
    expect(reported.payout!.state).toBe("result_reported");
    // Safaricom includes a TransactionID even on failure; it is not treated as a receipt.
    expect(reported.payout!.reported!.receipt).toBeUndefined();
    await recordStatusRequested(store, "sbx-23d6f7f7-3177-4228", rec.statusAck.OriginatorConversationID, NOW);
    const final = await recordStatusResult(store, parseResultCallback(rec.statusResult)!, NOW);
    expect(final!.state).toBe("failed");
    expect(store.postings).toEqual([]);
  });
});
