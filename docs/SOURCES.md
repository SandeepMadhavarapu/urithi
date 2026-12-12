# Sources

Every rule in `rules/ke-mpesa-succession.v1.json` points to one of these pages. Re-check them before each release and update `last_verified`.

| Rule ID | What it covers | Source | Last verified |
|---|---|---|---|
| `ke-safaricom-nok-deceased` | Documents always required; in-person submission; payout only to the beneficiary's registered M-PESA; account frozen once death is reported | https://www.safaricom.co.ke/personal/m-pesa/m-pesa-legal/m-pesa-next-of-kin-claim | 2026-12-10 |
| `ke-safaricom-nok-tier-le-30k` | KSh 1–30,000: affidavit + Chief's letter, or DCC/CC letter, or Public Trustee letter, or grant | same | 2026-12-10 |
| `ke-safaricom-nok-tier-30k-200k` | KSh 30,001–200,000: DCC/CC letter, Public Trustee letter, or grant | same | 2026-12-10 |
| `ke-safaricom-nok-tier-gt-200k` | Above KSh 200,000: Letters of Administration or Grant of Probate only | same | 2026-12-10 |
| `ke-dormancy-ufaa-2yr` | Funds dormant 2 years are remitted to UFAA; no deadline to claim from UFAA; ~90 days for beneficiary claims; `*361#` search | https://ufaa.go.ke/faqs/ | 2026-12-10 |
| `ke-ufaa-beneficiary-claim` | Form 4B (commissioned), Form 5, certified ID, KRA PIN, Confirmation of Grant or Summary Administration, payment details, name affidavit if needed | https://www.ufaa.go.ke/claiming-instructions/ | 2026-12-10 |

Context (not encoded as rules):

- Unclaimed M-PESA deposits of about KSh 3.2 billion at end-2024 — Money254, *What happens to a deceased person's M-PESA balance*.
- Using a deceased person's PIN to withdraw is treated as a crime — Safaricom, as reported by People Daily and Tech-ish.

"Bring as" hints (original vs photocopy) are Urithi's practical suggestions, not Safaricom wording.
