/**
 * Shared rate limiter against real Postgres (migration 20261220000001). Runs when TEST_DATABASE_URL is set.
 */
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PgRateLimitStore } from "@/lib/security/pg-rate-limit";
import type { Limit } from "@/lib/security/rate-limit";

const URL = process.env.TEST_DATABASE_URL;
const L: Limit = { name: "pgtest", limit: 10, windowMs: 60_000 };

describe.skipIf(!URL)("shared rate limiter in Postgres", () => {
  let pool: Pool;
  let store: PgRateLimitStore;
  beforeAll(() => {
    pool = new Pool({ connectionString: URL, max: 20 });
    store = new PgRateLimitStore(pool, 7);
  });
  afterAll(async () => {
    await pool.end();
  });
  beforeEach(async () => {
    await pool.query("delete from public.rate_limits where key like 'pgtest:%' or key like 'other:%'");
  });

  it("lets exactly the limit through when 100 requests arrive at the same moment, from many connections", async () => {
    const results = await Promise.all(Array.from({ length: 100 }, () => store.hit("41.90.64.10", L)));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    const refused = results.find((r) => !r.allowed)!;
    expect(refused.retryAfterMs).toBeGreaterThan(5_000);
    expect(refused.retryAfterMs).toBeLessThanOrEqual(6_000);
    expect(results.filter((r) => r.allowed).map((r) => r.remaining).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("keeps visitors and limits apart", async () => {
    await Promise.all(Array.from({ length: 10 }, () => store.hit("flooder", L)));
    expect((await store.hit("flooder", L)).allowed).toBe(false);
    expect((await store.hit("family", L)).allowed).toBe(true);
    expect((await store.hit("flooder", { ...L, name: "other" })).allowed).toBe(true);
  });

  it("uses the database clock: a bucket refills as real time passes", async () => {
    const fast: Limit = { name: "pgtest", limit: 2, windowMs: 1_000 };
    await store.hit("clock", fast);
    await store.hit("clock", fast);
    expect((await store.hit("clock", fast)).allowed).toBe(false);
    await new Promise((r) => setTimeout(r, 550));
    expect((await store.hit("clock", fast)).allowed).toBe(true);
  });

  it("fails closed when the database can't answer: money routes are refused, not left open", async () => {
    const dead = new Pool({ connectionString: "postgres://nobody@127.0.0.1:1/none", connectionTimeoutMillis: 200 });
    const r = await new PgRateLimitStore(dead).hit("x", L);
    expect(r).toMatchObject({ allowed: false, retryAfterMs: 5_000 });
    await dead.end();
  });

  it("refuses bad limits in the database too, and is locked away from browser roles", async () => {
    await expect(pool.query("select * from public.rate_limit_hit('k', 0, 60000)")).rejects.toThrow(/limit >= 1/);
    await expect(pool.query("select * from public.rate_limit_hit('k', 5, 10)")).rejects.toThrow(/window >= 1000/);
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local role anon");
      await expect(c.query("select * from public.rate_limit_hit('k', 5, 60000)")).rejects.toThrow(/permission denied/);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("sweeps away buckets that are full again, so the table stays small", async () => {
    await pool.query("insert into public.rate_limits (key, tat_ms, expires_at) values ('pgtest:stale', 0, now() - interval '1 hour')");
    for (let i = 0; i < 7; i++) await store.hit(`sweep-${i}`, L); // every 7th hit triggers a sweep
    await new Promise((r) => setTimeout(r, 100));
    expect((await pool.query("select count(*) n from public.rate_limits where key = 'pgtest:stale'")).rows[0].n).toBe("0");
  });
});

describe("shared rate limiter: clean-up failures never affect the request", () => {
  it("still answers when the periodic sweep fails", async () => {
    let calls = 0;
    const fakePool = {
      query: async (sql: string) => {
        calls++;
        if (sql.includes("rate_limit_sweep")) throw new Error("sweep failed");
        return { rows: [{ allowed: true, remaining: 3, retry_after_ms: "0", reset_ms: "6000" }] };
      },
    } as unknown as Pool;
    const s = new PgRateLimitStore(fakePool, 1);
    expect(await s.hit("x", L)).toEqual({ allowed: true, limit: 10, remaining: 3, retryAfterMs: 0, resetMs: 6000 });
    await new Promise((r) => setTimeout(r, 10));
    expect(calls).toBe(2);
  });
});
