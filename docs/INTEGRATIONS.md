# Integrations: payments, records and identity

Urithi talks to five outside systems. Each one sits behind an adapter with the same promise:
every answer says **where it came from**, **what it found**, and, when the source could not be
reached, that it was **unavailable**. Unavailable is never treated as a pass.

| Check | Code | Real owner of the data | Contract we follow | Demo mode |
|---|---|---|---|---|
| Payout and confirmation | `lib/integrations/daraja.ts`, `lib/payouts/` | Safaricom M-PESA | Daraja B2C v3, Transaction Status | Off unless configured |
| Death record | `lib/integrations/identity.ts` (`DeathRegister`) | Department of Civil Registration Services | Record-search pattern (OpenCRVS / DCI) | Simulated register |
| National ID | `IdRegistry` | IPRS, through a licensed KYC provider | Provider "enhanced KYC" lookup | Simulated register |
| SIM swap | `SimSwapCheck` | Mobile network operator | GSMA CAMARA SimSwap (`/check`, `/retrieve-date`) | Simulated history |
| Liveness and face match | `LivenessCheck` | Certified liveness provider | Session model (create, capture, fetch result 0-100) | Simulated |

Nothing here contacts a real system in the demo. Every live adapter is written to the published
contract and tested against recorded shapes; each needs an access agreement and credentials
before it can be switched on.

## 1. Payouts (Daraja B2C)

**Flow, in order**

1. **Prepare.** The approved instruction is written to the `payouts` table first (outbox). Its key
   becomes Daraja's `OriginatorConversationID`, the field Daraja uses to avoid double
   disbursement. Same key, different amount or number: refused.
2. **Send once.** A compare-and-set moves it from `prepared` to `sending`, then the request goes
   out. Amounts are whole shillings; an amount with cents is refused, never rounded.
   - Accepted: `submitted`.
   - Refused before queueing (4xx, bad credentials, non-zero ResponseCode): `refused`.
   - Timeout, network error, 5xx or an unreadable answer: `uncertain`. **Never resent.**
3. **Callback is a claim, not proof.** Daraja callbacks are unsigned JSON. The route checks a
   32+ character secret in the path (constant-time), an optional source-IP allowlist, a strict
   body schema, and that the key belongs to a payout we created. It then records
   `result_reported` and asks for a Transaction Status query.
4. **Status query is the proof.** Only a status result saying Completed, for the same amount (and
   the same receipt, when one was reported) moves the payout to `confirmed`, and writes exactly
   two opposing ledger entries.
5. **Anything contradictory goes to a person** (`review`): wrong amount, different receipt, a
   failure report that the status check contradicts, a late report against a confirmed payment,
   or a status check that cannot confirm an uncertain send. `failed` needs the report and the
   status check to agree, and a new payment then needs fresh approval.

A scheduled reconciler (`reconcile` in `lib/payouts/runtime.ts`) asks for status on every payout
still unknown, so a lost callback cannot leave money in limbo.

**Running it against the sandbox (your machine)**

```powershell
node scripts/daraja-security-credential.mjs path\to\SandboxCertificate.cer
node --env-file=.env.local scripts/daraja-sandbox-check.mjs
```

Set `DARAJA_INITIATOR_PASSWORD` before the first command; it prints the SecurityCredential to
store as `DARAJA_SECURITY_CREDENTIAL`. The second needs the variables listed at the top of
`scripts/daraja-sandbox-check.mjs`, a public HTTPS tunnel for callbacks, and refuses production.

**Sandbox run, 12 December 2026.** OAuth, the B2C request and the Transaction Status query were all
accepted by the Daraja sandbox, and both results were delivered to our callback paths from
196.201.214.200 (Safaricom Limited). Both carried ResultCode 8006, "The security credential is
locked": the sandbox's shared test initiator was locked, so no test payment completed. Urithi
handled it as designed: the failure report was not trusted alone, the status check agreed, and
the payout ended as failed with no ledger entry. The real payloads are kept as test fixtures in
`tests/integrations/recorded/`. Still to see: a successful result, to confirm the success
field names (`TransactionReceipt`, `TransactionAmount`, and the status check's `ReceiptNo`,
`Amount`, `TransactionStatus`).

**Still open before production:** a Safaricom shortcode and B2C go-live, confirming the Transaction
Status result field names against a real sandbox run (`readStatusResult`), the source IP ranges
(`DARAJA_CALLBACK_CIDRS`), staff authentication before any route can trigger a send, and the
durable store (`supabase/migrations/20261212000001_payouts.sql`) deployed with the service role.

## 2. Death record

Deaths are registered by the Department of Civil Registration Services, with online services
through eCitizen. There is no public lookup API, so access would be by agreement. The live
adapter follows the record-search pattern used by civil registration platforms such as OpenCRVS
(OAuth client credentials, then a search) and checks that the entry number and the deceased's ID
belong to the same record. The response mapping must be aligned with the registry's real schema.

## 3. National ID

Checks against IPRS are offered by licensed KYC providers (for example Smile ID, Trinsic, Didit,
MetaMap). Providers differ in field names, so the adapter takes the request and response mapping
as configuration. Keys stay on the server. A malformed ID is refused before any call.

## 4. SIM swap

The adapter speaks the GSMA CAMARA SimSwap API: `POST /check` with `phoneNumber` (E.164) and
`maxAge` in hours returns `swapped`; `POST /retrieve-date` returns `latestSimChange`, which may be
null. A swap inside the window is a risk signal for staff, not an automatic refusal. If the check
is unavailable, the signal stays open.

## 5. Liveness and face match

Session model, as in Amazon Rekognition Face Liveness: the server creates a session (idempotent on
the claim key), the person captures a short selfie, the server fetches a 0-100 confidence and
compares the face with the ID photo. Pass needs liveness 90+ and face match 85+. Failed sessions
are refused; expired or unfinished ones are unavailable. If the service is down, the family is
offered a Help Point visit.

## What happens when a source is down

| Source | Behaviour | Staff note |
|---|---|---|
| Death register | Hold, retry in 30 minutes | Nothing is assumed |
| ID registry | Hold, retry in 15 minutes | Nothing is assumed |
| SIM swap | Hold, retry in 15 minutes | Treated as an open risk signal |
| Liveness | Offer a Help Point visit | No remote pass without it |

## The labs

- `labs/security` (V3): signed evidence, one payment per estate, uncertain results never resent,
  signed decision receipts with a local witness, 15 checks including 10,000 concurrency histories.
- `labs/family` (V5): families with several heirs, a protected minor (Peter), consent, objections,
  split instructions, 8 checks.

Both run in CI on Node 24 and open in a browser at `/labs/family.html` and
`/labs/security-report.html`. They are research labs on synthetic data: no external review,
no real identities, no money.

## Sources

- Daraja B2C and Transaction Status (Safaricom developer portal mirror): https://glama.ai/mcp/servers/@JacksCodeVault/mpesa-daraja-mcp/blob/e875f3b350a0119c928c623c4e0cdd8999a5d329/daraja_docs_v3/docs/BusinessToCustomer.md
- Daraja callbacks are unsigned; verification approaches: https://daraja.hexdocs.pm/Daraja.Callback.Security.html
- SecurityCredential encryption (RSA PKCS#1): https://paybillke.com/guides/mpesa-b2c-integration-2026
- GSMA CAMARA SimSwap: https://github.com/camaraproject/SimSwap and https://developers.opengateway.telefonica.com/v1/docs/simswap
- OpenCRVS record search clients: https://documentation.opencrvs.org/v1.7/technology/interoperability/record-search-clients
- Civil registration in Kenya: https://data.unicef.org/crvs/kenya/
- IPRS checks through KYC providers: https://usesmileid.com/countries/kenya and https://docs.trinsic.id/docs/kenya-nid-lookup-3
- Amazon Rekognition Face Liveness: https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness-programming-api.html
