# Urithi | Family and enterprise demo

Synthetic cases only. Use Node 24.19. On Windows extract the entire ZIP and double-click START.cmd in its top folder. Keep the terminal open. TEST.cmd runs offline checks. No npm install is required for the ZIP.

From a source checkout install the repository dependencies with npm ci, then run these commands from the repository root.

    node labs/enterprise/build.cjs
    node labs/enterprise/server.mjs --open

## Walk through Acacia

Use the codes printed in the terminal. Sign out between roles and stay in the same institution. Each institution has one persistent case.

1. Member (Grace) chooses nomination or split and submits. Optional updates queue three simulated jobs.
2. Wanjiru and Daniel consent independently. To test a dispute, object before settlement. The supervisor must reopen and everyone must sign again.
3. Reviewer verifies the synthetic evidence and recommends.
4. Supervisor countersigns, then simulates payout.
5. Auditor exports the signed history. Run node audit.mjs followed by the path to your export from labs/enterprise. Embedded keys verify internal consistency only. Independently pin trusted keys for provenance.
6. Try the other plan with Cedar. For a new demo, stop the server and extract a fresh copy into a new folder. Restart rotates codes but retains cases.

Grace receives KSh 13,950 by nomination. The split routes KSh 4,500, 6,000 and 3,450 to adults. Peter's KSh 4,500 remains protected in either mode.

## Engineering scope

This separate localhost application uses labs/family/family.js and bundles the repository payout service with fake Daraja responses. It does not change the public Next.js app. SQLite stores signed case snapshots. The simulated provider and payout store run in memory. Racing requests can each simulate before one snapshot wins. Never substitute a live provider. The checks do not establish exactly-once external delivery or crash recovery of a live ledger.

Identity, eligibility, family completeness and notice checks use fixtures. Role signatures use lab-controlled keys. The optional passkey is a local demo. No legal designation, official document verification, bank connection, message delivery, independent certification or pilot is represented. Keep local/ and session codes private. Never enter real data.

## Reproduction

After building, from labs/enterprise run node tests.mjs and node delivery-test.mjs. With Chrome and repository Playwright installed, run node browser.cjs then node audit.mjs demo-export.json. Run node ../family/run.cjs in the source repository for the separate family regression suite. The ZIP includes the generated bundle and a sample browser export. The volume test alternates two fixture plans with distinct scopes. It does not represent 10,000 different families.
