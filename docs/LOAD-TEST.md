# Load test: Daraja callbacks on Postgres

What was measured: how the payout callback route holds up when Daraja delivers status answers many
times, including several copies of the same answer at the same moment, with the real Postgres store.
The money checks come first; the speed numbers are only reported if those pass.

> **Rate limits (since 20 Dec 2026):** the load test sends thousands of callbacks from one address, which the
> app now refuses with 429 by design. Start the server with `RATE_LIMIT_ENABLED=false` for engine load tests only;
> never set it in production.

## Result (13 Dec 2026)

| | Duplicates racing (burst) | Duplicates spread out |
|---|---|---|
| Payouts | 2,000 | 2,000 |
| Deliveries per payout | 5 | 5 |
| Requests | 10,000 | 10,000 |
| HTTP 200 | 10,000 | 10,000 |
| Server errors | 0 | 0 |
| Throughput | 333 req/s (with the audit chain, 19 Dec; 417 before) | 625 req/s (before the audit chain) |
| Latency p50 / p99 | 138 / 312 ms (226 ms p99 before) | 75 / 130 ms |
| Payouts confirmed | 2,000 (each exactly once) | 2,000 (each exactly once) |
| Ledger rows | 4,000 (one pair each) | 4,000 (one pair each) |
| Ledger sum | 0 | 0 |

After the burst run with the 19 Dec audit chain, `payout_audit_verify()` reported the chain intact and `payout_integrity` was empty.

Forged callbacks (wrong secret in the path): 5,000 sent, 5,000 refused with 404, none reached the database.

Raw output: [`load-test-results.json`](load-test-results.json) (burst) and
[`load-test-results-spread.json`](load-test-results-spread.json).

Machine: a 2-core cloud VM (Xeon 2.3 GHz, 8 GB) running the Next.js production server, Postgres 16 and the
load generator together. Those three compete for the same two cores, so treat the throughput as a floor,
not a capacity figure. No request went to Safaricom: status-result callbacks don't call out, and all data is synthetic.

## What it found, and the fix

The first burst run kept the money correct (every payout confirmed once, ledger balanced) but answered
**7,999 of 10,000 requests with HTTP 500**. When copies of the same answer arrive together, one wins the
compare-and-set and the rest lose it. The losing requests threw that conflict out of the route unhandled.

Fix (`withConflictRetry` in `lib/payouts/service.ts`, used by the callback route): a request that loses
the race re-reads the payout and runs its step again. Every step is idempotent, so the retry sees what the
winner already did and simply acknowledges. If it is somehow still racing after four tries, the route
acknowledges anyway: that request confirmed nothing, and the reconciler re-asks for the status of
anything still open, so no answer is lost. After the fix: 0 server errors in both runs.

## Run it yourself

```
# 1. A throwaway Postgres with the migration applied
psql "$DATABASE_URL" -c "create role anon nologin; create role authenticated nologin;"
psql "$DATABASE_URL" -f supabase/migrations/20261212000001_payouts.sql

# 2. Start the production server with placeholder Daraja settings and the database
#    DARAJA_ENV=sandbox DARAJA_CONSUMER_KEY=... DARAJA_CALLBACK_BASE_URL=https://placeholder.invalid
#    DARAJA_CALLBACK_SECRET=<24+ chars> DATABASE_URL=... (see the script header)
npx next build
npx next start -p 3100

# 3. In another terminal, with the same DARAJA_CALLBACK_SECRET and DATABASE_URL
node scripts/load-test.mjs --payouts 2000 --dupes 5 --connections 50 --order burst
```

The script exits non-zero if any money check fails or any request gets a server error.
