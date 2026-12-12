# Data Protection Impact Assessment (summary) — Kenya Data Protection Act, 2019

**Processing:** helping a bereaved family plan an M-PESA next-of-kin claim.
**Data subjects:** the claimant (a living family member) and, indirectly, the deceased.

## Data minimisation

| Kept | Never collected |
|---|---|
| Relationship, county, balance band, month of death, optional last-transaction date, will/grant yes-no, ticked documents, optional nickname | Names (letters only — not saved), ID numbers, KRA PINs, phone numbers, exact balances, PINs, OTPs, cause of death |

## Demo build

- Storage: the user's own browser only. No transfer to any server or third party, no cross-border transfer.
- Rights: export and erase buttons on the Privacy page; erase is immediate.
- Risk is low: Urithi holds no data centrally.

## Before any online launch (Phase 2)

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| Unauthorised access to a family's documents | Medium / High | TOTP MFA, RLS, private bucket, short-lived signed URLs |
| Breach of stored files | Low / High | Envelope encryption, per-file keys, 90-day retention with crypto-shredding |
| Health data in death certificates (sensitive data, s.44–46) | Medium / Medium | Advise covering cause of death; scan checker; encrypted storage |
| Tracking of vulnerable users | Low / Medium | No third-party analytics; k-anonymous aggregates only |

Required before launch: registration with the Office of the Data Protection Commissioner (odpc.go.ke), a full DPIA, a data protection policy, and native-speaker review of Kiswahili text.
