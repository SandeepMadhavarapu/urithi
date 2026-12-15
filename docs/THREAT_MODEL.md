# Threat model (STRIDE)

## Demo build (deployed)

The demo has no backend, no API routes, no accounts and no secrets. All data stays in the user's browser.

| Threat | Example | Control | Evidence |
|---|---|---|---|
| **Spoofing** | A scammer poses as Urithi or Safaricom and asks for a PIN | Every page states Urithi never asks for a PIN/OTP or sends SMS links; every plan repeats it | `messages/en.json`, `rules/…json` safety rules |
| **Tampering** | Edited local-storage records, or malicious files | Records re-validated with strict schemas on load; magic-byte checks, 10 MB cap, active-PDF rejection | `lib/demo-store.ts`, `tests/security/security.test.ts` |
| **Repudiation** | — | Not applicable without a server (see Phase 2) | |
| **Information disclosure** | GPS location inside a photo of a death certificate; XSS exfiltrating data | In-browser EXIF/GPS detection and stripping; nonce CSP with `strict-dynamic` and `connect-src 'self'` | `lib/security/validation.ts`, `middleware.ts`, e2e CSP test |
| **Denial of service** | Huge phone photos crashing the tab | Stripper uses buffer slices (tested on 9 MB); 10 MB cap | `tests/security/security.test.ts` |
| **Elevation of privilege** | Smuggling extra fields (ID numbers) into plans or PDFs | Zod `.strict()` schemas reject unknown fields | `tests/rules/engine.test.ts`, `tests/security/security.test.ts` |

## Abuse cases

1. **A fraudster uses Urithi to learn how to claim someone else's money.** Urithi only repeats public process information, holds no money or account access, and every plan warns that impersonating a claimant is perjury. Safaricom still verifies original documents in person.
2. **Family member tempted to use the deceased's PIN.** Shown as a red warning on every plan and on the visit pack.
3. **Phishing.** Header banner on every page.
4. **Photo leaks home location.** Scan checker strips GPS before the family shares a photo.

## Phase 2 (designed, not deployed)

| Threat | Control |
|---|---|
| Stranger reads another family's case | RLS `owner_id = auth.uid()` on every table; UUID keys; 404 on miss |
| Stolen password | TOTP MFA (AAL2) enforced in RLS and in the upload function |
| Storage breach | AES-256-GCM envelope encryption, per-file keys wrapped by a Vault master key |
| Audit tampering | Hash-chained, append-only `case_events` (UPDATE and DELETE blocked); survives case deletion |
| Re-identification from statistics | Aggregates suppress groups under 5 and are not readable by users |
| Upload to someone else's case | Ownership checked before any storage write |

## Payout engine and identity checks (built and tested, not deployed)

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

### Residual risks

- Daraja callbacks are unsigned by Safaricom. The path secret and IP allowlist reduce the risk but don't
  remove it, which is why callbacks never confirm money on their own.
- Phone numbers are kept out of the ledger (accounts named by payout key, enforced by a constraint); the
  number in the payout record still needs a redaction job at the end of retention (see `DPIA.md`).
- The live identity adapters are shaped like the real contracts (CAMARA SimSwap, KYC providers, session
  liveness) but have only run against simulated sources.
- A full sandbox payout has run end to end (15 Dec 2026, receipt ULF030GX4F, confirmed by status query;
  see `SANDBOX-RUN.md`). Production M-PESA access has not been requested or granted.
