# Payout database: design and guarantees

The payout ledger is plain Postgres 16 (Supabase-compatible). Each rule below is enforced **by the database
itself**, so it holds whichever code path writes, and each has a test that fails if the rule is removed.

| Guarantee | How Postgres enforces it | Test |
|---|---|---|
| Money is whole shillings, never zero or fractional | `check` constraints on `payouts.amount_cents` | `tests/pg` schema guards |
| One open payout per person per claim | unique index `payouts_one_open_per_claim_payee` | `tests/pg` schema guards |
| A payout key can't be reused with different details | `preparePayout` compares claim, amount and recipient on every retry | `tests/integrations/payouts.test.ts` |
| Only prepared instructions can be inserted | trigger `require_prepared_v2` | `tests/pg` |
| Updates are compare-and-set; nothing can confirm except settlement | `payout_cas` (row lock + version check) refuses `confirmed` and receipt changes | `tests/pg`; verified to fail without the version check |
| Confirming and writing the ledger happen together or not at all | `settle_payout_v2`: one transaction, row lock, evidence and version checks | `tests/pg`, `labs/ledger-20m/postgres-check.sql` (interrupts it halfway) |
| Ledger is append-only, even for the table owner | triggers refuse `UPDATE`/`DELETE`/`TRUNCATE` on `payout_postings`, and `DELETE`/`TRUNCATE` on `payouts` | `tests/pg` "append-only ledger"; fails if the trigger is dropped |
| Every payout's entries are exactly one balanced pair | deferred constraint trigger `payout_postings_balanced`, checked at commit | `tests/pg`; fails if the trigger is dropped |
| No phone numbers in the ledger | constraint `payout_postings_no_phone_numbers`; accounts are named by payout key | `tests/pg`, property tests |
| Browser and anonymous roles see nothing | row-level security on, no policies, grants revoked from `anon`/`authenticated` | migration review |
| Problems are visible | view `payout_integrity` lists unbalanced ledgers, confirmations without a pair or receipt, pairs without confirmation | `tests/pg` (empty when healthy, names each kind of damage) |
| No payout above M-PESA's limit | constraint `payouts_amount_within_mpesa_limit` (KSh 250,000 per transaction, Safaricom tariffs page), also checked in `preparePayout` and `buildB2CRequest` | `tests/pg` round 2; unit tests |
| Only real state changes (e.g. never back to `prepared`, never out of `refused`/`failed`) | trigger `payouts_guard_update` with the engine's transition table | `tests/pg` round 2; fails if the trigger is disabled |
| Amount, phone number, claim and remarks are frozen; receipt, conversation id and provider report are write-once; version +1 exactly; history only grows | same trigger | `tests/pg` round 2 |
| Tamper-evident audit trail | every payout write and ledger entry is copied to `payout_audit`, each row SHA-256-sealed over the previous one; `payout_audit_verify()` names the first broken row; the audit table is append-only | `tests/pg` round 2 (edits, deletions and off-the-record changes are all detected); fails if the trigger is disabled |
| Changes made with the safety checks switched off are visible | `payout_integrity` reports "changed outside the audit trail" when a payout differs from its last audited copy | `tests/pg` round 2 |
| Schema changes are applied exactly once, in order, and never silently edited | our runner `scripts/migrate.mjs`: `schema_migrations` with a SHA-256 per file, advisory lock, one transaction per file | `tests/pg/migrate.test.ts` (two runners at once, edited file, missing file, failing file, baseline) |
| Background jobs run once, survive crashes, and are never silently dropped | `jobs` / `job_schedules` with `FOR UPDATE SKIP LOCKED`, leases, backoff, kept-as-failed, `NOTIFY urithi_jobs` | `tests/pg/jobs.test.ts`; 14 of 14 planted bugs caught |
| Tables and functions added later aren't exposed to browser roles | default privileges revoked for `anon`/`authenticated`, and `execute` on new functions revoked from `PUBLIC` | `tests/pg` round 2 creates a table and a function and checks |

Connections (OWASP Database Security Cheat Sheet): verified TLS is required for any database not on the same
machine, and every pool sets `statement_timeout` 10 s, `lock_timeout` 3 s, and
`idle_in_transaction_session_timeout` 15 s, so one stuck query can't hold payouts hostage
(`lib/payouts/runtime.ts`, `poolConfig`).

Under load: 10,000 racing duplicate callbacks against this schema, with every trigger active, gave 10,000
HTTP 200s, 2,000 payouts confirmed once each and a balanced ledger (`docs/LOAD-TEST.md`).

## What we learned from other projects

- **pgledger** (github.com/pgr0ss/pgledger, MIT): a double-entry ledger written entirely in Postgres. We
  matched its rule that a reused idempotency key with a different request is an error, not a silent replay,
  and its "the database owns the invariants" approach. We did not adopt its per-account running balances:
  Urithi has no wallets, only one pair per payout, so a zero-sum-per-payout rule is simpler and stricter here.
- **pg_ledger** (Rails/Postgres): entries are immutable in Postgres itself, so `UPDATE` and `DELETE` raise.
  Adopted as the append-only triggers.
- **TigerBeetle**: double-entry with immutable history and two-phase (pending then posted) transfers. Urithi's
  payout states follow the same idea: a payout is "prepared/sent" (pending) and only becomes "confirmed"
  (posted) on a matching status check, and is never re-sent.
- **OWASP Database Security Cheat Sheet**: least privilege, the application not owning the schema, encrypted
  connections. Adopted as the role grants, TLS requirement and timeouts.
- **pgAudit**: statement-level audit logging. Recommended for a hosted deployment (Supabase supports it as an
  extension); not enabled in this repository because it is configured on the server, not by migration.

No code was copied from these projects; the patterns were re-implemented and tested here.

## Round 2 (19 Dec 2026): what it costs and what it doesn't cover

- **Load:** the audit chain writes entries one at a time so it never forks. The burst test (2,000 payouts, each callback delivered 5 times, 50 connections) still passed every money check with zero errors: 10,000 requests at 333 per second, p99 312 ms (455 per second and p99 206 ms before). The audit chain verified across all entries afterwards.
- **What the hash chain proves:** any edit, deletion or reordering of past audit rows is detected. A full rebuild of the chain by someone with admin rights is caught by **anchors**: `scripts/audit-anchor.mjs` saves the chain head outside the database every hour (`.github/workflows/audit-anchor.yml`, dormant until the `AUDIT_DATABASE_URL` secret exists) and checks every saved anchor still matches. Tested: a rebuilt chain passed `payout_audit_verify()` on its own and failed the anchor check. The `urithi_auditor` role can read only the fingerprint and run verification.
- **Backups:** turn on Supabase point-in-time recovery on day one. `scripts/restore-drill.sh` backs up, restores into an empty database and proves the copy: chain intact and equal to the source head, saved anchors match, ledger balanced, integrity empty, row counts equal, ledger still refuses edits. Tested: passes on a good copy, fails on a tampered one, refuses a non-empty target. Run it before the first real payout, then monthly.
- **Statement reconciliation:** `scripts/reconcile-statement.mjs` matches the M-PESA organisation statement (CSV) against confirmed payouts and names money missing from either side, amount and status mismatches; fees are totalled separately. Amounts are parsed as text into integer cents.
- **Threat model:** [`THREAT_MODEL.md`](THREAT_MODEL.md).
