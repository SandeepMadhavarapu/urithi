import { describe, expect, it } from "vitest";
import {
  camaraSimSwap,
  kycProviderIdRegistry,
  OUTAGE_POLICY,
  registrySearchDeathRegister,
  sessionLiveness,
  simulatedSources,
} from "@/lib/integrations/identity";
import { DEMO_CLAIMANT, DEMO_DEATH_RECORD } from "@/lib/verify/simulated";
import { fakeHttp } from "./fakes";

const NOW = Date.UTC(2026, 11, 12, 9);
const token = async () => "op-token";

describe("simulated sources (the demo)", () => {
  const s = simulatedSources();
  it("label themselves as simulated and say who owns the real data", () => {
    for (const src of [s.deathRegister.source, s.idRegistry.source, s.simSwap.source, s.liveness.source]) {
      expect(src.mode).toBe("simulated");
      expect(src.authority.length).toBeGreaterThan(10);
      expect(src.docs).toMatch(/^https:\/\//);
    }
  });
  it("check the death register", async () => {
    expect((await s.deathRegister.verify({ entryNumber: DEMO_DEATH_RECORD.entryNo, deceasedNationalId: DEMO_DEATH_RECORD.deceasedNationalId }, NOW)).status).toBe("match");
    expect((await s.deathRegister.verify({ entryNumber: "DR 0000 0000", deceasedNationalId: "1" }, NOW)).reason).toMatch(/No death/);
    expect((await s.deathRegister.verify({ entryNumber: DEMO_DEATH_RECORD.entryNo, deceasedNationalId: "1" }, NOW)).reason).toMatch(/same record/);
  });
  it("check the ID registry", async () => {
    expect((await s.idRegistry.verify({ nationalId: DEMO_CLAIMANT.nationalId }, NOW)).status).toBe("match");
    expect((await s.idRegistry.verify({ nationalId: "1" }, NOW)).status).toBe("no_match");
  });
  it("check SIM swaps: Grace changed SIM 3 days ago, James did not", async () => {
    const grace = await s.simSwap.check("0712345412", "28910455", 168, NOW);
    expect(grace.status).toBe("no_match");
    expect(grace.data!.latestSimChange).not.toBeNull();
    const james = await s.simSwap.check("0712345566", DEMO_CLAIMANT.nationalId, 168, NOW);
    expect(james).toMatchObject({ status: "match", data: { swappedWithin: false, latestSimChange: null } });
  });
  it("check liveness and face match", async () => {
    const { sessionId } = await s.liveness.startSession("UR-1");
    expect(sessionId).toBe("sim:UR-1");
    expect((await s.liveness.result(`${sessionId}:face-james-05`, DEMO_CLAIMANT.nationalId, NOW)).status).toBe("match");
    expect((await s.liveness.result(sessionId, "1", NOW)).status).toBe("no_match");
  });
  it("never treat an outage as a pass", () => {
    for (const p of Object.values(OUTAGE_POLICY)) expect(["hold_and_retry", "route_in_person"]).toContain(p.onUnavailable);
  });
});

describe("live death register adapter (record search)", () => {
  const rec = { registrationNumber: "DR08491204", nationalId: "21489834", fullName: "Josephat Kamau Mwangi", dateOfDeath: "2026-10-14" };
  const make = (reply: Parameters<typeof fakeHttp>[0][string][number]) => {
    const f = fakeHttp({ "/registry/search": [reply] });
    return { reg: registrySearchDeathRegister({ baseUrl: "https://crs.example", getToken: token, http: f.http }), calls: f.calls };
  };
  it("matches, and sends the entry number without spaces", async () => {
    const { reg, calls } = make({ status: 200, body: { records: [rec], reference: "CRS-1" } });
    const r = await reg.verify({ entryNumber: "DR 0849 1204", deceasedNationalId: "21489834" }, NOW);
    expect(r).toMatchObject({ status: "match", reference: "CRS-1", data: { deceasedName: "Josephat Kamau Mwangi" } });
    expect(calls[0]!.body).toEqual({ event: "death", registrationNumber: "DR08491204" });
    expect(calls[0]!.headers.Authorization).toBe("Bearer op-token");
  });
  it("reports no record and an ID mismatch as no_match", async () => {
    expect((await make({ status: 200, body: { records: [] } }).reg.verify({ entryNumber: "x", deceasedNationalId: "1" }, NOW)).status).toBe("no_match");
    expect((await make({ status: 200, body: { records: [rec] } }).reg.verify({ entryNumber: "x", deceasedNationalId: "1" }, NOW)).reason).toMatch(/same record/);
  });
  it("reports outages as unavailable and refusals as rejected", async () => {
    expect((await make({ status: 503, body: {} }).reg.verify({ entryNumber: "x", deceasedNationalId: "1" }, NOW)).status).toBe("unavailable");
    expect((await make({ status: 401, body: {} }).reg.verify({ entryNumber: "x", deceasedNationalId: "1" }, NOW)).status).toBe("rejected");
    expect((await make({ status: 200, body: { wrong: true } }).reg.verify({ entryNumber: "x", deceasedNationalId: "1" }, NOW)).status).toBe("unavailable");
    expect((await make("throw").reg.verify({ entryNumber: "x", deceasedNationalId: "1" }, NOW)).status).toBe("unavailable");
  });
});

describe("live ID registry adapter (KYC provider)", () => {
  const make = (reply: Parameters<typeof fakeHttp>[0][string][number]) => {
    const f = fakeHttp({ "/kyc": [reply] });
    return kycProviderIdRegistry({
      url: "https://kyc.example/kyc",
      headers: async () => ({ Authorization: "Bearer k" }),
      toRequest: (q) => ({ country: "KE", id_type: "NATIONAL_ID", id_number: q.nationalId }),
      fromResponse: (b) => {
        const o = b as { Actions?: { Verify_ID_Number?: string }; FullName?: string; SmileJobID?: string } | null;
        if (!o || !o.Actions) return null;
        return { found: o.Actions.Verify_ID_Number === "Verified", fullName: o.FullName, reference: o.SmileJobID };
      },
      http: f.http,
    });
  };
  it("maps a verified answer and a not-found answer", async () => {
    expect(await make({ status: 200, body: { Actions: { Verify_ID_Number: "Verified" }, FullName: "Grace Wanjiku Kamau", SmileJobID: "J1" } }).verify({ nationalId: "28910455" }, NOW)).toMatchObject({ status: "match", reference: "J1" });
    expect((await make({ status: 200, body: { Actions: { Verify_ID_Number: "Not Verified" } } }).verify({ nationalId: "28910455" }, NOW)).status).toBe("no_match");
  });
  it("refuses bad input before calling, and reports outages", async () => {
    expect((await make({ status: 200, body: {} }).verify({ nationalId: "12ab" }, NOW)).status).toBe("rejected");
    expect((await make({ status: 429, body: {} }).verify({ nationalId: "28910455" }, NOW)).status).toBe("unavailable");
    expect((await make({ status: 200, body: { junk: 1 } }).verify({ nationalId: "28910455" }, NOW)).status).toBe("unavailable");
  });
});

describe("live SIM-swap adapter (GSMA CAMARA)", () => {
  const make = (check: Parameters<typeof fakeHttp>[0][string][number], date: Parameters<typeof fakeHttp>[0][string][number]) => {
    const f = fakeHttp({ "/check": [check], "/retrieve-date": [date] });
    return { sim: camaraSimSwap({ baseUrl: "https://op.example/sim-swap/v1", getToken: token, http: f.http }), calls: f.calls };
  };
  it("sends E.164 and the window in hours, and reads both endpoints", async () => {
    const { sim, calls } = make({ status: 200, body: { swapped: true } }, { status: 200, body: { latestSimChange: "2026-12-09T08:00:00Z" } });
    const r = await sim.check("0712345412", "28910455", 168, NOW);
    expect(r).toMatchObject({ status: "no_match", data: { swappedWithin: true, latestSimChange: "2026-12-09T08:00:00Z" } });
    expect(calls[0]!.body).toEqual({ phoneNumber: "+254712345412", maxAge: 168 });
    expect(calls[1]!.body).toEqual({ phoneNumber: "+254712345412" });
  });
  it("still answers when retrieve-date is unavailable or odd", async () => {
    expect((await make({ status: 200, body: { swapped: false } }, { status: 503 }).sim.check("0712345412", "x", 24, NOW)).data!.latestSimChange).toBeNull();
    expect((await make({ status: 200, body: { swapped: false } }, { status: 200, body: { latestSimChange: 5 } }).sim.check("0712345412", "x", 24, NOW)).status).toBe("match");
  });
  it("treats operator errors honestly", async () => {
    expect((await make({ status: 503 }, { status: 503 }).sim.check("0712345412", "x", 24, NOW)).status).toBe("unavailable");
    expect((await make({ status: 403 }, { status: 403 }).sim.check("0712345412", "x", 24, NOW)).status).toBe("rejected");
    expect((await make({ status: 200, body: { swapped: "yes" } }, { status: 200 }).sim.check("0712345412", "x", 24, NOW)).status).toBe("unavailable");
    expect((await make({ status: 200 }, { status: 200 }).sim.check("0812345412", "x", 24, NOW)).status).toBe("rejected");
    expect((await make({ status: 200 }, { status: 200 }).sim.check("0712345412", "x", 0, NOW)).status).toBe("rejected");
  });
});

describe("live liveness adapter (session model)", () => {
  const make = (fetchResult: Awaited<ReturnType<Parameters<typeof sessionLiveness>[0]["fetch"]>> | Error) =>
    sessionLiveness({
      create: async (k) => `sess-${k}`,
      fetch: async () => {
        if (fetchResult instanceof Error) throw fetchResult;
        return fetchResult;
      },
    });
  it("passes only above both thresholds", async () => {
    expect((await make({ status: "SUCCEEDED" }).startSession("UR-1")).sessionId).toBe("sess-UR-1");
    expect((await make({ status: "SUCCEEDED", confidence: 99, faceMatchScore: 97, faceHash: "h" }).result("s", "1", NOW)).status).toBe("match");
    expect((await make({ status: "SUCCEEDED", confidence: 80, faceMatchScore: 97, faceHash: "h" }).result("s", "1", NOW)).status).toBe("no_match");
    expect((await make({ status: "SUCCEEDED", confidence: 99, faceMatchScore: 60, faceHash: "h" }).result("s", "1", NOW)).status).toBe("no_match");
    expect((await make({ status: "SUCCEEDED" }).result("s", "1", NOW)).data).toEqual({ confidence: 0, faceMatchScore: 0, faceHash: "" });
  });
  it("reports failed, expired and unfinished sessions without passing them", async () => {
    expect((await make({ status: "FAILED" }).result("s", "1", NOW)).status).toBe("rejected");
    expect((await make({ status: "EXPIRED" }).result("s", "1", NOW)).status).toBe("unavailable");
    expect((await make({ status: "IN_PROGRESS" }).result("s", "1", NOW)).status).toBe("unavailable");
    await expect(make(new TypeError("sdk bug")).result("s", "1", NOW)).rejects.toThrow(TypeError);
  });
});
