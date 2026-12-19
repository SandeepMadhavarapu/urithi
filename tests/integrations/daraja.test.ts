import { beforeEach, describe, expect, it } from "vitest";
import { classifyHttpStatus, failureResult, ProviderError, requestJson, toE164, toMsisdn254 } from "@/lib/integrations/core";
import {
  buildB2CRequest,
  buildStatusQuery,
  CALLBACK_ACK,
  callbackSecretMatches,
  callbackUrl,
  clearTokenCache,
  darajaConfigFromEnv,
  getAccessToken,
  ipAllowed,
  parseResultCallback,
  readStatusResult,
  requestStatus,
  submitB2C,
} from "@/lib/integrations/daraja";
import { b2cResult, CFG, fakeHttp, TOKEN } from "./fakes";

const INS = { key: "payout-UR-8419-a", amountCents: 18_450_00, msisdn: "0712345412", remarks: "Estate of Josephat Kamau Mwangi" };
const NOW = Date.UTC(2026, 11, 12, 9);

beforeEach(() => clearTokenCache());

describe("core helpers", () => {
  it("normalises Kenyan numbers and refuses others", () => {
    expect(toMsisdn254("0712 345 412")).toBe("254712345412");
    expect(toMsisdn254("+254112345678")).toBe("254112345678");
    expect(toE164("712345412")).toBe("+254712345412");
    expect(() => toMsisdn254("0812345678")).toThrow(ProviderError);
  });
  it("classifies HTTP statuses", () => {
    expect(classifyHttpStatus(401)).toBe("auth");
    expect(classifyHttpStatus(403)).toBe("auth");
    expect(classifyHttpStatus(429)).toBe("rate_limited");
    expect(classifyHttpStatus(422)).toBe("invalid_input");
    expect(classifyHttpStatus(503)).toBe("http");
  });
  it("times out instead of waiting forever, and reports network errors", async () => {
    const hang = fakeHttp({ "/x": ["hang"] });
    await expect(requestJson(hang.http, "https://h/x", { method: "GET", headers: {} }, 20)).rejects.toMatchObject({ kind: "timeout" });
    const boom = fakeHttp({ "/x": ["throw"] });
    await expect(requestJson(boom.http, "https://h/x", { method: "POST", headers: {}, body: {} }, 500)).rejects.toMatchObject({ kind: "network" });
    const odd: import("@/lib/integrations/core").HttpClient = async () => { throw "string failure"; };
    await expect(requestJson(odd, "https://h/x", { method: "GET", headers: {} }, 500)).rejects.toMatchObject({ kind: "network", message: "Network error" });
    const bad = fakeHttp({ "/x": ["badjson"] });
    expect(await requestJson(bad.http, "https://h/x", { method: "GET", headers: {} }, 500)).toEqual({ status: 200, body: null });
  });
  it("turns provider errors into honest results and rethrows bugs", () => {
    const src = { id: "s", name: "S", authority: "A", mode: "live" as const, docs: "d" };
    expect(failureResult(src, new ProviderError("timeout", "slow"), 1).status).toBe("unavailable");
    expect(failureResult(src, new ProviderError("auth", "no"), 1).status).toBe("rejected");
    expect(() => failureResult(src, new TypeError("bug"), 1)).toThrow(TypeError);
  });
});

describe("config", () => {
  it("is off without credentials and strict with them", () => {
    expect(darajaConfigFromEnv({})).toBeNull();
    const env = {
      DARAJA_CONSUMER_KEY: CFG.consumerKey,
      DARAJA_CONSUMER_SECRET: CFG.consumerSecret,
      DARAJA_SHORTCODE: CFG.shortcode,
      DARAJA_INITIATOR_NAME: CFG.initiatorName,
      DARAJA_SECURITY_CREDENTIAL: CFG.securityCredential,
      DARAJA_CALLBACK_BASE_URL: CFG.callbackBaseUrl,
      DARAJA_CALLBACK_SECRET: CFG.callbackSecret,
    };
    expect(darajaConfigFromEnv(env)?.env).toBe("sandbox");
    expect(() => darajaConfigFromEnv({ ...env, DARAJA_CALLBACK_BASE_URL: "http://insecure.example" })).toThrow();
  });
});

describe("OAuth", () => {
  it("fetches with Basic auth and caches until near expiry", async () => {
    const f = fakeHttp(TOKEN);
    expect(await getAccessToken(CFG, f.http, NOW)).toBe("tok-1234567890");
    expect(await getAccessToken(CFG, f.http, NOW + 60_000)).toBe("tok-1234567890");
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.headers.Authorization).toBe(`Basic ${Buffer.from(`${CFG.consumerKey}:${CFG.consumerSecret}`).toString("base64")}`);
    await getAccessToken(CFG, f.http, NOW + 3_600_000);
    expect(f.calls).toHaveLength(2);
  });
  it("refuses bad answers", async () => {
    await expect(getAccessToken(CFG, fakeHttp({ oauth: [{ status: 401, body: {} }] }).http, NOW)).rejects.toMatchObject({ kind: "auth" });
    await expect(getAccessToken(CFG, fakeHttp({ oauth: [{ status: 200, body: { nope: 1 } }] }).http, NOW)).rejects.toMatchObject({ kind: "invalid_response" });
  });
  it("does not cache a token with an unreadable lifetime", async () => {
    const f = fakeHttp({ oauth: [{ status: 200, body: { access_token: "tok-abcdefghij", expires_in: "soon" } }] });
    await getAccessToken(CFG, f.http, NOW);
    await getAccessToken(CFG, f.http, NOW);
    expect(f.calls).toHaveLength(2);
  });
});

describe("B2C request", () => {
  it("builds the documented body, in whole shillings, with our key as OriginatorConversationID", () => {
    const b = buildB2CRequest(CFG, INS);
    expect(b).toMatchObject({ OriginatorConversationID: INS.key, CommandID: "BusinessPayment", Amount: 18450, PartyA: "600000", PartyB: "254712345412" });
    expect(b.ResultURL).toBe(`https://urithi.example.org/api/payouts/daraja/b2c-result/${CFG.callbackSecret}`);
    expect(b.QueueTimeOutURL).toBe(callbackUrl(CFG, "b2c-timeout"));
    expect(buildB2CRequest(CFG, { ...INS, remarks: "" }).Remarks).toBe("Urithi payout");
  });
  it("refuses bad keys, non-positive amounts and cents (never rounds money)", () => {
    expect(() => buildB2CRequest(CFG, { ...INS, key: "bad key!" })).toThrow(/Payout key/);
    expect(() => buildB2CRequest(CFG, { ...INS, amountCents: 250_001_00 })).toThrow(/250,000/);
    expect(buildB2CRequest(CFG, { ...INS, amountCents: 250_000_00 }).Amount).toBe(250000);
    expect(() => buildB2CRequest(CFG, { ...INS, amountCents: 0 })).toThrow(/positive/);
    expect(() => buildB2CRequest(CFG, { ...INS, amountCents: 1.5 })).toThrow(/positive/);
    expect(() => buildB2CRequest(CFG, { ...INS, amountCents: 18_450_50 })).toThrow(/whole shillings/);
  });

  const ack = { status: 200, body: { ConversationID: "AG_1", OriginatorConversationID: INS.key, ResponseCode: "0", ResponseDescription: "Accept the service request successfully." } };

  it("accepts a matching acknowledgement", async () => {
    const f = fakeHttp({ ...TOKEN, b2c: [ack] });
    expect(await submitB2C(CFG, f.http, INS, NOW)).toEqual({ kind: "accepted", conversationId: "AG_1", originatorConversationId: INS.key });
    expect(f.calls[1]!.headers.Authorization).toBe("Bearer tok-1234567890");
  });
  it("treats timeouts, network errors, 5xx and odd answers as UNKNOWN, never as failed", async () => {
    for (const reply of ["throw", { status: 503, body: {} }, { status: 200, body: { odd: true } }, { status: 200, body: { ...ack.body, OriginatorConversationID: "someone-else" } }] as const) {
      clearTokenCache();
      const out = await submitB2C(CFG, fakeHttp({ ...TOKEN, b2c: [reply] }).http, INS, NOW);
      expect(out.kind).toBe("unknown");
    }
    clearTokenCache();
    expect((await submitB2C({ ...CFG, timeoutMs: 1000 }, fakeHttp({ ...TOKEN, b2c: ["hang"] }).http, INS, NOW)).kind).toBe("unknown");
  }, 10_000);
  it("treats 4xx and a non-zero ResponseCode as REFUSED before sending", async () => {
    const r1 = await submitB2C(CFG, fakeHttp({ ...TOKEN, b2c: [{ status: 400, body: { errorCode: "400.002.02", errorMessage: "Bad Request - Invalid Amount" } }] }).http, INS, NOW);
    expect(r1).toMatchObject({ kind: "refused", code: "400.002.02" });
    clearTokenCache();
    const r2 = await submitB2C(CFG, fakeHttp({ ...TOKEN, b2c: [{ status: 400, body: "nope" }] }).http, INS, NOW);
    expect(r2).toMatchObject({ kind: "refused", message: "Request refused" });
    clearTokenCache();
    const r3 = await submitB2C(CFG, fakeHttp({ ...TOKEN, b2c: [{ status: 200, body: { ...ack.body, ResponseCode: "1" } }] }).http, INS, NOW);
    expect(r3).toMatchObject({ kind: "refused", code: "1" });
    clearTokenCache();
    const r4 = await submitB2C(CFG, fakeHttp({ ...TOKEN, b2c: [{ status: 200, body: { ConversationID: "A", OriginatorConversationID: INS.key, ResponseCode: 7 } }] }).http, INS, NOW);
    expect(r4).toMatchObject({ kind: "refused", message: "Not accepted" });
  });
  it("is refused when OAuth fails, because nothing was sent", async () => {
    expect(await submitB2C(CFG, fakeHttp({ oauth: [{ status: 401, body: {} }] }).http, INS, NOW)).toMatchObject({ kind: "refused", httpStatus: 401 });
    expect(await submitB2C(CFG, fakeHttp({ oauth: ["throw"] }).http, INS, NOW)).toMatchObject({ kind: "refused", httpStatus: 0 });
    expect(await submitB2C(CFG, fakeHttp({ oauth: [{ status: 200, body: { junk: 1 } }] }).http, INS, NOW)).toMatchObject({ kind: "refused", httpStatus: 0 });
  });
});

describe("callbacks", () => {
  it("parses success and failure results, including a single parameter object", () => {
    const ok = parseResultCallback(b2cResult(INS.key, 0, { TransactionAmount: 18450, TransactionReceipt: "SBX8419K2Q", ReceiverPartyPublicName: "254712345412 - GRACE WANJIKU" }));
    expect(ok).toMatchObject({ originatorConversationId: INS.key, resultCode: 0, params: { TransactionAmount: "18450", TransactionReceipt: "SBX8419K2Q" } });
    const single = parseResultCallback({ Result: { ResultCode: "2001", OriginatorConversationID: "k-12345678", ResultParameters: { ResultParameter: { Key: "X", Value: 1 } } } });
    expect(single).toMatchObject({ resultCode: 2001, resultDesc: "", params: { X: "1" } });
    expect(parseResultCallback({ Result: { ResultCode: 0, OriginatorConversationID: "k-12345678" } })?.params).toEqual({});
    expect(parseResultCallback({ Result: { ResultCode: 0, OriginatorConversationID: "k-12345678", ResultParameters: { ResultParameter: [{ Key: "Empty" }] } } })?.params).toEqual({});
  });
  it("rejects junk", () => {
    expect(parseResultCallback(null)).toBeNull();
    expect(parseResultCallback({ Result: { ResultCode: 0 } })).toBeNull();
    expect(parseResultCallback({ Result: { ResultCode: "abc", OriginatorConversationID: "k" } })).toBeNull();
    expect(CALLBACK_ACK).toEqual({ ResultCode: 0, ResultDesc: "Accepted" });
  });
  it("checks the path secret in constant time", () => {
    expect(callbackSecretMatches(CFG, CFG.callbackSecret)).toBe(true);
    expect(callbackSecretMatches(CFG, "s".repeat(31) + "t")).toBe(false);
    expect(callbackSecretMatches(CFG, "short")).toBe(false);
  });
  it("applies an optional IP allowlist", () => {
    expect(ipAllowed("1.2.3.4", [])).toBe(true);
    expect(ipAllowed(null, ["196.201.214.0/24"])).toBe(false);
    expect(ipAllowed("196.201.214.200", ["196.201.214.0/24"])).toBe(true);
    expect(ipAllowed("196.201.215.1", ["196.201.214.0/24", "10.0.0.1"])).toBe(false);
    expect(ipAllowed("10.0.0.1", ["10.0.0.1"])).toBe(true);
    expect(ipAllowed("8.8.8.8", ["0.0.0.0/0"])).toBe(true);
    expect(ipAllowed("::1", ["196.201.214.0/24"])).toBe(false);
  });
});

describe("transaction status", () => {
  it("builds the query and reads its acknowledgement", async () => {
    expect(buildStatusQuery(CFG, INS.key)).toMatchObject({ CommandID: "TransactionStatusQuery", OriginalConversationID: INS.key, IdentifierType: "4" });
    expect(buildStatusQuery(CFG, INS.key, "SBX8419K2Q")).toMatchObject({ TransactionID: "SBX8419K2Q" });
    const ok = await requestStatus(CFG, fakeHttp({ ...TOKEN, transactionstatus: [{ status: 200, body: { ConversationID: "AG_Q", OriginatorConversationID: "q-1", ResponseCode: "0" } }] }).http, INS.key, undefined, NOW);
    expect(ok).toEqual({ kind: "requested", queryId: "q-1" });
    clearTokenCache();
    expect((await requestStatus(CFG, fakeHttp({ ...TOKEN, transactionstatus: [{ status: 500, body: {} }] }).http, INS.key, undefined, NOW)).kind).toBe("failed");
    clearTokenCache();
    expect((await requestStatus(CFG, fakeHttp({ oauth: ["throw"] }).http, INS.key, undefined, NOW)).kind).toBe("failed");
    expect((await requestStatus(CFG, fakeHttp({ oauth: [{ status: 401 }] }).http, INS.key, undefined, NOW)).kind).toBe("failed");
  });
  it("reads a completed status and ignores unreadable amounts", () => {
    const done = parseResultCallback(b2cResult("q-1", 0, { TransactionStatus: "Completed", Amount: "18450.00", ReceiptNo: "SBX8419K2Q", CreditPartyName: "254712345412 - GRACE" }))!;
    expect(readStatusResult(done)).toEqual({ completed: true, receipt: "SBX8419K2Q", amountCents: 1845000, creditParty: "254712345412 - GRACE" });
    const odd = parseResultCallback(b2cResult("q-1", 0, { Amount: "n/a" }))!;
    expect(readStatusResult(odd)).toMatchObject({ completed: false, amountCents: undefined, receipt: "NOTX" });
    const none = parseResultCallback({ Result: { ResultCode: 0, OriginatorConversationID: "q-1" } })!;
    expect(readStatusResult(none)).toMatchObject({ completed: false, amountCents: undefined, receipt: undefined });
  });
});
