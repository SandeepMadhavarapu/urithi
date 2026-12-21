[![Make missing dates explicit · animated illustration](https://raw.githubusercontent.com/SandeepMadhavarapu/SandeepMadhavarapu/main/covers/3.gif)](engineering/decisions/01.md)

[**Engineering challenge**](engineering/decisions/01.md) · [View data](engineering/results.csv) · [Inspect code](https://github.com/SandeepMadhavarapu/urithi/blob/c0d5ae10bc9c8cd69b0eec04fa049703a34df28b/lib/rules/engine.ts#L215-L242) · [Run checks](engineering/decisions/01.md#reproduce)

[**Live demo**](https://urithi-ke.vercel.app/) · [Inspect architecture](https://sandeepmadhavarapu.github.io/SandeepMadhavarapu/os/#engineer/2) · [Reproduce results](https://sandeepmadhavarapu.github.io/SandeepMadhavarapu/os/#engineer/2/run) · [Try an edge case](https://sandeepmadhavarapu.github.io/SandeepMadhavarapu/os/#play/2)

<details>
<summary>Engineering X-ray · Architecture, trade-offs and tests</summary>

A family needs to know what to bring before visiting an office. I built a six-question flow in English and Kiswahili that prepares a checklist and letters locally.

**Design decision** — Balance bands avoid asking for exact amounts. In the simulated online flow a seven-day objection window cannot prove affirmative consent. No money moves.

**Evidence** — The README records 62 unit tests and 100% line and branch coverage for the rules engine. This scope excludes external payment and identity systems. [Test scope](README.md#test-it)

**Try it** — Try a contested case in the simulation. Check the referral path and run the coverage report with `npm run test:coverage`. [Setup and test commands](ENGINEERING.md#reproduce-a-check) · [Static system diagram](docs/project-banner.svg)

</details>

[Try the prototype](https://urithi-ke.vercel.app/) · [Engineering guide](ENGINEERING.md) · [Contribute](CONTRIBUTING.md) · [Security](SECURITY.md)

# Urithi — claim a loved one's M-PESA money

[![Urithi CI](https://github.com/SandeepMadhavarapu/urithi/actions/workflows/ci.yml/badge.svg)](https://github.com/SandeepMadhavarapu/urithi/actions/workflows/ci.yml)
[![CodeQL](https://github.com/SandeepMadhavarapu/urithi/actions/workflows/codeql.yml/badge.svg)](https://github.com/SandeepMadhavarapu/urithi/actions/workflows/codeql.yml)

> *Urithi* is Kiswahili for "inheritance".

When an M-PESA customer dies, their wallet is frozen. To release the money, the family has to bring the right documents to a Safaricom retail centre — and **which** documents depends on the balance. If nobody claims within **2 years** of the account's last transaction, the money is sent to the Unclaimed Financial Assets Authority (UFAA), and Safaricom can no longer pay it. About **KSh 3.2 billion** in M-PESA funds had been surrendered to UFAA as at November 2024 (from deceased customers, lost SIMs and other causes).

Urithi is a two-minute guide for the family. It works out the right claim path, the exact document checklist, the office to visit and the time left on the 2-year clock. It also drafts the letters they need and prints a one-page visit pack for the counter.

**Urithi never connects to M-PESA, never asks for a PIN, and never moves money.**

> Independent student prototype. Not affiliated with, endorsed by, or connected to Safaricom PLC or UFAA. General information, not legal advice.

---

## System overview

[Try the prototype ↗](https://urithi-ke.vercel.app) · [More projects](https://github.com/SandeepMadhavarapu)

```mermaid
flowchart LR
  A["Six questions"] --> B["Eligibility rules"] --> C["Printable visit pack"]
```

The rules use a balance range. Families can prepare letters in their browser without entering an exact balance or a PIN. The prototype has no connection to M-PESA and moves no money.

## What works today (the demo)

| Feature | Status |
|---|---|
| Rules engine for all three Safaricom balance tiers + UFAA route | ✅ Live, deterministic, 100% test coverage |
| 2-year UFAA clock (from last transaction, or estimated from month of death) | ✅ Live |
| Claim-readiness score ("2 documents missing before you go") | ✅ Live |
| Six-question wizard (no ID numbers, no exact balances) | ✅ Live |
| Draft cover letter, affidavit, and request letters to Chief / DCC / Public Trustee (PDF) | ✅ Live — generated **in the browser** |
| Printable one-page visit pack | ✅ Live |
| Document scan checker — detects and removes hidden GPS data from photos | ✅ Live — runs **in the browser** |
| English / Kiswahili | ✅ Interface and plain-language rule summaries (Kiswahili machine-drafted, needs native review) |
| Privacy: export and delete everything | ✅ Live |

**Nothing is sent to a server.** Plans live in the browser's local storage. The Content-Security-Policy only allows the page to talk to its own origin, and the demo has no API routes at all.

## Urithi Verify: online claim concept (`/verify`)

The guide above helps families get through today's in-person process. **Urithi Verify** asks the next question: could small balances (up to KSh 30,000) be claimed online, safely? It's a clickable prototype with a family app, a relative's objection link, a basic-phone (USSD) menu, a staff review console and an impact view. Underneath it is a tested state machine:

- death-record and ID checks
- reused-face and SIM-swap fraud flags
- a 7-day family objection window
- two-person approval
- payout only to the claimant's own registered number, with idempotent confirmation
- a hash-chained audit trail

**Every external check is simulated and no money moves.** See [docs/VERIFY.md](docs/VERIFY.md).

## What is designed but not deployed (Phase 2)

Accounts and syncing across devices. The code and schema are in the repo, clearly marked, but **not switched on**:

- `supabase/migrations/…_initial_schema.sql` — Postgres with Row Level Security on every table, TOTP-MFA (AAL2) required for the document vault, a hash-chained append-only audit log that survives case deletion, and k-anonymous aggregates (groups under 5 hidden, not readable by users).
- `supabase/functions/encrypt-upload` — AES-256-GCM envelope encryption with a per-file key wrapped by a master key in Supabase Vault; ownership checked before any storage write.
- `supabase/functions/purge-expired` — deletes closed cases and their files 90 days after closure (crypto-shredding), keeping the audit trail.
- `tests/rls/rls.test.sql` — cross-user isolation, MFA gate, audit immutability and aggregate privacy checks (run against a local Supabase stack).

## Integration-ready layer

- **Payouts (Daraja B2C):** server-only adapter and payout service. Every instruction is stored
  before it is sent, sent once, never resent when the outcome is unknown, and confirmed only by a
  Transaction Status check, because Daraja callbacks are unsigned. See `lib/payouts/` and
  `app/api/payouts/daraja/`. Off unless configured; a sandbox check script is in `scripts/`.
- **Records and identity:** adapters for the death register, the national ID registry (through a
  licensed KYC provider), SIM-swap (GSMA CAMARA) and liveness, each with a simulated twin that the
  demo uses and a stated outage behaviour. See `lib/integrations/identity.ts`.
- **Labs:** `labs/security` (V3), `labs/family` (V5: several heirs, a protected minor), `labs/backend-10m` (10 million synthetic cases across ten backend suites; run `node run.cjs --run` there) `labs/enterprise` (staff desk: member, heirs, reviewer, supervisor and auditor take one case from family plan to simulated payout, with signed history, two-person sign-off and Peter's share locked; run `node server.mjs` there) and `labs/ledger-20m` (20 million simulated settlement histories across 20 failure patterns, a SQLite crash model and a Postgres interruption check; run `node run.cjs` there).
  Open `/labs/family.html` and `/labs/security-report.html` when running the app.

Details, contracts and sources: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

### How the payout backend is tested

- **Daraja sandbox, end to end (15 Dec 2026):** a KSh 10 B2C payout was accepted, its result callback
  received, and the result confirmed by a TransactionStatus query (Completed, receipt ULF030GX4F). Safaricom's
  real callback bodies are replayed through the engine in `tests/integrations/sandbox-replay.test.ts`. See
  [docs/SANDBOX-RUN.md](docs/SANDBOX-RUN.md).

- **Atomic settlement:** confirming a payout and writing its two ledger entries is one database
  transaction (`settle_payout_v2`), so there is no moment where money is recorded but not confirmed, or the
  reverse. It needs a receipt from the status check; an exact replay changes nothing (or restores a lost
  pair); a contradicting answer after payment sends the payout to human review. The database refuses to
  insert anything but a prepared instruction, and the ordinary update path can never confirm.
- **Database rules enforced by Postgres itself:** the ledger is append-only even for its owner, every payout's
  entries must be one balanced pair at commit, and an integrity view lists anything inconsistent. See
  [docs/DATABASE.md](docs/DATABASE.md) for each guarantee and its test.
- [Running Urithi anywhere](docs/SELF-HOSTING.md): Docker, plain Node, proxies, rate limits, our own migration runner, background job queue and metrics. Nothing depends on Vercel.
- **Real Postgres:** `PgPayoutStore` runs on the real migration in CI (`postgres:16` service). It covers the
  store contract, database-level money guards, and races on separate connections: 32 senders and the
  provider is asked once; 32 duplicate status answers and exactly one ledger pair. Run `npm run test:pg`
  with `TEST_DATABASE_URL` set.
- **Crash at every step:** the flow is killed before and after each of its 10 store operations (settlement is
  one atomic write), then the recovery pass is killed at 12 more points (260 runs). After recovery: at most one send, ledger balanced,
  confirmed only if the money really moved, nothing stranded.
- **Property-based (fast-check):** 10,000 random histories of provider behaviour (duplicates, reorders,
  timeouts, refusals, lost answers, wrong amounts or receipts). Deliberately breaking the resend, amount or
  receipt check makes the suite fail.
- **Load test:** 10,000 status callbacks (5 racing copies per payout) plus 5,000 forged ones against the
  production server on Postgres. It found racing duplicates returning HTTP 500; after the fix all 10,000
  returned 200, every payout was confirmed once, and the ledger balanced. See [docs/LOAD-TEST.md](docs/LOAD-TEST.md).
- **Security scans:** CodeQL (security-extended) on every push and weekly, Dependabot, and npm audit for the
  app and the site in CI.
- **Data protection:** [docs/DPIA.md](docs/DPIA.md) (Kenya Data Protection Act 2019) and
  [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## The rules

All rules live in one versioned file: [`rules/ke-mpesa-succession.v1.json`](rules/ke-mpesa-succession.v1.json). Each rule carries its official source URL and the date it was last checked. See [`docs/SOURCES.md`](docs/SOURCES.md).

| Balance | Always needed | Plus any ONE of |
|---|---|---|
| KSh 1 – 30,000 | Safaricom next-of-kin form, death certificate, claimant's original ID | Affidavit + Chief's letter · DCC/CC letter · Public Trustee letter · court grant |
| KSh 30,001 – 200,000 | same | DCC/CC letter · Public Trustee letter · court grant |
| Above KSh 200,000 | same | Court grant only (Probate or Letters of Administration) |
| Unknown | same | Shown as "above 200,000" so the family is never turned away |
| 2+ years untouched | UFAA Form 4B, Form 5, certified ID, KRA PIN, payment form | Certificate of Confirmation of Grant · Certificate of Summary Administration |

## Security

- **No secrets, no backend, no tracking** in the demo — the smallest possible attack surface.
- **Nonce-based CSP** with `strict-dynamic`, plus HSTS, `X-Frame-Options: DENY`, `nosniff`, a locked-down Permissions-Policy and COOP.
- **Strict input schemas** (Zod `.strict()`) — unknown fields such as ID numbers are rejected, not stored.
- **Local data is validated on load** — tampered or outdated records in local storage are ignored.
- **File checks**: magic-byte type detection, 10 MB cap, rejection of PDFs with scripts, launch actions or embedded files, and EXIF/GPS stripping that is safe on large phone photos.
- **PDF text sanitising**: names with accents or emoji can't crash the letter generator.
- **Safety messaging on every plan**: never use the deceased's PIN; nobody genuine asks for a PIN or OTP.
- See [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) and [`docs/DPIA.md`](docs/DPIA.md).

## Run it (Windows PowerShell)

```
npm install
```
```
npm run dev
```
Then open http://localhost:3000.

## Test it

```
npm test
```
```
npm run test:coverage
```
```
npx playwright install chromium
```
```
npm run test:e2e
```

- 62 unit tests, **100% line and branch coverage** of the rules engine (every tier boundary, the 2-year clock including leap years, readiness, UFAA routing, privacy controls, PDF generation).
- 5 end-to-end journeys on desktop and an Android-sized phone, including a check that the security policy causes no console errors.

## Stack

Next.js 15 · React 19 · TypeScript (strict) · Tailwind CSS · Zod · pdf-lib · Vitest · Playwright. Phase 2: Supabase (Postgres, Auth, Storage, Edge Functions, Vault).

## Structure

```
app/                 pages: landing, wizard, plan, visit pack, scan checker, privacy
components/          deadline clock, readiness ring, glossary tooltip, header, footer
lib/rules/           engine.ts (pure), types, loader, explanations, demo families
lib/pdf/             in-browser draft letters
lib/security/        file validation + metadata stripping, reference envelope crypto
rules/               the versioned rules file
supabase/            Phase 2 schema and edge functions (not deployed)
tests/               unit, end-to-end, and RLS tests
docs/                sources, threat model, DPIA, demo script
```
