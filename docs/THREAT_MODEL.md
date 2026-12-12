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
