/**
 * Safaricom Daraja adapter for paying a beneficiary (B2C) and confirming the result.
 *
 * Server-only. Nothing here may be imported by browser code: it reads secrets from the
 * environment and talks to the provider.
 *
 * Contract, from the Daraja documentation (developer.safaricom.co.ke):
 *  - OAuth:            GET  /oauth/v1/generate?grant_type=client_credentials  (Basic key:secret)
 *  - B2C payment:      POST /mpesa/b2c/v3/paymentrequest
 *      OriginatorConversationID is merchant-generated and unique per request, which is
 *      what prevents double disbursement. The POST only acknowledges; the real result is
 *      POSTed later to ResultURL (or QueueTimeOutURL if it times out in the queue).
 *  - Transaction status: POST /mpesa/transactionstatus/v1/query (CommandID TransactionStatusQuery),
 *      also asynchronous, answered on its own ResultURL.
 *  - SecurityCredential is the initiator password RSA-encrypted (PKCS#1 v1.5) with the
 *    certificate from the Daraja portal, base64 encoded. Encrypt it at deploy time
 *    (scripts/daraja-security-credential.mjs) and store only the ciphertext.
 *
 * Daraja callbacks are NOT signed. So a callback is treated as a claim, never as proof:
 * the payout service confirms every result with a Transaction Status query before money
 * is marked paid. See lib/payouts/service.ts.
 */
import { z } from "zod";
import { classifyHttpStatus, type HttpClient, ProviderError, requestJson, toMsisdn254 } from "./core";

/** M-PESA's maximum per transaction is KSh 250,000 (Safaricom tariffs page). The database enforces the same cap. */
export const MPESA_MAX_PER_TRANSACTION_CENTS = 250_000_00;

export const DARAJA_HOSTS = {
  sandbox: "https://sandbox.safaricom.co.ke",
  production: "https://api.safaricom.co.ke",
} as const;

export const DarajaConfigSchema = z.object({
  env: z.enum(["sandbox", "production"]),
  consumerKey: z.string().min(8),
  consumerSecret: z.string().min(8),
  shortcode: z.string().regex(/^\d{5,7}$/),
  initiatorName: z.string().min(2),
  /** Pre-encrypted, base64. Never the plain initiator password. */
  securityCredential: z.string().min(40),
  /** Public HTTPS base where Daraja can reach our callback routes. */
  callbackBaseUrl: z.string().url().refine((u) => u.startsWith("https://"), "Callbacks must be HTTPS"),
  /** Random secret placed in the callback path, checked on every callback. */
  callbackSecret: z.string().min(24),
  timeoutMs: z.number().int().min(1000).max(60_000).default(15_000),
});
export type DarajaConfig = z.infer<typeof DarajaConfigSchema>;

/** Read config from the environment. Returns null when payouts are not configured. */
export function darajaConfigFromEnv(env: Record<string, string | undefined>): DarajaConfig | null {
  if (!env.DARAJA_CONSUMER_KEY) return null;
  return DarajaConfigSchema.parse({
    env: env.DARAJA_ENV ?? "sandbox",
    consumerKey: env.DARAJA_CONSUMER_KEY,
    consumerSecret: env.DARAJA_CONSUMER_SECRET,
    shortcode: env.DARAJA_SHORTCODE,
    initiatorName: env.DARAJA_INITIATOR_NAME,
    securityCredential: env.DARAJA_SECURITY_CREDENTIAL,
    callbackBaseUrl: env.DARAJA_CALLBACK_BASE_URL,
    callbackSecret: env.DARAJA_CALLBACK_SECRET,
  });
}

/* ---------------- OAuth ---------------- */

type Token = { value: string; expiresAt: number };
const tokenCache = new Map<string, Token>();

export async function getAccessToken(cfg: DarajaConfig, http: HttpClient, now: number): Promise<string> {
  const cacheKey = `${cfg.env}:${cfg.consumerKey}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt - 60_000 > now) return cached.value;
  const basic = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString("base64");
  const res = await requestJson(
    http,
    `${DARAJA_HOSTS[cfg.env]}/oauth/v1/generate?grant_type=client_credentials`,
    { method: "GET", headers: { Authorization: `Basic ${basic}` } },
    cfg.timeoutMs,
  );
  if (res.status !== 200) throw new ProviderError(classifyHttpStatus(res.status), "OAuth token request refused", res.status);
  const parsed = z.object({ access_token: z.string().min(10), expires_in: z.union([z.string(), z.number()]) }).safeParse(res.body);
  if (!parsed.success) throw new ProviderError("invalid_response", "OAuth response did not have a token");
  const ttl = Number(parsed.data.expires_in) * 1000;
  tokenCache.set(cacheKey, { value: parsed.data.access_token, expiresAt: now + (Number.isFinite(ttl) ? ttl : 0) });
  return parsed.data.access_token;
}

/** Test hook. */
export const clearTokenCache = () => tokenCache.clear();

/* ---------------- B2C payment request ---------------- */

export type PayoutInstruction = {
  /** Stable, unique key for this payout. Becomes OriginatorConversationID. */
  key: string;
  amountCents: number;
  msisdn: string;
  remarks: string;
};

const SAFE_KEY = /^[A-Za-z0-9-]{8,64}$/;

export function callbackUrl(cfg: DarajaConfig, kind: "b2c-result" | "b2c-timeout" | "status-result" | "status-timeout"): string {
  return `${cfg.callbackBaseUrl.replace(/\/$/, "")}/api/payouts/daraja/${kind}/${cfg.callbackSecret}`;
}

/** Build the exact JSON Daraja expects. Pure, so it can be inspected in tests and logs (minus the credential). */
export function buildB2CRequest(cfg: DarajaConfig, ins: PayoutInstruction) {
  if (!SAFE_KEY.test(ins.key)) throw new ProviderError("invalid_input", "Payout key must be 8-64 letters, digits or dashes");
  if (!Number.isSafeInteger(ins.amountCents) || ins.amountCents <= 0) throw new ProviderError("invalid_input", "Amount must be a positive whole number of cents");
  // M-PESA moves whole shillings. Refuse rather than round: rounding moves money nobody approved.
  if (ins.amountCents % 100 !== 0) throw new ProviderError("invalid_input", "M-PESA pays whole shillings; this amount has cents");
  if (ins.amountCents > MPESA_MAX_PER_TRANSACTION_CENTS) throw new ProviderError("invalid_input", "Above M-PESA's KSh 250,000 per-transaction limit");
  return {
    OriginatorConversationID: ins.key,
    InitiatorName: cfg.initiatorName,
    SecurityCredential: cfg.securityCredential,
    CommandID: "BusinessPayment",
    Amount: ins.amountCents / 100,
    PartyA: cfg.shortcode,
    PartyB: toMsisdn254(ins.msisdn),
    Remarks: ins.remarks.slice(0, 100) || "Urithi payout",
    QueueTimeOutURL: callbackUrl(cfg, "b2c-timeout"),
    ResultURL: callbackUrl(cfg, "b2c-result"),
    Occasion: "Urithi",
  };
}

export type SubmitOutcome =
  /** Daraja accepted the request into its queue. The result will arrive later. */
  | { kind: "accepted"; conversationId: string; originatorConversationId: string }
  /** Daraja refused the request before queueing it (validation, credentials). Safe to say it was not sent. */
  | { kind: "refused"; httpStatus: number; code?: string; message: string }
  /** We do not know whether it was queued (timeout, network, 5xx, unreadable answer). Never resend. */
  | { kind: "unknown"; reason: string };

const AckSchema = z.object({
  ConversationID: z.string().min(1),
  OriginatorConversationID: z.string().min(1),
  ResponseCode: z.union([z.string(), z.number()]),
  ResponseDescription: z.string().optional(),
});
const ErrorSchema = z.object({ errorCode: z.string().optional(), errorMessage: z.string().optional(), requestId: z.string().optional() });

export async function submitB2C(cfg: DarajaConfig, http: HttpClient, ins: PayoutInstruction, now: number): Promise<SubmitOutcome> {
  const body = buildB2CRequest(cfg, ins);
  let token: string;
  try {
    token = await getAccessToken(cfg, http, now);
  } catch (e) {
    // Without a token nothing was sent. getAccessToken only throws ProviderError.
    const pe = e as ProviderError;
    return { kind: "refused", httpStatus: pe.httpStatus ?? 0, message: pe.message };
  }
  let res: { status: number; body: unknown };
  try {
    res = await requestJson(http, `${DARAJA_HOSTS[cfg.env]}/mpesa/b2c/v3/paymentrequest`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body }, cfg.timeoutMs);
  } catch (e) {
    // requestJson only throws ProviderError (timeout or network): the outcome is unknown.
    return { kind: "unknown", reason: (e as ProviderError).message };
  }
  if (res.status >= 500) return { kind: "unknown", reason: `Gateway answered ${res.status}` };
  if (res.status >= 400) {
    const err = ErrorSchema.safeParse(res.body);
    return { kind: "refused", httpStatus: res.status, code: err.success ? err.data.errorCode : undefined, message: (err.success && err.data.errorMessage) || "Request refused" };
  }
  const ack = AckSchema.safeParse(res.body);
  if (!ack.success) return { kind: "unknown", reason: "Acknowledgement was unreadable" };
  if (String(ack.data.ResponseCode) !== "0") return { kind: "refused", httpStatus: res.status, code: String(ack.data.ResponseCode), message: ack.data.ResponseDescription ?? "Not accepted" };
  if (ack.data.OriginatorConversationID !== ins.key) return { kind: "unknown", reason: "Acknowledgement was for a different request" };
  return { kind: "accepted", conversationId: ack.data.ConversationID, originatorConversationId: ack.data.OriginatorConversationID };
}

/* ---------------- Callbacks ---------------- */

const ParamSchema = z.object({ Key: z.string(), Value: z.union([z.string(), z.number(), z.boolean()]).optional() });
const ResultSchema = z.object({
  Result: z.object({
    ResultType: z.union([z.number(), z.string()]).optional(),
    ResultCode: z.union([z.number(), z.string()]),
    ResultDesc: z.string().optional(),
    OriginatorConversationID: z.string().min(1),
    ConversationID: z.string().optional(),
    TransactionID: z.string().optional(),
    ResultParameters: z.object({ ResultParameter: z.union([z.array(ParamSchema), ParamSchema]) }).optional(),
  }),
});

export type ProviderResult = {
  originatorConversationId: string;
  conversationId?: string;
  transactionId?: string;
  resultCode: number;
  resultDesc: string;
  params: Record<string, string>;
};

/** Parse an untrusted callback body. Returns null for anything that is not a well-formed Daraja result. */
export function parseResultCallback(body: unknown): ProviderResult | null {
  const r = ResultSchema.safeParse(body);
  if (!r.success) return null;
  const raw = r.data.Result.ResultParameters?.ResultParameter;
  const list = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  const params: Record<string, string> = {};
  for (const p of list) if (p.Value !== undefined) params[p.Key] = String(p.Value);
  const code = Number(r.data.Result.ResultCode);
  if (!Number.isFinite(code)) return null;
  return {
    originatorConversationId: r.data.Result.OriginatorConversationID,
    conversationId: r.data.Result.ConversationID,
    transactionId: r.data.Result.TransactionID,
    resultCode: code,
    resultDesc: r.data.Result.ResultDesc ?? "",
    params,
  };
}

/** What we must answer to every callback so Daraja stops retrying it. */
export const CALLBACK_ACK = { ResultCode: 0, ResultDesc: "Accepted" } as const;

/** Constant-time comparison for the secret in the callback path. */
export function callbackSecretMatches(cfg: DarajaConfig, provided: string): boolean {
  const a = Buffer.from(cfg.callbackSecret);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

/**
 * Optional source-address check. The list is NOT published by Safaricom as an API; ranges
 * circulated by integrators change. Configure DARAJA_CALLBACK_CIDRS from your own production
 * logs and Safaricom support. It is defence in depth only: the status query is the real check.
 */
export function ipAllowed(ip: string | null, cidrs: string[]): boolean {
  if (cidrs.length === 0) return true;
  if (!ip) return false;
  const toInt = (s: string) => s.split(".").reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const addr = toInt(ip);
  return cidrs.some((c) => {
    const [base, bitsRaw] = c.split("/");
    const bits = Number(bitsRaw ?? 32);
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (addr & mask) === (toInt(base!) & mask);
  });
}

/* ---------------- Transaction status query ---------------- */

export function buildStatusQuery(cfg: DarajaConfig, originatorConversationId: string, transactionId?: string) {
  return {
    Initiator: cfg.initiatorName,
    SecurityCredential: cfg.securityCredential,
    CommandID: "TransactionStatusQuery",
    ...(transactionId ? { TransactionID: transactionId } : {}),
    OriginalConversationID: originatorConversationId,
    PartyA: cfg.shortcode,
    IdentifierType: "4",
    ResultURL: callbackUrl(cfg, "status-result"),
    QueueTimeOutURL: callbackUrl(cfg, "status-timeout"),
    Remarks: "Urithi reconciliation",
    Occasion: "Urithi",
  };
}

/**
 * Ask Daraja for the status. The answer arrives later on the status-result callback, tagged with
 * the query's own OriginatorConversationID, which we return so the result can be matched back.
 */
export async function requestStatus(
  cfg: DarajaConfig,
  http: HttpClient,
  originatorConversationId: string,
  transactionId: string | undefined,
  now: number,
): Promise<{ kind: "requested"; queryId: string } | { kind: "failed"; reason: string }> {
  try {
    const token = await getAccessToken(cfg, http, now);
    const res = await requestJson(http, `${DARAJA_HOSTS[cfg.env]}/mpesa/transactionstatus/v1/query`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: buildStatusQuery(cfg, originatorConversationId, transactionId) }, cfg.timeoutMs);
    const ack = AckSchema.safeParse(res.body);
    if (res.status >= 200 && res.status < 300 && ack.success && String(ack.data.ResponseCode) === "0") return { kind: "requested", queryId: ack.data.OriginatorConversationID };
    return { kind: "failed", reason: `Status query not accepted (${res.status})` };
  } catch (e) {
    // getAccessToken and requestJson only throw ProviderError.
    return { kind: "failed", reason: (e as ProviderError).message };
  }
}

/**
 * Read a Transaction Status result. Daraja reports the queried transaction in ResultParameters;
 * key names below are as integrators report them (ReceiptNo, Amount, TransactionStatus,
 * CreditPartyName). Confirm them against your own sandbox run before going live.
 */
export function readStatusResult(r: ProviderResult): { completed: boolean; receipt?: string; amountCents?: number; creditParty?: string } {
  const amount = r.params.Amount === undefined ? undefined : Math.round(Number(r.params.Amount) * 100);
  return {
    completed: r.resultCode === 0 && (r.params.TransactionStatus ?? "").toLowerCase() === "completed",
    receipt: r.params.ReceiptNo ?? r.transactionId,
    amountCents: Number.isFinite(amount) ? amount : undefined,
    creditParty: r.params.CreditPartyName,
  };
}
