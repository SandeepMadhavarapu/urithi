# Urithi · Family review

This is an offline rehearsal with one fictional case per institution. Use a fresh folder for the demo. Never enter personal information or copy old keys, codes or databases into it.

## Run

On Windows, extract the ZIP and open START.cmd. Keep the terminal open. Use Node 24.19.0. The application and TEST.cmd need no package installation. For a repository checkout, copy the labs directory into the root at c6adbb4. The included labs/family/family.js is the reformatted reducer. Review any local edits before replacing it.

Choose Acacia and switch accounts between steps. Codes renew on restart. Data and optional passkey registrations persist in labs/enterprise/local. Use Cedar for a second case.

1. Member chooses a route for the adults and submits the plan. Allow updates to see message previews later.
2. Wanjiru and Daniel each review and consent. Either can object. A supervisor must reopen a held plan for fresh consent.
3. Reviewer verifies the lab evidence and recommends payout.
4. Supervisor countersigns and simulates payout. Grace receives KSh 13,950 by nomination. The split routes KSh 4,500 to Grace, KSh 6,000 to Wanjiru and KSh 3,450 to Daniel. Peter’s protected KSh 4,500 never enters a payment instruction.
5. Auditor exports the signed record.

## Reproduce

Run from labs/enterprise in a fresh copy. Browser testing requires installed Chrome and Playwright from the checkout. It replaces the example export and screenshots. Check SHA256SUMS before rerunning. Rebuild only in the pinned checkout with its existing esbuild and project dependencies.

    node build.cjs
    node tests.mjs
    node delivery-test.mjs
    node browser.cjs
    node audit.mjs demo-export.json

Supply an independently trusted SHA-256 digest of the serialized public key map as the second audit argument to check the key set. The example uses embedded keys. Pinning keys alone cannot establish freshness.

## Honest limits

The app checks lab signatures and assumes the external identity, family, evidence, notice and eligibility checks in the fixture. It establishes no legal entitlement. Role codes are bearer credentials. Keys and SQLite files live on the same machine. Local passkeys support a limited ES256 format. Separate institution databases are a demo boundary, with no protection against a machine administrator.

The pinned engine settles a receipt and balanced entries in memory. The desk commits the resulting case and signed journal together in SQLite. A failure before commit can repeat the in-memory simulation on retry. No external provider, delivery, bank, SMS service or physical dispatch participates. Do not swap a live sender into this transaction. Real transfers need durable instructions, provider idempotency, independent reconciliation and operational review.

The volume run alternates two fictional plans. The rollback test interrupts a SQL statement, without simulating a power loss. The export verifier expects the new account and key fields. Older exports require their original verifier. No independent security or accessibility assessment was performed.
