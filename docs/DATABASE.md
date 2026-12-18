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
