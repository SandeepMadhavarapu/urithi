# Urithi | Ledger 20M kit (merged)

**Status (13 Dec 2026):** merged into `main`. The patch below was applied to the current code (it was
written against `c406b6d`, seven commits behind), ported to the Postgres store, crash, property and load
tests added since, and rerun:

| Check | Result |
|---|---|
| `node run.cjs` | PASS: 20,000,000 simulated histories, 20 patterns × 1,000,000 (90 s, Node 22, 2 cores) |
| `node --no-warnings crash.cjs` | PASS: 40 child exits at four commit points, reopen, replay, integrity; 12 processes on one key |
| `node verify.cjs` | PASS: bundle digest, 20 result records and counts agree |
| `postgres-check.sql` on a disposable Postgres 16 | PASS: an interrupted settlement leaves no partial write; replays settle once (this was "open" below) |
| `reconcile.sql` after the test runs | 0 rows flagged |
| Repository suites | 180 unit tests (100% coverage of payouts and integrations), 13 Postgres tests (100% of the store), 12 browser tests, load test 10,000/10,000 |

Changes from the original package:

- `backend.cjs` is rebuilt from the merged repository source (`node build.cjs` from this folder after
  `npm install` at the repo root), not the bundle that came in the zip.
- **Case 19 (`changedReplay`)**: a contradicting status answer for an already-confirmed payout now moves
  it to **review** with a `contradicting_status` event. The original threw a conflict, and the callback
  route acknowledges a persistent conflict, so the contradiction would have been dropped without a trace.
  The ledger is untouched either way.
- `postgres-check.sql` includes the migrations by path relative to this folder.
- Ledger accounts are pseudonymous: the beneficiary account is `beneficiary:<payout key>`, not the phone
  number (migration `20261213000002`). `stress.cjs` and `reconcile.sql` expect that name. Rerun after the change: all checks PASS.
- The copied application source and tests in the zip were not added: the repository is the source.

The original package README follows.

---

## Settlement recovery review (original)
Candidate patch for c406b6d0f07917298d14b16a8ce65d44b3a124af. No live transactions or production deployment. PostgreSQL acceptance remains open.

## Reproduce
Extract to a writable directory. Node 24.19.0. Double click RUN.cmd or run node run.cjs then node --no-warnings crash.cjs and node verify.cjs. No npm install or secrets needed for these checks. Use a fresh extraction for every run. Output files are overwritten. A failed run can leave old output, so require zero exit and the PASS lines. REPORT.html is a frozen snapshot. SHA256SUMS covers the original package only. For a single template use node stress.cjs 1000000 0 1 (zero-based start, number of suites). Failures print the template and local index. The ID is template index times one million plus local index. The 20 million iterations vary keys, amounts, timestamps and beneficiaries across 20 fixed failure/success patterns. Four processes execute isolated in-memory stores. Same-key races use JS promise scheduling. This is neither a database throughput test nor 20 million distinct business rules.

## Changes
The earlier checkout already posted before confirming. The remaining split-write gap could leave postings after a failed state update. This version uses one settlement operation. It binds the current query, amount, receipt and payout, checks version before new writes, derives both accounts from stored fields and rejects partial or inconsistent pairs. Exact matching status replay can restore an entirely absent pair. Conflicting replay requires investigation. No retry of the payment instruction for repair. A callback alone never settles. The status response must include a receipt or transaction ID. Previously one test accepted a bare status using callback evidence. The updated test requires review. Store tests now target the new settlement contract. No claim of unchanged test coverage.

## Integration and gates
Use git apply --check then git apply with the full path of ledger.patch in a clean branch at the specified commit. Rebuild against installed dependencies using node build.cjs in the extracted folder (expects the original checkout at ~/urithi). Run the repository unit suite in the patched checkout. The included frozen bundle contains selected dependencies, not the full app. Unit log covers 164 updated tests including scripted provider and adapter checks. Type check scope was payout modules and integration tests.
Do not deploy this SQL until tested. postgres-check.sql creates roles and tables in an empty disposable PostgreSQL cluster only. Run psql -X -v ON_ERROR_STOP=1 -f postgres-check.sql there as an administrator. Never run this fixture against a shared database. Then test concurrent sessions, process restart, real PostgREST grants/RLS and callback redelivery on disposable staging. SQL and application must transition together with old writers drained. Review execute grants and schema ownership. Rehearse backups and rollback in staging. Run reconcile.sql before cutover. Investigate every flagged key against authoritative provider records. Never resend as a ledger repair. Missing pairs require validated matching status evidence. Partial rows require controlled human reconciliation. Review late contradictions before allowing new instructions. No automated historical scan or provider retry scheduler is deployed.
SQLite crash.cjs is an independent transaction model. It checks process exit after first leg, both legs, state change and commit. It reopens and verifies integrity then replays twice. The initial contention harness had a lock error. The final harness configures WAL once and waits for locks. PostgreSQL could not start locally (Windows error 623). The memory store is nondurable. Neither simulation proves provider authenticity, exactly-once external delivery or production readiness.

## Research translated into design
* TigerBeetle linked events inspired the all-or-nothing write boundary. https://github.com/tigerbeetle/tigerbeetle/blob/main/src/clients/java/README.md
* Formance idempotency ties a key to request content. Urithi compares stored business fields rather than adopting its hash infrastructure. https://github.com/formancehq/ledger/blob/main/docs/technical/architecture/subsystems/admission/idempotency.md
* PostgreSQL transactions and row locks underpin the proposed single RPC. https://www.postgresql.org/docs/current/tutorial-transactions.html and https://www.postgresql.org/docs/current/explicit-locking.html
* SQLite crash testing informed reopen checks. Process exits do not emulate torn disk sectors or power failure. https://www.sqlite.org/testing.html
* FoundationDB simulation inspired replayable indexed faults. This harness does not simulate an entire distributed system. https://github.com/apple/foundationdb/tree/main/fdbserver/workloads
Original integration code. No third-party ledger engine vendored. Existing dependency licenses included.
