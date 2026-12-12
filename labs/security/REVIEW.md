# Independent review brief

Record reviewer, build digest, platform, scope, date, reproduction results, discrepancies and remaining concerns. No external review has occurred.

| Topic | Local implementation | Still required before a pilot |
|---|---|---|
| Workflow safety | Finite JS state graph | Operator-approved specification and implementation correspondence |
| Concurrency | SQLite single-key histories | Multi-host database transactions and provider reconciliation agreement |
| Identity | Custom synthetic issuer attestations | Authorized sources, privacy assessment, actual claimant and entitlement validation |
| Key management | Ephemeral test keys and separate witness process | Independent administrative control, recovery, rotation and protected storage |
| Audit | Decision chains and signed Merkle checkpoints | Durable external anchors, privacy review, atomic journal evidence and retention |
| Assurance | Local tests, mutations and unsigned inventory | Independent review, build provenance and incident handling |

## Upstream ideas and deferred tooling

These are design references, not installed dependencies. There is no claim of API compatibility or equivalent coverage.

- [StrykerJS](https://github.com/stryker-mutator/stryker-js) inspired the fixed mutation exercise. Full mutation generation deferred.
- [Porcupine](https://github.com/anishathalye/porcupine) inspired the real-time ordering check. No Go checker was run.
- [Quint](https://github.com/quint-co/quint) motivated the finite graph. No Quint or TLC tooling ran.
- [Tessera](https://github.com/transparency-dev/tessera) and [Witness](https://github.com/transparency-dev/witness) motivated a local prefix witness. The custom tree and receipt formats are private lab formats.
- [OpenBao](https://github.com/openbao/openbao), [SPIRE](https://github.com/spiffe/spire) and [DBOS](https://github.com/dbos-inc/dbos-transact-ts) are deferred infrastructure choices. Do not assume a local subprocess provides their guarantees.
- [TigerBeetle](https://github.com/tigerbeetle/tigerbeetle) informed the stable transaction identity concept. SQLite here is not a banking ledger.
- [Inji Verify](https://github.com/inji/inji-verify) motivated issuer separation. No official IDs, liveness, real telecom access or biometric processing.
- SOURCES.md retains earlier design references. No upstream runtime code was vendored.
