/**
 * Plain-language summaries of each rule, in English and Kiswahili.
 * Static and verified against the rules file — no AI, no network call.
 * Kiswahili is machine-drafted and marked for human review.
 */
export const PLAIN_LANGUAGE: Record<string, { en: string; sw: string }> = {
  "ke-safaricom-nok-tier-le-30k": {
    en: "For balances up to KSh 30,000, you do not need to go to court. Bring the filled Safaricom form, original death certificate, your original ID, and any ONE supporting option — most families use a sworn affidavit plus a letter from their local Chief or Assistant Chief.",
    sw: "Kwa salio hadi KSh 30,000, huhitaji kwenda mahakamani. Leta fomu ya Safaricom iliyojazwa, cheti halisi cha kifo, kitambulisho chako halisi, na chaguo MOJA la ziada — familia nyingi hutumia hati ya kiapo na barua ya Chifu.",
  },
  "ke-safaricom-nok-tier-30k-200k": {
    en: "For balances between KSh 30,001 and KSh 200,000, a Chief's letter alone is not enough. Along with the death certificate, your ID, and the Safaricom form, you need a letter from the Deputy County Commissioner, County Commissioner, or Public Trustee — or a court grant.",
    sw: "Kwa salio kati ya KSh 30,001 na KSh 200,000, barua ya Chifu haitoshi. Pamoja na cheti cha kifo, kitambulisho chako, na fomu ya Safaricom, unahitaji barua ya Naibu Kamishna wa Kaunti (DCC), Kamishna wa Kaunti, au Mdhamini wa Umma — au hati ya mahakama.",
  },
  "ke-safaricom-nok-tier-gt-200k": {
    en: "For balances above KSh 200,000 (or when the balance is unknown), Safaricom accepts only a court-issued Grant of Probate (if there is a will) or Letters of Administration (if there is no will). Administrative letters from a Chief or DCC are not accepted in this tier.",
    sw: "Kwa salio zaidi ya KSh 200,000 (au salio lisilojulikana), Safaricom inakubali tu hati ya mahakama (Grant of Probate au Letters of Administration). Barua za Chifu au DCC hazikubaliwi katika kiwango hiki.",
  },
  "ke-ufaa-beneficiary-claim": {
    en: "Because 2 years of dormancy have passed, Safaricom may already have sent the money to UFAA. Dial *361# or search 'Find & Claim' on ufaa.go.ke first. There is no deadline to claim from UFAA, and complete beneficiary claims (Form 4B, Form 5, KRA PIN, bank details, Safaricom's letter confirming the money went to UFAA, and a grant or summary certificate) take about 90 days.",
    sw: "Kwa sababu miaka 2 ya kutotumika imepita, Safaricom huenda imeshatuma pesa kwa UFAA. Piga *361# au tafuta kwenye ufaa.go.ke kwanza. Hakuna ukomo wa muda kudai kutoka UFAA, na madai kamili huchukua takriban siku 90.",
  },
};
