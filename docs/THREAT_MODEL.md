# Threat model (STRIDE)

Last reviewed: 19 December 2026. Method: STRIDE (spoofing, tampering, repudiation, information disclosure,
denial of service, elevation of privilege), checked against OWASP ASVS 5.0 for a financial application.

Every control below names the test or check that proves it. "Planned" means not built yet; "Owner" means
it needs a person, not code.

## What we protect

| Asset | Why it matters |
|---|---|
| Families' answers and plans | Grief, family details and money amounts. Kept only on the family's own phone. |
| Payout money (not live yet) | Money of a deceased person, owed to the right heir. Must move once, to the right person, and be provable. |
| The payout ledger and audit trail | The proof of every shilling. Must be impossible to change quietly. |
| Daraja credentials and the callback secret | Whoever holds them can request payouts or forge answers. |
| Families' trust | One fake Urithi asking for a PIN, or one wrong rule, undoes it. |

## Who might attack, and how

| Attacker | Realistic goal |
|---|---|
| Fraudster outside the family | Pretend to be the heir; phish families for PINs with a look-alike site. |
| Family member in a dispute | Claim money that belongs to someone else. |
| Internet attacker | Break the site, steal data, forge payment callbacks, flood the service. |
| Supply-chain attacker | Slip malicious code in through a dependency or a CI action. |
| Insider or stolen admin access | Edit payout records or the ledger and hide it. |

## Threats and controls

### Spoofing

| Threat | Control | Proof |
|---|---|---|
| Look-alike site asks families for a PIN | Every page states Urithi never asks for a PIN, OTP or password, and names the only real address. AKP answers any PIN question with the safety warning first. | e2e `demo-journey`, `tests/akp/brain.test.ts`, hourly live check |
| Forged Daraja callback says "paid" | Callbacks are notifications only: money is confirmed only by a status query we start, matched by query id, amount and receipt. The callback path holds a 24+ character secret checked in constant time; optional source-IP allowlist. | `tests/integrations`, load test (5,000 forged callbacks refused, none reached the database) |
| Someone claims as an heir they are not | Out of Urithi's hands: Safaricom and UFAA check original documents in person. Urithi warns that false affidavits are perjury. | Terms page, rules `safety-perjury-warning` |
| Stolen GitHub or Vercel login | **Owner:** two-factor sign-in on both; branch protection on `main`. | Not yet done |

### Tampering

| Threat | Control | Proof |
|---|---|---|
| Change a payout's amount, phone number or claim | Frozen in the database after creation (trigger `payouts_guard_update`). | `tests/pg` round 2 |
| Skip a step, re-send money, confirm without proof | Database state machine; confirmation only through `settle_payout_v2` with matching evidence; one open payout per person per claim. | `tests/pg`; mutation-checked |
| Pay above M-PESA's limit | `amount_cents <= 25,000,000` (KSh 250,000) in the database, the engine and the Daraja request builder. | `tests/pg`, unit tests |
| Edit or delete ledger rows | Append-only triggers on the ledger, payouts and audit trail, even for the table owner; ledger must balance at commit. | `tests/pg`; mutation-checked |
| Rewrite history with admin rights | SHA-256 hash chain over every payout write and ledger entry; integrity view flags rows changed with triggers off; chain head anchored hourly outside the database. | `tests/pg` round 2; anchor demo: a full chain rebuild passed `payout_audit_verify()` but failed the anchor check |
| Money leaves M-PESA without a record here | Daily statement reconciliation flags unknown receipts, missing receipts, amount and status mismatches. | `tests/integrations/statement.test.ts`; script run on 2,000 synthetic payouts |
| Forged encrypted data accepted via a shortened integrity tag | AES-GCM decryption demands full 16-byte tags and 12-byte IVs. | `tests/security/security.test.ts` (found by Semgrep) |
| Malicious dependency or CI action | Dependabot waits 7 days before proposing a new version (most hijacked packages are caught within days); lockfile installs (`npm ci`), `npm audit` in CI, Dependabot, dependency review on pull requests, every action pinned to a commit SHA, CodeQL. | CI |
| A schema change edited after it ran, or run twice by two servers | Own migration runner: SHA-256 fingerprint per applied file (refuses to run if one changed or vanished), advisory lock, one transaction per file, stops at the first failure. CI applies and validates every migration with it. | `tests/pg/migrate.test.ts`; 7 of 8 planted bugs caught, the 8th has no effect because Postgres already runs a multi-statement file as one transaction |
| Two workers run the same background job, or a crashed worker loses one | Own Postgres queue: `FOR UPDATE SKIP LOCKED`, leases, only the claiming worker can finish a job; every task safe to run twice. | `tests/pg/jobs.test.ts` (20 workers, 200 jobs, each run once); 14 of 14 planted bugs caught |
| Wrong rule shown to a family | Rules file versioned and dated, each rule linked to its Safaricom or UFAA source; AKP answers only from checked entries and says when she doesn't know. | `tests/rules`, `tests/akp` |

### Repudiation

| Threat | Control | Proof |
|---|---|---|
| "I never sent that payout" / "that record was different" | Every write is in the hash-chained audit trail with database user, transaction id and microsecond time; payouts carry an append-only event history; receipts are write-once. | `tests/pg` round 2 |

### Information disclosure

| Threat | Control | Proof |
|---|---|---|
| Families' data leaks from a server | No server copy: answers stay in the browser; questions to AKP never leave the phone; download and delete on the Privacy page. | Code review; e2e |
| Browser roles read money tables (Supabase) | RLS on, no policies, grants revoked; future tables and functions get no browser grants by default; no `security definer` function executable by browser roles. | `tests/pg` round 2 (catalog checks) |
| Phone numbers in the ledger | Ledger accounts are named by payout key; a constraint refuses anything that looks like a phone number. | `tests/pg`, property tests |
| Secrets in the repository | `.env*` ignored; GitHub secret scanning and push protection on; full history scanned 18 Dec (clean). | GitHub settings; manual scan |
| Data sent over the network | HTTPS only with HSTS; verified TLS to non-local databases. | `tests/e2e/security-headers.spec.ts`, `poolConfig` tests |

### Denial of service

| Threat | Control | Proof |
|---|---|---|
| Make a page show a server error with a crafted request (screenshot-able "I broke it") | A malformed internal router header made Next.js (15.5.31 and 16.5.3) answer 500, and Next hides that header from middleware; `scripts/patch-next.mjs` runs on every install, makes Next treat it as absent, and fails the install if Next's code changes shape. | Found by our attack run (live site returned 500 before the fix); e2e regression test; 598-request attack run: 0 server errors |
| Exhaust memory with a huge callback body | Callback bodies are read as a stream and cut off at 16 KB (also refused up front by Content-Length). | Attack run: 5 MB bodies get 413 |
| Flood the site | App-level rate limits (above) on any host, plus the host's network protection (Vercel's firewall, or your load balancer when self-hosted); works offline after one visit. | Stress test (Vercel returned 403 to a flood), e2e |
| Flood the pages from one address | Per-visitor rate limit in the app's own code (GCRA, 300 a minute), 429 with Retry-After; works on any host. | `tests/security/rate-limit.test.ts`, e2e `rate-limit.spec.ts` (mutation-checked), container CI job |
| Flood or oversize callbacks, or guess the secret path | Shared Postgres rate limit (600 a minute per caller) checked before anything else, fails closed; unknown path returns 404; body size cap; database timeouts (statement 10 s, lock 3 s). | `tests/pg/rate-limit.test.ts` (100 simultaneous hits, exactly 10 allowed), e2e, load test |
| Spoof the caller address to dodge limits or the IP allowlist | Address read only from the proxy-added right end of X-Forwarded-For (configurable header and hop count); the client-written left end is ignored. | `tests/security/rate-limit.test.ts`, e2e (changing the left part doesn't help) |
| Site down without anyone knowing | Hourly live check emails the owner; `/api/metrics` (token-protected, Prometheus format) for any monitoring system, with suggested alerts. **Owner:** 5-minute uptime monitor. | `uptime.yml`, `docs/SELF-HOSTING.md` |
| Scheduled checks stop because an outside cron service is down | Reconciliation, clean-up and audit checks run from our own Postgres job queue inside our server (`URITHI_WORKER=1`); failed jobs are kept and counted (`urithi_jobs_failed`). | `tests/jobs`, `tests/pg/jobs.test.ts`; live run against Postgres |
| Database lost | **Planned at go-live:** Supabase point-in-time recovery; monthly restore drill. | `scripts/restore-drill.sh` (passes on a good copy, fails on a tampered one) |

### Elevation of privilege

| Threat | Control | Proof |
|---|---|---|
| Application key misused to change records directly | The application role can't `UPDATE`/`DELETE` money tables; it can only call narrow functions that enforce the rules. | `tests/pg` |
| Script injection on the marketing website | Website policy allows scripts from its own files only (no inline scripts). | Every route checked under the strict policy: 0 violations |
| Script injection in the browser | Strict CSP with per-request nonce and `strict-dynamic`; `object-src 'none'`, `base-uri`, `form-action`, `frame-ancestors 'none'`; pages accept only GET/HEAD. | `tests/e2e/security-headers.spec.ts`, attacker-probe test |
| Auditor access used to read payouts | `urithi_auditor` can only read the chain fingerprint and run verification. | `tests/pg` |

## Residual risks (what is still open)

1. **No independent penetration test yet.** Everything above was built and tested by the same team. Required before any real money moves.
2. **Two-factor sign-in and branch protection** on GitHub and Vercel are not confirmed on. Highest-impact open item.
3. **Legal:** data-protection registration (ODPC) and a lawyer's review of the Terms and the payout process.
4. **Kiswahili text** needs a native speaker's review; a mistranslated rule is a safety issue.
5. **The audit-anchor branch** should be protected from force-pushes once anchoring starts.
6. **Anchoring and the restore drill** are built and tested locally; they start running when the live database exists.
7. **Statement format:** the reconciliation reads the column names printed on M-PESA statements; confirm against a real organisation-portal export before relying on it.
8. **Daraja callbacks are not signed by Safaricom.** The path secret and IP allowlist reduce the risk but don't remove it, which is why a callback never confirms money on its own.
9. **Phone numbers in payout records** still need a redaction job at the end of retention (see `DPIA.md`); the ledger itself holds none.
10. **Identity adapters** (SIM-swap, ID register, liveness) are shaped like the real contracts but have only run against simulated sources.
11. **Production M-PESA access** has not been requested or granted. One sandbox payout has run end to end (15 Dec 2026, receipt ULF030GX4F; see `SANDBOX-RUN.md`).

## Review triggers

Update this document when payouts go live, when a new integration or data store is added, after any
incident, and at least every six months.

## Detail from the earlier review (still valid)

### Demo build (deployed)

The demo has no backend, no API routes, no accounts and no secrets. All data stays in the user's browser.

| Threat | Example | Control | Evidence |
|---|---|---|---|
| **Spoofing** | A scammer poses as Urithi or Safaricom and asks for a PIN | Every page states Urithi never asks for a PIN/OTP or sends SMS links; every plan repeats it | `messages/en.json`, `rules/…json` safety rules |
| **Tampering** | Edited local-storage records, or malicious files | Records re-validated with strict schemas on load; magic-byte checks, 10 MB cap, active-PDF rejection | `lib/demo-store.ts`, `tests/security/security.test.ts` |
| **Repudiation** | — | Not applicable without a server (see Phase 2) | |
| **Information disclosure** | GPS location inside a photo of a death certificate; XSS exfiltrating data | In-browser EXIF/GPS detection and stripping; nonce CSP with `strict-dynamic` and `connect-src 'self'` | `lib/security/validation.ts`, `middleware.ts`, e2e CSP test |
| **Denial of service** | Huge phone photos crashing the tab | Stripper uses buffer slices (tested on 9 MB); 10 MB cap | `tests/security/security.test.ts` |
| **Elevation of privilege** | Smuggling extra fields (ID numbers) into plans or PDFs | Zod `.strict()` schemas reject unknown fields | `tests/rules/engine.test.ts`, `tests/security/security.test.ts` |

### Abuse cases

1. **A fraudster uses Urithi to learn how to claim someone else's money.** Urithi only repeats public process information, holds no money or account access, and every plan warns that impersonating a claimant is perjury. Safaricom still verifies original documents in person.
2. **Family member tempted to use the deceased's PIN.** Shown as a red warning on every plan and on the visit pack.
3. **Phishing.** Header banner on every page.
4. **Photo leaks home location.** Scan checker strips GPS before the family shares a photo.

### Phase 2 (designed, not deployed)

| Threat | Control |
|---|---|
| Stranger reads another family's case | RLS `owner_id = auth.uid()` on every table; UUID keys; 404 on miss |
| Stolen password | TOTP MFA (AAL2) enforced in RLS and in the upload function |
| Storage breach | AES-256-GCM envelope encryption, per-file keys wrapped by a Vault master key |
| Audit tampering | Hash-chained, append-only `case_events` (UPDATE and DELETE blocked); survives case deletion |
| Re-identification from statistics | Aggregates suppress groups under 5 and are not readable by users |
| Upload to someone else's case | Ownership checked before any storage write |

### Payout engine and identity checks (built and tested, not deployed)

Money moves only through the server. The browser never decides that anything is paid.

| Threat | Example | Control | Evidence |
|---|---|---|---|
| **Spoofing** | Forged "payment completed" callback | Random secret in the callback path (constant-time compare), optional Safaricom IP allowlist, strict schema; a callback never confirms anything, it only triggers a status query | `app/api/payouts/daraja/…/route.ts`, `tests/integrations/*`; 5,000 forged requests all refused (`docs/LOAD-TEST.md`) |
| **Spoofing** | Claimant impersonates a relative, or hijacks the deceased's number | ID-register match, recent SIM-swap check (an outage counts as a risk, never a pass), liveness + face match, 7-day objection window | `lib/integrations/identity.ts` (`OUTAGE_POLICY`) |
| **Tampering** | Status answer with the wrong amount or receipt | Confirm only when the amount matches the instruction and the receipt matches any earlier report; otherwise route to human review | Property test: 10,000 random provider histories (`tests/property/money.test.ts`) |
| **Tampering** | Two workers update one payout at once | Compare-and-set on a version number (`payout_cas`); losers re-read and retry; DB constraints refuse fractional shillings and a second open payout to the same person | `tests/pg/pg-store.test.ts` on Postgres 16; verified to fail if the version check is removed |
| **Tampering** | Money recorded but payout not confirmed, or the reverse, after a crash | One transaction writes both ledger entries and the confirmed state (`settle_payout_v2`, row locked); the general update path cannot confirm or change a receipt; inserts must be prepared instructions | `tests/pg/pg-store.test.ts`; `labs/ledger-20m/postgres-check.sql` interrupts a settlement and finds no partial write |
| **Repudiation** | "We never received it" / "you paid twice" | Append-only state history per payout, provider receipt stored, double-entry ledger with one pair per payout key | `lib/payouts/service.ts`, migration `payout_postings` primary key |
| **Information disclosure** | Payout tables read from the browser | Row-level security on, no policies, `anon`/`authenticated` revoked: server role only | `supabase/migrations/20261212000001_payouts.sql` |
| **Information disclosure** | Secrets in logs or the client | Daraja credentials server-only; the request builder never logs the credential; `.env.local` is gitignored | `lib/integrations/daraja.ts`, `.gitignore` |
| **Denial of service** | Callback floods or duplicate storms | 16 KB body cap; forged requests rejected before any DB work; racing duplicates handled without errors (10,000 of 10,000 returned 200) | `docs/LOAD-TEST.md` |
| **Elevation of privilege** | Resending an uncertain payout to "fix" it | Never resent automatically: one send per key ever, and an unknown outcome is resolved only by status query or a person | Crash-at-every-step test (260 crash/recovery runs), 10M and 20M kits |
