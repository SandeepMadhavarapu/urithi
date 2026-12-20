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
| Database migrations: checksummed, one runner at a time, all-or-nothing per file | `scripts/migrate.mjs` | Yes |
| Background jobs and schedules (payout reconciliation, rate-limit clean-up, audit checks) | Postgres queue (`20261221000001_jobs.sql`) + `lib/jobs/*`, run inside our server | Yes: no outside cron, no Redis |
| Monitoring numbers (Prometheus format) | `GET /api/metrics` with a token | Yes: any Prometheus-compatible system |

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

Use our own migration runner (pattern from Flyway, pgmigrate and postgres-migrations):

```
DATABASE_URL=... node scripts/migrate.mjs status      # what is applied, pending or skipped
DATABASE_URL=... node scripts/migrate.mjs up          # apply what is pending
DATABASE_URL=... node scripts/migrate.mjs validate    # check without changing anything (CI does this)
```

- One run at a time: a Postgres advisory lock is held for the whole run, so two servers starting together are safe.
- Each file runs in one transaction together with its history row in `schema_migrations`: applied and recorded, or
  nothing. It stops at the first failure.
- Every applied file is fingerprinted (SHA-256). If an applied file is edited or goes missing, the runner refuses to
  change anything. Fix forward with a new file; there are no "down" migrations.
- On plain Postgres add `--create-supabase-roles` (creates `anon`, `authenticated`, `service_role` like Supabase does)
  and `--skip 20261210000001_initial_schema.sql` (that file uses Supabase's sign-in tables). Connect the app with a
  login role granted `service_role`.
- A database set up by hand before the runner existed: `up --baseline` records the files as applied without running them.

## Background jobs (no outside cron)

Set `URITHI_WORKER=1` (with `DATABASE_URL`) on at least one server. That server then runs Urithi's job worker from
our own Postgres queue, built the way Graphile Worker, River and pg-boss work:

| Task | Every | What it does |
|---|---|---|
| `payouts.reconcile` | 1 min | Hands over payouts saved but never sent; asks Daraja about any payout whose outcome is unknown. Never resends an uncertain one. Does nothing while payouts are off. |
| `rate_limits.sweep` | 5 min | Removes finished rate-limit buckets. |
| `audit.check` | 15 min | Re-verifies the audit hash chain and the payout/ledger rules; logs `{"event":"audit_alert"}` and fails the job on any problem. |

- Workers claim jobs with `FOR UPDATE SKIP LOCKED`, so several servers never take the same job (tested with 20
  workers racing for 200 jobs). Running the worker on more than one server is safe and gives you a spare.
- A claimed job has a lease (5 minutes). If the server dies, another worker picks it up when the lease ends.
- A failing job retries with backoff (2, 4, 8 … seconds, at most an hour); after 10 tries it stays in `jobs` as
  failed, with its last error, for a person to look at. Nothing is dropped silently.
- Schedules live in `job_schedules`; however many workers run, each due schedule is queued once.
- Each job is logged as one JSON line (task, id, attempt, outcome, time), with no personal data.

The hourly copy of the audit chain's head to the `audit-anchors` branch (`.github/workflows/audit-anchor.yml`) stays
outside our servers on purpose: an anchor only proves something if the database's owner can't rewrite it. Any other
outside store you control (a partner's server, write-once storage) can take its place with `scripts/audit-anchor.mjs`.

## Monitoring

Set `METRICS_TOKEN` (32+ random characters) and point Prometheus, Grafana Agent or any compatible system at
`GET /api/metrics` with `Authorization: Bearer <token>`. Without the token setting the route answers 404.

Suggested alerts: `urithi_up` missing, `urithi_database_up == 0`, `urithi_jobs_failed > 0`,
`urithi_jobs_oldest_ready_seconds > 600` (no worker running), `urithi_audit_chain_intact == 0`,
`urithi_integrity_problems > 0`. Counts only: no names, phone numbers or amounts per person.
