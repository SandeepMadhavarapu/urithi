# Research and design record

## Kenya

- [Safaricom M-PESA next-of-kin claim form](https://www.safaricom.co.ke/images/M-PESA_Next_of_Kin-Claim_Form.pdf). The existing claim process inspired the distinction between claimant and deceased. This is not a Safaricom service or a supported digital payment route.
- [Kenya Judiciary Form 37](https://judiciary.go.ke/download/form-37-consent-to-confirmation-of-grant-general-form/). A simulated click is not a prescribed form or confirmation of a grant.
- [Kenya Law, Kipchumba Msoy estate](https://new.kenyalaw.org/akn/ke/judgment/kehc/2025/18566), [Stephen Taraiya Kapande estate](https://new.kenyalaw.org/akn/ke/judgment/kehc/2025/12374), [Pina Khan Ruto estate](https://new.kenyalaw.org/akn/ke/judgment/kehc/2024/7199). These decisions informed explicit entitlement evidence, multi-household review and child safeguards. They are case-specific. The lab does not infer governing personal law, will validity, trust arrangements or shares. Consent alone cannot be treated as authority.
- [ODPC guidance on children's data](https://www.odpc.go.ke/wp-content/uploads/2025/11/ODPC-%E2%80%93-Guidance-Note-for-Processing-Childrens-Data.pdf). Avoid collecting children’s names, school, IDs, location or documents in this exercise.
- [KNBS and ICF, Kenya DHS 2022, Table 2.9](https://dhsprogram.com/pubs/pdf/FR380/FR380.pdf). The adjacent CSV records rounded national and residence aggregates. Household composition informed scenario design only. No personal microdata and no prevalence estimates for inheritance claims.
- [Urithi demo records](https://github.com/SandeepMadhavarapu/urithi/blob/main/lib/verify/simulated.ts). Grace, the three-day SIM signal, Josephat and the amount come from the fixture set. Their family connections, mandates and proposed amounts are illustrative.

## GitHub design references
- [OpenCRVS](https://github.com/opencrvs/opencrvs-core) • separate civil record evidence from family declarations.
- [Primero](https://github.com/primeroIMS/primero) and [OpenFn interoperability example](https://github.com/OpenFn/ping-primero) • human case ownership, minimum necessary handoff and child-sensitive workflows.
- [OpenFisca](https://github.com/openfisca/openfisca-core) • keep policy logic outside the interface. Do not invent a Kenyan statutory calculator.
- [Dinero.js](https://github.com/dinerojs/dinero.js) • exact minor units. This lab uses bounded integer cents and never assigns residual cents automatically.
- [Formance Ledger](https://github.com/formancehq/ledger) • separate ownership entries from payment routing. Full transactional accounting belongs downstream.

Original implementation with standard libraries. No third-party platform, government registry or payment provider is installed or contacted. No legal or independent security review.
