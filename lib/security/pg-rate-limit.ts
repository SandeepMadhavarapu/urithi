import type { Pool } from "pg";
import { validateLimit, type Decision, type Limit, type RateLimitStore } from "@/lib/security/rate-limit";

/**
 * Shared rate limiting through Postgres: every server instance sees the same buckets, and the database
 * clock is the only clock, so limits hold whatever the host and however many instances run.
 * The GCRA step runs inside rate_limit_hit() with a row lock (migration 20261220000001), so concurrent
 * requests can never both take the last slot.
 *
 * If the database can't answer, the request is refused (fail closed): the routes this protects move money.
 */
export class PgRateLimitStore implements RateLimitStore {
  private hits = 0;
  constructor(private readonly pool: Pool, private readonly sweepEvery = 500) {}

  async hit(key: string, limit: Limit): Promise<Decision> {
    validateLimit(limit);
    try {
      const { rows } = await this.pool.query(
        "select allowed, remaining, retry_after_ms, reset_ms from public.rate_limit_hit($1, $2, $3)",
        [`${limit.name}:${key}`.slice(0, 200), limit.limit, limit.windowMs],
      );
      const r = rows[0];
      if (++this.hits % this.sweepEvery === 0) void this.pool.query("select public.rate_limit_sweep()").catch(() => undefined);
      return { allowed: r.allowed, limit: limit.limit, remaining: Number(r.remaining), retryAfterMs: Number(r.retry_after_ms), resetMs: Number(r.reset_ms) };
    } catch {
      return { allowed: false, limit: limit.limit, remaining: 0, retryAfterMs: 5_000, resetMs: 5_000 };
    }
  }
}
