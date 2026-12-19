# Running Urithi anywhere

Urithi does not depend on Vercel. Every protection is in the app's own code, so it behaves the same on
Vercel, a virtual machine, Kubernetes or a partner's own data centre.

| Protection | Where it lives | Works off Vercel |
|---|---|---|
| Security headers (CSP with per-request nonce, HSTS, frame blocking, nosniff, COOP/CORP, permissions) | `middleware.ts`, `next.config.ts` | Yes |
| Pages are read-only (anything but GET/HEAD is refused) | `middleware.ts` | Yes |
| Per-visitor page rate limit (300 a minute by default) | `middleware.ts` + `lib/security/rate-limit.ts` | Yes (per server; see below) |
| Shared rate limit on the money routes (600 a minute per caller), checked before anything else | `app/api/payouts/...` + Postgres (`rate_limit_hit`) | Yes, across any number of servers |
| Caller address read only from your own proxy's header, counted from the right | `clientIp()` in `lib/security/rate-limit.ts` | Yes |
| Payout rules, ledger, audit chain, integrity checks | Postgres migrations in `supabase/migrations` | Yes (any Postgres 16) |
| Health check | `GET /api/health` | Yes |

What Vercel adds on top, and what replaces it elsewhere:

| On Vercel | Off Vercel |
|---|---|
| Network-level flood protection (it returned 403 to our stress test) | Your load balancer, cloud firewall or CDN. The app's own limits still apply behind it. |
| HTTPS certificates | Your proxy or load balancer (nginx with Let's Encrypt, a cloud load balancer). |
| Region choice (`vercel.json` → Cape Town) | Wherever you run the container. `vercel.json` is ignored elsewhere. |

## Run it

With Docker (any host):

```
docker build -t urithi .
docker run -p 3000:3000 --read-only --tmpfs /tmp --tmpfs /app/.next/cache:uid=1000,gid=1000 \
  --cap-drop ALL --security-opt no-new-privileges urithi
```

The image runs as a non-root user with a read-only disk. CI builds it and runs exactly this command on every change
(job `container`), then checks health, pages, headers, the method lock and the rate limit.

Without Docker (Node 24):

```
NEXT_OUTPUT=standalone npm run build
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
cd .next/standalone
PORT=3000 HOSTNAME=0.0.0.0 node server.js
```

## Put it behind a proxy (required)

The rate limit needs each visitor's real address, and the app only trusts an address your own proxy adds.
Without a proxy in front, there is no trustworthy address: the page limit is skipped (rather than lumping every
visitor into one bucket a single flood could fill), and the money routes share one strict bucket.

nginx example (one proxy, the default `RATE_LIMIT_TRUSTED_HOPS=1`):

```
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

If there are two proxies (for example a CDN and then nginx), set `RATE_LIMIT_TRUSTED_HOPS=2`. If your proxy sets a
single header instead (`X-Real-IP`, `CF-Connecting-IP`), set `RATE_LIMIT_IP_HEADER` to it.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `RATE_LIMIT_PAGE_PER_MIN` | 300 | Page requests per visitor per minute (a whole claim takes a few dozen). |
| `RATE_LIMIT_CALLBACK_PER_MIN` | 600 | Payout callbacks per caller per minute. |
| `RATE_LIMIT_IP_HEADER` | `x-forwarded-for` | Header your proxy sets with the caller's address. |
| `RATE_LIMIT_TRUSTED_HOPS` | 1 | How many proxies you run (addresses are counted from the right). |
| `RATE_LIMIT_ENABLED` | `true` | Only set `false` for local engine load tests. Never in production. |
| `DATABASE_URL` | none | Postgres for payouts, the shared limiter and the health check. |

A setting that isn't a whole number above 0 is refused and the safe default is used (and logged).

## Several servers

The page limit is kept in each server's memory: with N servers, a visitor can reach up to N × the limit, and the
load balancer's own limits are the outer wall. The money routes use the shared Postgres limiter, so their limit holds
exactly however many servers run. Refused requests are logged as JSON (`{"event":"rate_limited",...}`) without the
caller's address.

## Database

Apply the migrations in `supabase/migrations` in filename order to any Postgres 16. On Supabase they work as they
are. On plain Postgres, create the roles `anon`, `authenticated` and `service_role` first (as Supabase does), then
connect the app with a login role granted `service_role`.
