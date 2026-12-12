export interface GlossaryEntry {
  term: string;
  en: string;
  sw: string;
}

export const LEGAL_GLOSSARY: Record<string, GlossaryEntry> = {
  affidavit: {
    term: "Sworn Affidavit",
    en: "A written statement of facts that you sign in front of a Commissioner for Oaths (an advocate licensed to witness oaths) confirming your relationship to the account holder.",
    sw: "Hati ya kiapo unayotia saini mbele ya Kamishna wa Viapo (wakili aliyeidhinishwa) kuthibitisha uhusiano wako na mwenye akaunti.",
  },
  commissioner_for_oaths: {
    term: "Commissioner for Oaths",
    en: "An Advocate of the High Court of Kenya who is authorized to stamp and witness sworn affidavits and certify true copies of documents.",
    sw: "Wakili wa Mahakama Kuu ya Kenya aliyeidhinishwa kugonga muhuri na kushuhudia viapo na kuthibitisha nakala halisi za nyaraka.",
  },
  grant_of_probate: {
    term: "Grant of Probate",
    en: "A court document given when the deceased left a valid written will, authorizing the named executor to collect and distribute the estate.",
    sw: "Hati ya mahakama inayotolewa marehemu alipoacha wosia halali, ikimpa msimamizi mamlaka ya kukusanya na kugawa mali.",
  },
  letters_of_administration: {
    term: "Letters of Administration",
    en: "A court document given when the deceased did not leave a will, appointing a family member to manage and distribute the estate.",
    sw: "Hati ya mahakama inayotolewa marehemu alipokosa kuacha wosia, ikimteua mwanafamilia kusimamia na kugawa mali.",
  },
  public_trustee: {
    term: "Public Trustee",
    en: "A government office under the Attorney General that helps families administer smaller or uncontested estates at lower cost than hiring a private lawyer.",
    sw: "Ofisi ya serikali chini ya Mwanasheria Mkuu inayosaidia familia kusimamia mirathi midogo au isiyo na mzozo kwa gharama nafuu.",
  },
  dcc: {
    term: "Deputy County Commissioner (DCC)",
    en: "The senior national government administrator at the sub-county level who can issue official estate confirmation letters for qualifying M-PESA tiers.",
    sw: "Afisa mkuu wa utawala wa serikali ya kitaifa katika ngazi ya kaunti ndogo anayeweza kutoa barua rasmi ya uthibitisho wa mirathi.",
  },
  ufaa: {
    term: "UFAA (Unclaimed Financial Assets Authority)",
    en: "The Kenyan government agency that safeguards money left dormant for 2+ years. Once Safaricom remits funds to UFAA, you claim from UFAA instead — and there is no deadline.",
    sw: "Mamlaka ya Mali za Kifedha Zisizodaiwa (UFAA) inayotunza pesa zilizokaa bila kutumika kwa miaka 2+. Pesa zikihamishiwa UFAA, unadai kutoka kwao — bila ukomo wa muda.",
  },
  indemnity_agreement: {
    term: "Indemnity Agreement (UFAA Form 5)",
    en: "A form where you promise that your claim is truthful and that you will take legal responsibility if another rightful claimant later appears.",
    sw: "Fomu ambapo unaahidi kuwa dai lako ni la kweli na utawajibika kisheria iwapo mrithi mwingine halali atajitokeza baadaye.",
  },
};
