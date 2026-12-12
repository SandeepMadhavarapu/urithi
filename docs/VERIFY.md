# Urithi Verify: online small-balance claim (concept prototype)

**Status: concept prototype. Every external check is simulated. No real registry, ID, SIM or payment system is contacted, and no money moves.**

## The problem it targets

When a mobile-money customer dies, the family claims the balance in person at a shop with paperwork. For small balances, the trips often cost more than the money. Kenya's draft Unclaimed Financial Assets Policy (2026) calls for a simpler claims route for low-value claims. An operator can't simply put claims online, though: fraud, paying the wrong heir, and the lack of a live death-registry feed are the real blockers. Urithi Verify is designed around those three.

## The flow

| Step | What happens | Where in the code |
|---|---|---|
| 1. Relationship and balance band | Claimant picks how they are related and a rough band | `FamilyFlow.tsx` |
| 2. Death record | Entry number and the deceased's ID are checked against the death register | `simulated.ts › lookupDeathRecord`, `engine.ts › attachDeathRecord` |
| 3. Identity | Claimant's ID plus a live selfie. A face already used on another claim raises `FACE_REUSED` | `engine.ts › attachIdentity` |
| 4. SIM check | A SIM replaced in the last 7 days raises `SIM_SWAP_RECENT` | `engine.ts › checkSimSwap` |
| 5. Declaration | Claimant confirms entitlement; false claims are an offence | `engine.ts › submitClaim` |
| 6. Family notice | Every listed next of kin gets an SMS link and 7 days to object. One objection holds the claim | `engine.ts › recordKinResponse`, `closeNoticeWindow` |
| 7. Review | Two **different** staff must approve. Open risk flags block approval. A reused face can't be cleared online | `engine.ts › clearSignal`, `approve`, `routeInPerson` |
| 8. Payout | An **instruction** to the claimant's own registered number only, capped at KSh 30,000. "Paid" needs a provider result that matches the key, amount and number. Duplicates are ignored | `engine.ts › createPayoutInstruction`, `recordPayoutResult`, `retryPayout` |

Balances above KSh 30,000 are routed to a guided in-person visit.

## Safety properties (all unit-tested)

- The state machine is pure: each transition returns a new claim and never mutates its input. Anything not allowed throws `TransitionError` and changes nothing.
- Money is held in integer cents, with an explicit currency.
- Payout goes only to the claimant's registered number, never to a number typed into the app.
- A payout result must match the idempotency key, amount and recipient. Replaying the same receipt is a no-op, and a different receipt after settlement is rejected.
- The audit trail is hash-chained (SHA-256). Editing or deleting any past event breaks verification from that point on (`audit.ts`).
- There is one open claim per deceased person (`openClaimForDeceased`).

Run `npm test`: the verify engine and audit modules have 100% line, branch, function and statement coverage.

## What a real pilot would replace

| Simulated here | Real service |
|---|---|
| `lookupDeathRecord` | Civil Registration Services death register (API or batch feed) |
| `lookupCitizen` | National ID register (IPRS) |
| `lastSimChangeAt` | The operator's SIM-swap history |
| Demo selfies and hashes | A certified liveness and face-match service |
| `walletBalanceFor` | The wallet ledger (read-only) |
| "Simulate provider confirmation" | A real B2C disbursement with a verified callback, server-side only |
| Browser storage | A server database with row-level security and an append-only audit table (`supabase/migrations`) |

The pilot would also need a regulatory sandbox, a data-protection impact assessment, staff MFA, and a family-dispute process for objections.

## Running it

```
npm install
npm run dev
```

Then open http://localhost:3000/verify. To build a single offline HTML file of the prototype, run `npm run build:demo`. The output is `dist/urithi-verify-demo.html`.
