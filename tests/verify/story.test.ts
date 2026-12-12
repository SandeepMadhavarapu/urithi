import { describe, expect, it } from "vitest";
import { buildStory, FRAUD_BEAT } from "@/lib/verify/story";
import { openSignals } from "@/lib/verify/engine";

describe("story mode runs Grace's claim through the real engine", () => {
  const s = buildStory();
  it("ends with Grace paid, to her own number", () => {
    expect(s.grace.status).toBe("paid");
    expect(s.grace.payout).toMatchObject({ amountCents: 18_450_00, msisdn: "0712345412", status: "succeeded" });
    expect(s.grace.approvals.map((a) => a.reviewer)).toEqual(["staff:amina.o", "staff:peter.k"]);
  });
  it("holds the stranger's claim for a reused face and a new SIM, and spots the duplicate", () => {
    expect(s.fraud.status).toBe("on_hold");
    expect(openSignals(s.fraud).map((x) => x.code).sort()).toEqual(["FACE_REUSED", "SIM_SWAP_RECENT"]);
    expect(s.duplicateOf).toBe("UR-8419");
  });
  it("maps every engine event to a story beat in order", () => {
    const main = s.events.filter((e) => e.claimId === "UR-8419");
    expect(main.map((e) => e.beat)).toEqual([...main.map((e) => e.beat)].sort((a, b) => a - b));
    expect(s.events.filter((e) => e.claimId === "UR-8420").every((e) => e.beat === FRAUD_BEAT)).toBe(true);
  });
});
