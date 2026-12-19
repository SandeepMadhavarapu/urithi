/**
 * Rate limiting that lives in Urithi's own code, so it works on any host (Vercel, a VM, Kubernetes,
 * Safaricom's own servers), not only behind a platform firewall.
 *
 * Algorithm: GCRA (generic cell rate algorithm), the "leaky bucket as a meter" used by API gateways and
 * Redis rate limiters. A limit of N per window allows a burst of up to N, then one request every
 * window/N. There is no "everyone resets at the top of the minute" stampede, and each key needs one
 * number of state: the theoretical arrival time (TAT) of the next request.
 *
 * Stores:
 *  - MemoryRateLimitStore: one process. Exact on a single server; best-effort per instance on serverless.
 *  - PgRateLimitStore (lib/security/pg-rate-limit.ts): shared by every server through Postgres, with the
 *    database clock, so limits hold however many instances run. Used for the money routes.
 *
 * No imports: middleware (any runtime) can use this file directly.
 */

export type Limit = {
  /** Short name, part of the key, e.g. "page" or "payout-callback". */
  name: string;
  /** Requests allowed per window (also the largest burst). */
  limit: number;
  windowMs: number;
};

export type Decision = {
  allowed: boolean;
  limit: number;
  /** Requests still allowed right now. */
  remaining: number;
  /** When refused: how long until one more request is allowed. */
  retryAfterMs: number;
  /** How long until the bucket is completely full again. */
  resetMs: number;
};

export interface RateLimitStore {
  hit(key: string, limit: Limit, now: number): Promise<Decision>;
}

export function validateLimit(l: Limit): Limit {
  if (!/^[a-z0-9-]{1,40}$/.test(l.name)) throw new RangeError(`Bad limit name "${l.name}"`);
  if (!Number.isSafeInteger(l.limit) || l.limit < 1) throw new RangeError(`Limit "${l.name}" must allow at least 1 request`);
  if (!Number.isSafeInteger(l.windowMs) || l.windowMs < 1000) throw new RangeError(`Limit "${l.name}" window must be at least 1 second`);
  return l;
}

/** One GCRA step. Pure: given the stored TAT (or undefined), returns the decision and the TAT to store. */
export function gcra(storedTat: number | undefined, l: Limit, now: number): { decision: Decision; tat: number | undefined } {
  const interval = l.windowMs / l.limit;
  const tat = Math.max(storedTat ?? now, now);
  const nextTat = tat + interval;
  const allowAt = nextTat - l.windowMs;
  if (now < allowAt) {
    return {
      decision: { allowed: false, limit: l.limit, remaining: 0, retryAfterMs: Math.ceil(allowAt - now), resetMs: Math.ceil(tat - now) },
      tat: undefined, // a refused request changes nothing
    };
  }
  return {
    decision: {
      allowed: true,
      limit: l.limit,
      remaining: Math.max(0, Math.floor((l.windowMs - (nextTat - now)) / interval)),
      retryAfterMs: 0,
      resetMs: Math.ceil(nextTat - now),
    },
    tat: nextTat,
  };
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly tats = new Map<string, number>();
  constructor(private readonly maxKeys = 50_000) {}

  async hit(key: string, limit: Limit, now: number): Promise<Decision> {
    const { decision, tat } = gcra(this.tats.get(key), limit, now);
    if (tat !== undefined) {
      this.tats.delete(key); // re-insert so Map order is "least recently allowed first"
      this.tats.set(key, tat);
      if (this.tats.size > this.maxKeys) this.evict(now);
    }
    return decision;
  }

  /** Drops finished buckets first; if an attacker floods with fresh keys, drops the oldest ones. */
  private evict(now: number) {
    for (const [k, t] of this.tats) if (t <= now) this.tats.delete(k);
    while (this.tats.size > this.maxKeys) this.tats.delete(this.tats.keys().next().value as string);
  }

  get size() {
    return this.tats.size;
  }
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6 = /^[0-9a-f:]{2,39}$/i;

/**
 * The visitor's address, read only from the header your own proxy sets, counting hops from the right.
 * The left end of X-Forwarded-For is whatever the client sent, so it is never trusted.
 *  - Vercel, or one proxy that appends (nginx, a load balancer): header "x-forwarded-for", hops 1.
 *  - Two proxies (CDN + load balancer): hops 2.
 *  - A proxy that sets a single header (e.g. "x-real-ip", "cf-connecting-ip"): that header, hops 1.
 * Returns null when nothing trustworthy is there; callers then use one shared "unknown" bucket.
 */
export function clientIp(get: (name: string) => string | null, header = "x-forwarded-for", hops = 1): string | null {
  const raw = get(header);
  if (!raw || !Number.isSafeInteger(hops) || hops < 1) return null;
  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  const ip = parts[parts.length - hops];
  if (!ip) return null;
  const bare = ip.replace(/^\[|\](:\d+)?$/g, "");
  if (IPV4.test(bare)) return bare;
  if (IPV6.test(bare) && bare.includes(":")) return bare.toLowerCase();
  return null;
}

export type RateLimitConfig = {
  page: Limit;
  payoutCallback: Limit;
  ipHeader: string;
  ipHops: number;
  enabled: boolean;
};

const int = (v: string | undefined, fallback: number) => {
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw new RangeError(`Rate limit setting must be a whole number above 0, got "${v}"`);
  return n;
};

/**
 * Defaults are far above anything a family does (a whole claim is a few dozen page views) and far below
 * a flood. Every value can be tuned with environment variables; RATE_LIMIT_ENABLED=false turns it off
 * (only for local load tests of the payout engine).
 */
export function rateLimitConfig(env: Record<string, string | undefined> = {}): RateLimitConfig {
  return {
    page: validateLimit({ name: "page", limit: int(env.RATE_LIMIT_PAGE_PER_MIN, 300), windowMs: 60_000 }),
    payoutCallback: validateLimit({ name: "payout-callback", limit: int(env.RATE_LIMIT_CALLBACK_PER_MIN, 600), windowMs: 60_000 }),
    ipHeader: (env.RATE_LIMIT_IP_HEADER || "x-forwarded-for").toLowerCase(),
    ipHops: int(env.RATE_LIMIT_TRUSTED_HOPS, 1),
    enabled: env.RATE_LIMIT_ENABLED !== "false",
  };
}

/** Standard headers (IETF RateLimit fields draft, plus Retry-After on refusals). */
export function rateLimitHeaders(d: Decision, l: Limit): Record<string, string> {
  const h: Record<string, string> = {
    "RateLimit-Policy": `${l.limit};w=${Math.round(l.windowMs / 1000)}`,
    "RateLimit-Limit": String(d.limit),
    "RateLimit-Remaining": String(d.remaining),
    "RateLimit-Reset": String(Math.ceil(d.resetMs / 1000)),
  };
  if (!d.allowed) h["Retry-After"] = String(Math.max(1, Math.ceil(d.retryAfterMs / 1000)));
  return h;
}
