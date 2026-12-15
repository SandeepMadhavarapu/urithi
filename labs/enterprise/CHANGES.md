# Urithi desk review · 15 December 2026

1. Readability. Reformatted the JS sources and family reducer. permissions.mjs lists operations and actions. server.mjs binds identity to the session. desk.mjs separates case transitions, signature verification and settlement. Longest handwritten JS line including the reducer is 106 characters in tests.mjs.
2. Encoding. Replaced the broken footer in index.html, fixed UI separators and set UTF-8 MIME types in server.mjs. tests.mjs checks all served text with fatal decoding. Request bodies now decode across chunk boundaries.
3. Notifications. Removed the unrelated banking adapter and its mock as requested. providers.mjs restricts dispatch to 127.0.0.1 and refuses redirects. delivery-test.mjs keeps HMAC, wrong-key, cancellation and retry checks.
4. Design. desk.css, index.html, ui.js and browser.cjs use local Geist and Newsreader italic with license files. Four role screenshots and one settlement view are included. Contrast against night / ink is 16.74 / 15.14 for ivory, 7.45 / 6.74 for sand and 6.78 / 6.13 for brass. All exceed 4.5 to 1 for normal text.
5. Correctness. The previous desk simulated before acquiring the writer lock. desk.mjs now serializes local writers and acquires BEGIN IMMEDIATE before validation and engine calls. Only a supervisor replaying the authorizing version receives the committed ledger. core.mjs derives keys from institution, case, plan revision and recipient, replacing positional identifiers. audit.mjs verifies routes, keys, accounts, receipts and pairs. The old race assertion expected one rejected request. Its replacement asserts one signed settlement, actual send counts and identical successful responses. A separate test interrupts the journal insert and retries after reopening.
6. Build. build.cjs generated bank.cjs at c6adbb4d369312ff3080c48da716691b48f01046 with existing project dependencies. Atomic settlement already existed at the local parent. The pinned engine adds pseudonymous accounts. No upstream snapshot is required. SHA256SUMS covers all other archive files.

## Acceptance · Windows, Node 24.19.0

```text
node tests.mjs
PASS | 25 concurrent requests, two connections, identical results, 3 sends, 3 pairs, 0 for Peter
PASS | no phone numbers in ledger accounts
PASS | journal interruption, rollback, reopen, 25 identical HTTP responses, one nominated leg
PASS | UTF-8 headers and served text
PASS | document integrity, scope, expiry, vault, role enforcement, replay, consent reset
PASS | queue cancellation, competing writers, restart, audit, tenant separation, origin, CSRF, logout
PASS | 10,000 synthetic family simulations, 20,000 payout instructions, duplicate sends and repeated status checks
node delivery-test.mjs
PASS | three loopback channels, retry deduplication, cancelled jobs, wrong key
node browser.cjs
PASS Chrome with virtual authenticator, full journey, 4 widths, export, tenant switching
node audit.mjs demo-export.json
PASS signed events: 9 embedded keys only
```

Text scans for the removed service name and broken encoding markers returned no matches. Exclude opaque binary data from text searches. See README.md for trust, simulation and recovery limits.
