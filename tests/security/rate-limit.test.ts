import { describe, expect, it } from "vitest";
import { MemoryRateLimitStore, clientIp, gcra, rateLimitConfig, rateLimitHeaders, validateLimit, type Limit } from "@/lib/security/rate-limit";

const L: Limit = { name: "test", limit: 10, windowMs: 60_000 }; // 10 a minute = one every 6 s
const T0 = 1_766_000_000_000;

describe("GCRA rate limiter", () => {
  it("allows a burst of exactly the limit, then refuses with an honest Retry-After", async () => {
    const s = new MemoryRateLimitStore();
    const out = [];
    for (let i = 0; i < 12; i++) out.push(await s.hit("ip-1", L, T0));
    expect(out.filter((d) => d.allowed)).toHaveLength(10);
    expect(out.map((d) => d.remaining).slice(0, 10)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    expect(out[10]).toMatchObject({ allowed: false, remaining: 0, retryAfterMs: 6_000 });
    expect(out[10]!.resetMs).toBe(60_000);
  });

  it("then lets one request through per interval, not a whole new burst at the top of the minute", async () => {
    const s = new MemoryRateLimitStore();
    for (let i = 0; i < 10; i++) await s.hit("ip-1", L, T0);
    expect((await s.hit("ip-1", L, T0 + 5_999)).allowed).toBe(false);
    expect((await s.hit("ip-1", L, T0 + 6_000)).allowed).toBe(true);
    expect((await s.hit("ip-1", L, T0 + 6_000)).allowed).toBe(false);
    // After a full window of quiet, the whole burst is available again.
    const later = await s.hit("ip-1", L, T0 + 6_000 + 60_000);
    expect(later).toMatchObject({ allowed: true, remaining: 9 });
  });

  it("refused requests don't push the limit further away (a flood can't lock someone out forever)", async () => {
    const s = new MemoryRateLimitStore();
    for (let i = 0; i < 10; i++) await s.hit("ip-1", L, T0);
    for (let i = 0; i < 1000; i++) await s.hit("ip-1", L, T0 + 1);
    expect((await s.hit("ip-1", L, T0 + 6_000)).allowed).toBe(true);
  });

  it("keeps visitors separate, and keeps memory bounded when an attacker invents addresses", async () => {
    const s = new MemoryRateLimitStore(100);
    for (let i = 0; i < 10; i++) await s.hit("flooder", L, T0);
    expect((await s.hit("flooder", L, T0)).allowed).toBe(false);
    expect((await s.hit("family", L, T0)).allowed).toBe(true);
    for (let i = 0; i < 5_000; i++) await s.hit(`fake-${i}`, L, T0 + i);
    expect(s.size).toBeLessThanOrEqual(100);
  });

  it("evicts finished buckets before live ones", async () => {
    const s = new MemoryRateLimitStore(3);
    await s.hit("old", L, T0);
    await s.hit("a", L, T0 + 120_000);
    await s.hit("b", L, T0 + 120_000);
    await s.hit("c", L, T0 + 120_000); // "old" finished long ago: it goes first
    expect(s.size).toBe(3);
    const again = await s.hit("old", L, T0 + 120_001);
    expect(again.remaining).toBe(9);
  });

  it("is a pure step function underneath", () => {
    const first = gcra(undefined, L, T0);
    expect(first.tat).toBe(T0 + 6_000);
    expect(gcra(T0 + 60_000, L, T0)).toMatchObject({ tat: undefined, decision: { allowed: false } });
  });

  it("refuses nonsense limits", () => {
    expect(() => validateLimit({ name: "Bad Name", limit: 1, windowMs: 1000 })).toThrow(/name/);
    expect(() => validateLimit({ name: "x", limit: 0, windowMs: 1000 })).toThrow(/at least 1 request/);
    expect(() => validateLimit({ name: "x", limit: 1.5, windowMs: 1000 })).toThrow(/at least 1 request/);
    expect(() => validateLimit({ name: "x", limit: 1, windowMs: 999 })).toThrow(/1 second/);
  });
});

describe("finding the visitor's real address without trusting what they send", () => {
  const h = (v: Record<string, string>) => (name: string) => v[name] ?? null;

  it("takes the address the trusted proxy added (rightmost), not the one the client wrote (leftmost)", () => {
    const spoofed = h({ "x-forwarded-for": "1.2.3.4, 41.90.64.10" });
    expect(clientIp(spoofed)).toBe("41.90.64.10");
    expect(clientIp(spoofed, "x-forwarded-for", 2)).toBe("1.2.3.4");
    expect(clientIp(h({ "x-forwarded-for": "41.90.64.10" }))).toBe("41.90.64.10");
  });

  it("supports single-value headers from other proxies, and IPv6", () => {
    expect(clientIp(h({ "x-real-ip": "41.90.64.10" }), "x-real-ip")).toBe("41.90.64.10");
    expect(clientIp(h({ "cf-connecting-ip": "2C0F:FE38:2240::1" }), "cf-connecting-ip")).toBe("2c0f:fe38:2240::1");
    expect(clientIp(h({ "x-forwarded-for": "[2c0f:fe38::1]:443" }))).toBe("2c0f:fe38::1");
  });

  it("returns nothing for junk, missing headers or impossible hop counts", () => {
    expect(clientIp(h({}))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "not-an-ip" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "999.1.1.1" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "abcd" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "41.90.64.10" }), "x-forwarded-for", 2)).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "41.90.64.10" }), "x-forwarded-for", 0)).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": " , " }))).toBeNull();
  });
});

describe("settings", () => {
  it("has safe defaults and accepts tuning", () => {
    expect(rateLimitConfig()).toMatchObject({ page: { limit: 300 }, payoutCallback: { limit: 600 }, ipHeader: "x-forwarded-for", ipHops: 1, enabled: true });
    const c = rateLimitConfig({ RATE_LIMIT_PAGE_PER_MIN: "60", RATE_LIMIT_CALLBACK_PER_MIN: "100", RATE_LIMIT_IP_HEADER: "X-Real-IP", RATE_LIMIT_TRUSTED_HOPS: "2", RATE_LIMIT_ENABLED: "false" });
    expect(c).toMatchObject({ page: { limit: 60 }, payoutCallback: { limit: 100 }, ipHeader: "x-real-ip", ipHops: 2, enabled: false });
    expect(rateLimitConfig({ RATE_LIMIT_PAGE_PER_MIN: "" }).page.limit).toBe(300);
  });

  it("refuses broken settings instead of silently running without limits", () => {
    expect(() => rateLimitConfig({ RATE_LIMIT_PAGE_PER_MIN: "lots" })).toThrow(/whole number/);
    expect(() => rateLimitConfig({ RATE_LIMIT_CALLBACK_PER_MIN: "0" })).toThrow(/whole number/);
  });

  it("produces standard headers, with Retry-After only on refusals", () => {
    const ok = rateLimitHeaders({ allowed: true, limit: 10, remaining: 4, retryAfterMs: 0, resetMs: 36_200 }, L);
    expect(ok).toEqual({ "RateLimit-Policy": "10;w=60", "RateLimit-Limit": "10", "RateLimit-Remaining": "4", "RateLimit-Reset": "37" });
    const no = rateLimitHeaders({ allowed: false, limit: 10, remaining: 0, retryAfterMs: 200, resetMs: 60_000 }, L);
    expect(no["Retry-After"]).toBe("1");
  });
});
