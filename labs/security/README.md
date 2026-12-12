# Urithi Security V3 | local research kit

Open REPORT.html for the recorded test run. For a repeatable demonstration, open PowerShell inside this folder and use Node 24.19 or later. No packages, cloud account, real users or external data are needed.

```powershell
node verify.mjs
node demo.mjs
node run.mjs
```

The first command checks the unsigned inventory. Compare the ZIP digest with the digest delivered separately for archive identification. The second command demonstrates a late confirmation. The third runs seven programs, including local workers and a subprocess. Overlap counts depend on scheduling. RESULTS.txt and REPORT.html are the original run, not live status. Use a fresh extraction for verification because extra files count as changes. To export fresh traces to a new file outside the package, run node with the full path of histories.mjs and --export from a separate empty directory. The export contains three arrays indexed by estate with monotonic microsecond timestamps. No network or payments.

## Start with the integration surface

- index.mjs exposes a synthetic server-side API. demo.mjs is the smallest working caller. fixtures.mjs is test-only. Never load the fixture signer or its fixed clock in an application. Keep the family guide separate.
- Inputs are bounded, plain, strictly typed synthetic records. Accept no untrusted JS objects or browser-provided authority. The host must validate input size, duplicate JSON keys, authoritative identity, evidence sources, clock and reviewer assignments before calling this library. IDs are opaque 32-character lowercase hex strings, money is integer cents and times are UTC milliseconds.
- Map an approved obligation to one stable estate ID, independent of case and revision. The demo permits only one payment per estate. Splits and multiple legitimate entitlements require a different operator-defined model. Use a NEW database for V3. No migration from V2. Policy version and signatures changed.
- Each fictional issuer signs statement(claim,role,e). The trusted registry supplies pinned Ed25519 public keys, revocation freshness and an actual Set of revoked serials. Reviewers sign signingBytes(claim, reviewer, at, evidenceHash(evidence)). Refreshing evidence requires new signatures. Only evaluate(bundle,trust,now) checks both signatures and evidence. Internal gate and decide functions are partial checks. No official credential standard or government service is implemented.
- Open a single trusted SQLite ledger using openLedger(file, trust, clock). reserve(load) and dispatch(token,load) receive a synchronous trusted snapshot supplier. The local dispute latch object(estate) shares the writer lock. It is irreversible in this lab. Do not expose these calls directly as routes. External claim and registry changes are not covered by this lock. For integration, load all authoritative facts, disputes and revisions within the same serializable application transaction and use a durable outbox.
- A simulated instruction leaves UNCERTAIN committed before returning. Never auto-resend. reconcile checks the provider signature over resultBytes(result), operation token, snapshot, outcome and reference. Failure or reference collision moves to REVIEW. Late objections or contradictory confirmations require human attention. A confirmed settlement writes two opposing entries. No payment API, actual account balance checks or multi-host guarantee.
- issue signs minimal decision receipts separately from the SQLite journal. The witness recomputes the chain and accepts only longer extensions. Verify a proof with included and a pinned public key plus expected log ID. Protect the latest trusted anchor externally to establish freshness. The separate local witness is ephemeral and controlled by the same user. It is not an independent institution or managed keystore. Database rows are plaintext. No real customer data.

## Evidence and limitations

1. test.mjs uses 1,024 Boolean masks x 20 amounts x 10 notice ages x 6 freshness values. Counts are pre-review grid points, not unique customer journeys. The 54 rejection checks exercise the inner policy. Eligibility is not payment approval.
2. integration.mjs exercises eight SQLite connections, repeated signed results, distinct issuer roles, late disputes and a zero-sum journal. The 10,000 repeats are identical sequential confirmations.
3. histories.mjs uses the same reserveRow primitive with short synthetic keys and three worker connections in WAL NORMAL mode. Each of 10,000 histories has three operations, two matching and one competing. The checker tries legal sequential orders respecting completed-before-started operations. Some histories are entirely sequential. This is a single-key reservation property only. No cross-account or multi-host proof.
4. model.mjs enumerates a hand-written finite graph with two reviewers, one obligation, one unit and irreversible disputes. Twelve assertions per transition cover conservation, uniqueness, eligibility, escalation and monotonicity. It is separate from the implementation and makes no liveness claim.
5. mutation.mjs alters disposable module copies and checks a fixed 25-scenario oracle. The 15 selected mutations are not a project-wide mutation score.
6. advanced.mjs checks a 33-leaf tree, a signed divergent branch, disputes and deliberate child process exit during and after a transaction. This does not simulate device power failure. custody.mjs demonstrates witness signing in a second local process with a public key pinned for that session.
7. REVIEW.md lists remaining independent work. No external assessment, production safety or Safaricom approval is claimed.
