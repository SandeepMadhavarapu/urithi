import type { HttpClient } from "@/lib/integrations/core";
import type { DarajaConfig } from "@/lib/integrations/daraja";

export type Call = { url: string; method: string; headers: Record<string, string>; body?: unknown };
type Reply = { status: number; body?: unknown } | "throw" | "hang" | "badjson";

/** Scripted HTTP client: answers by URL substring, in order, and records every call. */
export function fakeHttp(routes: Record<string, Reply[]>) {
  const calls: Call[] = [];
  const http: HttpClient = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    const key = Object.keys(routes).find((k) => url.includes(k));
    const queue = key ? routes[key]! : [];
    const reply = queue.length > 1 ? queue.shift()! : queue[0];
    if (!reply) return { status: 404, json: async () => ({}) };
    if (reply === "throw") throw new Error("socket hang up");
    if (reply === "hang")
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    if (reply === "badjson") return { status: 200, json: async () => { throw new Error("bad json"); } };
    return { status: reply.status, json: async () => reply.body };
  };
  return { http, calls };
}

export const CFG: DarajaConfig = {
  env: "sandbox",
  consumerKey: "test-consumer-key",
  consumerSecret: "test-consumer-secret",
  shortcode: "600000",
  initiatorName: "testapi",
  securityCredential: "x".repeat(64),
  callbackBaseUrl: "https://urithi.example.org",
  callbackSecret: "s".repeat(32),
  timeoutMs: 1000,
};

export const TOKEN = { "/oauth/v1/generate": [{ status: 200, body: { access_token: "tok-1234567890", expires_in: "3599" } }] };

export function b2cResult(key: string, code: number, params: Record<string, string | number> = {}, extra: Record<string, unknown> = {}) {
  return {
    Result: {
      ResultType: 0,
      ResultCode: code,
      ResultDesc: code === 0 ? "The service request is processed successfully." : "Failed",
      OriginatorConversationID: key,
      ConversationID: "AG_20261212_0000abc",
      TransactionID: (params.TransactionReceipt as string) ?? "NOTX",
      ResultParameters: { ResultParameter: Object.entries(params).map(([Key, Value]) => ({ Key, Value })) },
      ...extra,
    },
  };
}
