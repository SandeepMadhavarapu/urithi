# Data Protection Impact Assessment — Kenya Data Protection Act, 2019

**Processing:** helping a bereaved family claim a deceased relative's M-PESA balance: planning the claim,
checking identity, and (in the designed backend) paying the family.
**Data subjects:** the claimant, other family members and beneficiaries (sometimes children), and,
indirectly, the deceased.
**Status:** concept prototype. The public demo stores nothing on a server. The identity and payout backend
is built and tested against synthetic data and the Daraja sandbox, and is **not deployed**.

This is an engineering assessment, not legal advice. A full DPIA in the ODPC's template and counsel's review
are launch requirements (see the end).

## Why a DPIA is required

Section 31 of the Act requires a DPIA when processing is likely to put data subjects' rights at high risk,
and regulation 49 of the Data Protection (General) Regulations, 2021 lists the triggers. Urithi meets several:

| Reg. 49 trigger | How Urithi meets it |
|---|---|
| (c) biometric data | Liveness and face match on the claimant's selfie |
| (e) sensitive data, or data about children or vulnerable groups | Family details, property (the balance), death records; minor beneficiaries; grieving families |
| (a) decisions with significant effects | Checks decide whether a claim can proceed to payment (always with staff sign-off, never automatic) |
| (f) combining datasets from different sources | Death register, ID register, SIM-swap check and liveness are combined into one decision |

Under section 2 of the Act, "sensitive personal data" includes biometric data, property details and family
details. Most of what a claim contains is in that category.

## Data inventory

| Data | Where | Why | Kept for |
|---|---|---|---|
| Relationship, county, balance band, month of death, document checklist | Demo: the user's browser only | Build the family's plan | Until the user erases it |
| Claimant phone number (MSISDN) | Payout record only (never the ledger) | Where the money goes | 7 years, then redacted from the payout record (see Retention) |
| Payout amount, state history, provider receipt | `payouts`, `payout_postings` | Prove what was paid, to whom, when | 7 years |
| Death-record match (entry number, date) | Claim record (designed) | Confirm the death | Life of the claim, then 90 days |
| ID-register match result | Claim record (designed) | Confirm the claimant | Life of the claim, then 90 days |
| SIM-swap result (yes/no, date) | Claim record (designed) | Fraud signal | Life of the claim, then 90 days |
| Liveness confidence, face-match score, **hash** of the face template | Claim record (designed) | Prove a live person matched the ID photo | Scores: life of the claim. No image is kept. |

Never collected: M-PESA PINs, OTPs, cause of death, national ID numbers in plain text in logs, selfie images.

## Lawful basis (section 30) and sensitive data (sections 44–46)

- **Claimant and family:** consent, given specifically for the claim and withdrawable (section 32; reg. 4).
  Withdrawal stops the claim but cannot unmake a payment that already happened.
- **Payment records:** a legal obligation. Anti-money-laundering law (POCAMLA, s.46) is commonly reported
  to require transaction records to be kept for at least seven years. This must be confirmed by counsel
  for Urithi's actual role (operator, or processor for Safaricom).
- **Biometric data:** explicit consent at capture, with an alternative for anyone who declines or whose
  check fails: a Help Point visit (the `liveness` outage policy routes to one).
- **Children (section 33):** a minor beneficiary's share is held for them and recorded under the claim,
  never paid to the child. Parent or guardian consent is required for any processing of the child's data,
  and it must serve the child's best interests (in the film: Peter's KSh 4,500 is held for him).

## Data minimisation (reg. 33) as built

- The face check keeps a hash and two scores, never the image.
- A SIM-swap check returns yes/no and a date, not the subscriber's history.
- Money is integer cents with no free-text personal fields in the ledger.
- Payout remarks are capped at 100 characters and use fixed wording.
- Synthetic data only in every test, lab and recording.

**Fixed (13 Dec 2026): phone numbers in the ledger.** Ledger account names used to embed the phone number
(`beneficiary:2547…`), and because the ledger is append-only, that number could never be erased. Beneficiary
accounts are now named by the payout key (`beneficiary:payout-UR-8419-a`), so the ledger holds nothing that
identifies a person directly, and the number lives only in the payout record, which can be redacted (reg. 33(d)).
The database refuses any new ledger account name containing a Kenyan mobile number
(`payout_postings_no_phone_numbers`, migration `20261213000002`), and the property tests check every ledger row
across 10,000 random histories.

## Retention (reg. 19)

| Record | Period | Then |
|---|---|---|
| Plan data in the demo | User-controlled | Erase button, immediate |
| Claim working data (checks, documents) | Claim closed + 90 days | Crypto-shred the file keys, delete the rows |
| Payment records (payouts, ledger) | 7 years, subject to counsel | Redact the number from the payout record; the ledger is already pseudonymous |
| Audit events | Same as the record they describe | Same |

A scheduled audit reviews the schedule each quarter: delete what has expired, check accuracy, and confirm
the security controls (reg. 19(3)–(4)).

## Breach response (section 43; reg. 37)

- A processor tells the controller within **48 hours** of becoming aware.
- The controller tells the Data Commissioner within **72 hours** if there is a real risk of harm, giving
  reasons for any delay, and tells affected people in writing without undue delay.
- Notifiable categories (Second Schedule of the General Regulations) include deposits and transfers, account
  numbers, and a username or account name together with its password or biometric data. A payout-database
  breach would almost certainly be notifiable.
- Runbook: contain (rotate the Daraja credential and callback secret, revoke the DB role) → assess
  (which rows, which people) → notify (ODPC portal, then families by SMS from a known sender, with no links)
  → review.

## Data location (reg. 26) and transfers (sections 48–50)

Reg. 26 requires a Kenyan server, or a serving copy in Kenya, for listed public purposes (civil
registration, elections, public finance, protected computer systems, basic education, primary health).
Urithi is a private payout service and is not on that list. If it becomes a "protected computer system",
or Safaricom's own policy requires it, host in Kenya. Until then, any cross-border hosting needs section 48
safeguards documented. The prototype's Vercel and GitHub hosting carry synthetic data only.

## Risks and controls

| Risk | Likelihood / impact | Control (built ✔ / designed ○) |
|---|---|---|
| Fraudster claims a stranger's balance | Medium / High | ✔ Death register + ID match + SIM-swap + liveness; 7-day objection window; staff sign-off |
| Payout sent twice or to the wrong number | Low / High | ✔ One send per key, confirm only on a matching status check, crash, race and property tests; see LOAD-TEST.md |
| Forged payment callback | Medium / High | ✔ Secret path, IP allowlist, strict parsing, status check before confirming; 5,000 forged requests refused in the load test |
| Breach of claim documents | Low / High | ○ Envelope encryption, per-file keys, 90-day crypto-shredding |
| Biometric template misuse | Low / High | ✔ Only a hash and scores are stored; ○ provider contract forbids reuse or training |
| Child's data or money mishandled | Low / High | ✔ Minor's share held, not paid out; ○ guardian consent flow |
| Phone number left in an append-only ledger | Was certain / Medium | ✔ Fixed: accounts named by payout key; DB constraint refuses phone numbers |
| Tracking vulnerable users | Low / Medium | ✔ No third-party analytics in the app |

## Before any launch

1. Register with the ODPC. Financial services must register whatever their turnover or headcount
   (Registration Regulations, 2021).
2. A full DPIA in the ODPC's Third Schedule template, with prior consultation if residual risk stays high (reg. 51).
3. Counsel's view on Urithi's role (controller or processor) and on the seven-year retention.
4. Build the redaction job that clears the phone number from payout records when retention ends (the ledger needs no change).
5. Biometric vendor contract: deletion, no training on customer data, and data location.
6. A data protection policy and native-speaker review of the Kiswahili consent text.

## Sources

- Data Protection Act, 2019 (Cap. 411C): ss. 2, 30–33, 43–46, 48–50 — kenyalaw.org; odpc.go.ke
- Data Protection (General) Regulations, 2021 (LN 263): regs. 4, 19, 26, 33, 37, 49–51 — odpc.go.ke
- Data Protection (Registration…) Regulations, 2021 (LN 265) and ODPC FAQ on mandatory registration — odpc.go.ke
- ODPC Guidance Notes on Biometric Data (2025) and on Processing Children's Data (2025) — odpc.go.ke
- Seven-year record keeping under POCAMLA s.46: secondary sources only (to be confirmed by counsel)
