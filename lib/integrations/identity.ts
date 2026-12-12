/**
 * Identity and records adapters. Each one has:
 *  - a Source that says who owns the data in a real deployment,
 *  - a live adapter shaped like the real contract (injected HTTP, server-only),
 *  - a simulated adapter backed by the demo register (lib/verify/simulated.ts),
 *  - an outage behaviour: "unavailable" is never a pass (see OUTAGE_POLICY).
 *
 * Access reality in Kenya (see docs/INTEGRATIONS.md for sources):
 *  - Deaths are registered by the Department of Civil Registration Services (CRS). It has
 *    online services through eCitizen but no public lookup API; access would be by agreement.
 *    The live adapter follows the record-search pattern used by OpenCRVS / DCI registries.
 *  - National ID checks against IPRS are offered by licensed KYC providers (for example
 *    Smile ID, Trinsic, Didit, MetaMap). The live adapter takes a provider mapping.
 *  - SIM-swap checks follow the GSMA CAMARA SimSwap API (POST /check, POST /retrieve-date).
 *  - Liveness follows a session model (create session, user captures, fetch result with a
 *    0-100 confidence), as in Amazon Rekognition Face Liveness.
 */
import { z } from "zod";
import { type CheckResult, classifyHttpStatus, failureResult, type HttpClient, ProviderError, requestJson, type Source, toE164 } from "./core";
import { identityCheck, lastSimChangeAt, lookupCitizen, lookupDeathRecord } from "@/lib/verify/simulated";

/* ---------------- What happens when a source is down ---------------- */

export type CheckKind = "death_record" | "national_id" | "sim_swap" | "liveness";

/** Never auto-pass. Hold and retry, or send the family to a Help Point. */
export const OUTAGE_POLICY: Record<CheckKind, { onUnavailable: "hold_and_retry" | "route_in_person"; retryAfterMinutes: number; staffNote: string }> = {
  death_record: { onUnavailable: "hold_and_retry", retryAfterMinutes: 30, staffNote: "Death register unreachable. Claim waits; nothing is assumed." },
  national_id: { onUnavailable: "hold_and_retry", retryAfterMinutes: 15, staffNote: "ID registry unreachable. Claim waits; nothing is assumed." },
  sim_swap: { onUnavailable: "hold_and_retry", retryAfterMinutes: 15, staffNote: "SIM-swap check unavailable. Treated as an open risk signal, not as clear." },
  liveness: { onUnavailable: "route_in_person", retryAfterMinutes: 0, staffNote: "Liveness service down. Family is offered a Help Point visit instead." },
};

/* ---------------- Death register ---------------- */

export type DeathRecordQuery = { entryNumber: string; deceasedNationalId: string };
export type DeathRecordFacts = { deceasedName: string; dateOfDeath: string };

export const CIVIL_REGISTRY: Source = {
  id: "civil-registry",
  name: "Death register",
  authority: "Department of Civil Registration Services (Kenya)",
  mode: "live",
  docs: "https://documentation.opencrvs.org/v1.7/technology/interoperability/record-search-clients",
};

export interface DeathRegister {
  readonly source: Source;
  verify(q: DeathRecordQuery, now: number): Promise<CheckResult<DeathRecordFacts>>;
}

export function simulatedDeathRegister(): DeathRegister {
  const source = { ...CIVIL_REGISTRY, mode: "simulated" as const };
  return {
    source,
    async verify(q, now) {
      const r = lookupDeathRecord(q.entryNumber, q.deceasedNationalId, now);
      if (r.outcome === "matched") return { source, status: "match", data: { deceasedName: r.deceasedName!, dateOfDeath: r.dateOfDeath! }, checkedAt: now, reference: `SIM-${r.entryNo.replace(/\s/g, "")}` };
      return { source, status: "no_match", reason: r.outcome === "not_found" ? "No death registered under that entry number" : "Entry number and ID do not belong to the same record", checkedAt: now };
    },
  };
}

const RegistrySearchResponse = z.object({
  records: z.array(z.object({ registrationNumber: z.string(), nationalId: z.string(), fullName: z.string(), dateOfDeath: z.string() })),
  reference: z.string().optional(),
});

/**
 * Live adapter for a record-search API (OpenCRVS / DCI pattern): OAuth client credentials,
 * then a search by registration number. The response mapping here is ours; align it with
 * the registry's real schema when an access agreement exists.
 */
export function registrySearchDeathRegister(opts: { baseUrl: string; getToken: () => Promise<string>; http: HttpClient; timeoutMs?: number }): DeathRegister {
  const source = CIVIL_REGISTRY;
  return {
    source,
    async verify(q, now) {
      try {
        const token = await opts.getToken();
        const res = await requestJson(opts.http, `${opts.baseUrl}/registry/search`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: { event: "death", registrationNumber: q.entryNumber.replace(/\s/g, "") } }, opts.timeoutMs ?? 10_000);
        if (res.status !== 200) throw new ProviderError(classifyHttpStatus(res.status), `Registry answered ${res.status}`, res.status);
        const body = RegistrySearchResponse.safeParse(res.body);
        if (!body.success) throw new ProviderError("invalid_response", "Registry answer did not match the expected shape");
        const rec = body.data.records[0];
        if (!rec) return { source, status: "no_match", reason: "No death registered under that entry number", checkedAt: now, reference: body.data.reference };
        if (rec.nationalId !== q.deceasedNationalId) return { source, status: "no_match", reason: "Entry number and ID do not belong to the same record", checkedAt: now, reference: body.data.reference };
        return { source, status: "match", data: { deceasedName: rec.fullName, dateOfDeath: rec.dateOfDeath }, checkedAt: now, reference: body.data.reference };
      } catch (e) {
        return failureResult(source, e, now);
      }
    },
  };
}

/* ---------------- National ID (IPRS through a licensed KYC provider) ---------------- */

export type IdQuery = { nationalId: string; fullName?: string };
export type IdFacts = { fullName: string; registeredMsisdn?: string };

export const ID_REGISTRY: Source = {
  id: "id-registry",
  name: "National ID registry",
  authority: "Integrated Population Registration System (IPRS), via a licensed KYC provider",
  mode: "live",
  docs: "https://usesmileid.com/countries/kenya",
};

export interface IdRegistry {
  readonly source: Source;
  verify(q: IdQuery, now: number): Promise<CheckResult<IdFacts>>;
}

export function simulatedIdRegistry(): IdRegistry {
  const source = { ...ID_REGISTRY, mode: "simulated" as const };
  return {
    source,
    async verify(q, now) {
      const p = lookupCitizen(q.nationalId);
      if (!p) return { source, status: "no_match", reason: "ID number not found", checkedAt: now };
      return { source, status: "match", data: { fullName: p.name, registeredMsisdn: p.msisdn }, checkedAt: now, reference: `SIM-ID-${q.nationalId.slice(-4)}` };
    },
  };
}

/**
 * Live adapter for an "enhanced KYC" style provider: send the ID number, get back whether it
 * exists and the registered name. Providers differ in field names, so the request and
 * response mapping are passed in. Keys stay on the server.
 */
export function kycProviderIdRegistry(opts: {
  url: string;
  headers: () => Promise<Record<string, string>>;
  toRequest: (q: IdQuery) => unknown;
  fromResponse: (body: unknown) => { found: boolean; fullName?: string; reference?: string } | null;
  http: HttpClient;
  timeoutMs?: number;
}): IdRegistry {
  const source = ID_REGISTRY;
  return {
    source,
    async verify(q, now) {
      try {
        if (!/^\d{6,10}$/.test(q.nationalId)) throw new ProviderError("invalid_input", "ID number must be 6-10 digits");
        const res = await requestJson(opts.http, opts.url, { method: "POST", headers: await opts.headers(), body: opts.toRequest(q) }, opts.timeoutMs ?? 10_000);
        if (res.status !== 200) throw new ProviderError(classifyHttpStatus(res.status), `KYC provider answered ${res.status}`, res.status);
        const mapped = opts.fromResponse(res.body);
        if (!mapped) throw new ProviderError("invalid_response", "KYC answer did not match the expected shape");
        if (!mapped.found || !mapped.fullName) return { source, status: "no_match", reason: "ID number not found", checkedAt: now, reference: mapped.reference };
        return { source, status: "match", data: { fullName: mapped.fullName }, checkedAt: now, reference: mapped.reference };
      } catch (e) {
        return failureResult(source, e, now);
      }
    },
  };
}

/* ---------------- SIM swap (GSMA CAMARA SimSwap) ---------------- */

export type SimSwapFacts = { swappedWithin: boolean; maxAgeHours: number; latestSimChange: string | null };

export const SIM_SWAP: Source = {
  id: "sim-swap",
  name: "SIM-swap check",
  authority: "Mobile network operator, via the GSMA CAMARA SimSwap API",
  mode: "live",
  docs: "https://github.com/camaraproject/SimSwap",
};

export interface SimSwapCheck {
  readonly source: Source;
  /** "match" means NO recent swap (the number looks stable). "no_match" means a swap inside the window. */
  check(phone: string, nationalId: string, maxAgeHours: number, now: number): Promise<CheckResult<SimSwapFacts>>;
}

export function simulatedSimSwap(): SimSwapCheck {
  const source = { ...SIM_SWAP, mode: "simulated" as const };
  return {
    source,
    async check(_phone, nationalId, maxAgeHours, now) {
      const at = lastSimChangeAt(nationalId, now);
      const swapped = at !== undefined && now - at <= maxAgeHours * 3_600_000;
      return { source, status: swapped ? "no_match" : "match", data: { swappedWithin: swapped, maxAgeHours, latestSimChange: at === undefined ? null : new Date(at).toISOString() }, reason: swapped ? `SIM changed within the last ${maxAgeHours} hours` : undefined, checkedAt: now };
    },
  };
}

const CamaraCheck = z.object({ swapped: z.boolean() });
const CamaraDate = z.object({ latestSimChange: z.string().nullable() });

/** Live CAMARA client. `getToken` returns an operator access token with the sim-swap scopes. */
export function camaraSimSwap(opts: { baseUrl: string; getToken: () => Promise<string>; http: HttpClient; timeoutMs?: number }): SimSwapCheck {
  const source = SIM_SWAP;
  return {
    source,
    async check(phone, _nationalId, maxAgeHours, now) {
      try {
        if (!Number.isInteger(maxAgeHours) || maxAgeHours < 1 || maxAgeHours > 2400) throw new ProviderError("invalid_input", "maxAge must be 1-2400 hours");
        const phoneNumber = toE164(phone);
        const headers = { Authorization: `Bearer ${await opts.getToken()}` };
        const c = await requestJson(opts.http, `${opts.baseUrl}/check`, { method: "POST", headers, body: { phoneNumber, maxAge: maxAgeHours } }, opts.timeoutMs ?? 8000);
        if (c.status !== 200) throw new ProviderError(classifyHttpStatus(c.status), `SIM-swap check answered ${c.status}`, c.status);
        const checked = CamaraCheck.safeParse(c.body);
        if (!checked.success) throw new ProviderError("invalid_response", "SIM-swap answer did not match the CAMARA shape");
        let latest: string | null = null;
        const d = await requestJson(opts.http, `${opts.baseUrl}/retrieve-date`, { method: "POST", headers, body: { phoneNumber } }, opts.timeoutMs ?? 8000);
        if (d.status === 200) {
          const dated = CamaraDate.safeParse(d.body);
          if (dated.success) latest = dated.data.latestSimChange;
        }
        const swapped = checked.data.swapped;
        return { source, status: swapped ? "no_match" : "match", data: { swappedWithin: swapped, maxAgeHours, latestSimChange: latest }, reason: swapped ? `SIM changed within the last ${maxAgeHours} hours` : undefined, checkedAt: now };
      } catch (e) {
        return failureResult(source, e, now);
      }
    },
  };
}

/* ---------------- Liveness and face match ---------------- */

export type LivenessFacts = { confidence: number; faceMatchScore: number; faceHash: string };

export const LIVENESS: Source = {
  id: "liveness",
  name: "Liveness and face match",
  authority: "Certified liveness provider (e.g. Amazon Rekognition Face Liveness, Smile ID SmartSelfie)",
  mode: "live",
  docs: "https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness.html",
};

/** Thresholds: below these the selfie is retaken or the family goes to a Help Point. */
export const LIVENESS_MIN_CONFIDENCE = 90;
export const FACE_MATCH_MIN_SCORE = 85;

export interface LivenessCheck {
  readonly source: Source;
  startSession(claimKey: string): Promise<{ sessionId: string }>;
  result(sessionId: string, nationalId: string, now: number): Promise<CheckResult<LivenessFacts>>;
}

/** Simulated: the session id is "sim:<claimKey>:<demo face>" so tests and the demo can pick a selfie. */
export function simulatedLiveness(): LivenessCheck {
  const source = { ...LIVENESS, mode: "simulated" as const };
  return {
    source,
    async startSession(claimKey) {
      return { sessionId: `sim:${claimKey}` };
    },
    async result(sessionId, nationalId, now) {
      const faceHash = sessionId.split(":")[2] ?? "face-unknown";
      const ic = identityCheck(nationalId, { faceHash, score: 97 }, now);
      const facts = { confidence: 99, faceMatchScore: ic.faceMatchScore, faceHash: ic.faceHash };
      const pass = ic.idMatched && facts.confidence >= LIVENESS_MIN_CONFIDENCE && facts.faceMatchScore >= FACE_MATCH_MIN_SCORE;
      return { source, status: pass ? "match" : "no_match", data: facts, reason: pass ? undefined : "Face did not match the ID photo", checkedAt: now, reference: sessionId };
    },
  };
}

/**
 * Live adapter over a session-based provider. `create` and `fetch` wrap the provider SDK on the
 * server (e.g. CreateFaceLivenessSession with ClientRequestToken = claimKey, then
 * GetFaceLivenessSessionResults and a face comparison against the ID photo).
 */
export function sessionLiveness(opts: {
  create: (claimKey: string) => Promise<string>;
  fetch: (sessionId: string, nationalId: string) => Promise<{ status: "SUCCEEDED" | "FAILED" | "EXPIRED" | "IN_PROGRESS" | "CREATED"; confidence?: number; faceMatchScore?: number; faceHash?: string }>;
}): LivenessCheck {
  const source = LIVENESS;
  return {
    source,
    async startSession(claimKey) {
      return { sessionId: await opts.create(claimKey) };
    },
    async result(sessionId, nationalId, now) {
      try {
        const r = await opts.fetch(sessionId, nationalId);
        if (r.status !== "SUCCEEDED") throw new ProviderError(r.status === "FAILED" ? "invalid_input" : "timeout", `Liveness session ${r.status.toLowerCase()}`);
        const facts = { confidence: r.confidence ?? 0, faceMatchScore: r.faceMatchScore ?? 0, faceHash: r.faceHash ?? "" };
        const pass = facts.confidence >= LIVENESS_MIN_CONFIDENCE && facts.faceMatchScore >= FACE_MATCH_MIN_SCORE && facts.faceHash !== "";
        return { source, status: pass ? "match" : "no_match", data: facts, reason: pass ? undefined : "Liveness or face match below threshold", checkedAt: now, reference: sessionId };
      } catch (e) {
        return failureResult(source, e, now);
      }
    },
  };
}

/* ---------------- Wiring ---------------- */

export type Sources = { deathRegister: DeathRegister; idRegistry: IdRegistry; simSwap: SimSwapCheck; liveness: LivenessCheck };

/** The demo wiring. A deployment swaps in live adapters one by one; the claim engine does not change. */
export function simulatedSources(): Sources {
  return { deathRegister: simulatedDeathRegister(), idRegistry: simulatedIdRegistry(), simSwap: simulatedSimSwap(), liveness: simulatedLiveness() };
}
