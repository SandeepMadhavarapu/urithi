/**
 * Shared shapes for every outside system Urithi talks to.
 *
 * Each adapter answers with a CheckResult that always says WHERE the answer came from,
 * WHAT it found, and, when the source could not be reached, that it was UNAVAILABLE.
 * "Unavailable" is never treated as a pass: the claim policy decides what to do with it.
 */

export type SourceMode = "simulated" | "live";

export type Source = {
  /** Stable machine id, e.g. "civil-registry". */
  id: string;
  /** Human name shown to staff, e.g. "Civil Registration Services (death register)". */
  name: string;
  /** Who owns the data in a real deployment. */
  authority: string;
  mode: SourceMode;
  /** Where the integration contract is documented. */
  docs: string;
};

export type CheckStatus =
  /** The source answered and the facts match. */
  | "match"
  /** The source answered and the facts do not match (or no record exists). */
  | "no_match"
  /** The source could not answer: timeout, outage, rate limit, bad response. Not a pass. */
  | "unavailable"
  /** Our own request was refused: bad credentials, missing permission, invalid input. */
  | "rejected";

export type CheckResult<T> = {
  source: Source;
  status: CheckStatus;
  data?: T;
  /** Plain-language reason for staff, never shown with personal data from another person. */
  reason?: string;
  checkedAt: number;
  /** The provider's own reference for this lookup, for audit and disputes. */
  reference?: string;
};

export type ProviderErrorKind = "timeout" | "network" | "http" | "auth" | "rate_limited" | "invalid_response" | "invalid_input";

export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    message: string,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Minimal fetch-like client so adapters can be tested without the network. */
export type HttpResponse = { status: number; json(): Promise<unknown> };
export type HttpClient = (url: string, init: { method: "GET" | "POST"; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<HttpResponse>;

/** Map an HTTP status to the error kind adapters report. */
export function classifyHttpStatus(status: number): ProviderErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limited";
  if (status === 400 || status === 404 || status === 409 || status === 422) return "invalid_input";
  return "http";
}

/** POST/GET JSON with a hard timeout. Never retries: callers decide, and payments never do. */
export async function requestJson(
  http: HttpClient,
  url: string,
  init: { method: "GET" | "POST"; headers: Record<string, string>; body?: unknown },
  timeoutMs: number,
): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await http(url, {
      method: init.method,
      headers: { Accept: "application/json", ...(init.body === undefined ? {} : { "Content-Type": "application/json" }), ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, body };
  } catch (e) {
    if (controller.signal.aborted) throw new ProviderError("timeout", `No answer within ${timeoutMs} ms`);
    throw new ProviderError("network", e instanceof Error ? e.message : "Network error");
  } finally {
    clearTimeout(timer);
  }
}

/** Turn a thrown ProviderError into an honest CheckResult. Anything else is a bug and is rethrown. */
export function failureResult<T>(source: Source, e: unknown, now: number): CheckResult<T> {
  if (!(e instanceof ProviderError)) throw e;
  const rejected = e.kind === "auth" || e.kind === "invalid_input";
  return { source, status: rejected ? "rejected" : "unavailable", reason: `${e.kind}: ${e.message}`, checkedAt: now };
}

/** Normalise a Kenyan mobile number to 2547XXXXXXXX / 2541XXXXXXXX. Throws on anything else. */
export function toMsisdn254(input: string): string {
  const digits = input.replace(/[\s-]/g, "").replace(/^\+/, "");
  const m = /^(?:254|0)?([17]\d{8})$/.exec(digits);
  if (!m) throw new ProviderError("invalid_input", "Not a Kenyan mobile number");
  return `254${m[1]}`;
}

/** E.164 form (+254...) used by CAMARA network APIs. */
export const toE164 = (input: string) => `+${toMsisdn254(input)}`;
