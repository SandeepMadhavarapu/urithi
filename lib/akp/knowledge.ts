/**
 * AKP's knowledge. Every answer comes from Urithi's verified rules file or from this list.
 * AKP never calls an AI model or a server: a family's question never leaves their phone,
 * and AKP cannot invent a rule. If nothing matches, she says so and offers to pass the
 * question on (the family decides whether to send it).
 *
 * To teach AKP something new: add an entry to KNOWLEDGE with the words families use
 * (English and Kiswahili) and a short answer, then add a test question in
 * tests/akp/brain.test.ts. Only add facts you have checked against Safaricom's or UFAA's own pages.
 */
import { classifyBalanceBand } from "@/lib/rules/engine";
import { PLAIN_LANGUAGE } from "@/lib/rules/explanations";
import rules from "@/rules/ke-mpesa-succession.v1.json";

export type Lang = "en" | "sw";

export interface KnowledgeEntry {
  id: string;
  /** Words or short phrases that point to this answer, lower case, both languages. */
  keywords: string[];
  answer: Record<Lang, string>;
  link?: { href: string; label: Record<Lang, string> };
  source?: string;
}

const SAFARICOM = rules.deceased_safaricom.source_url;
const UFAA = rules.dormancy.source_url;
const START = { href: "/start", label: { en: "Start my family's plan", sw: "Anza mpango wa familia" } };

export const KNOWLEDGE: KnowledgeEntry[] = [
  {
    id: "where-start",
    keywords: ["start", "begin", "first", "where do i", "what do i do", "how does", "how do i use", "anza", "nianze", "wapi", "nifanye nini", "jinsi"],
    answer: {
      en: "Start with 'Start a claim'. I'll ask four quick things: who passed away, how you're related, roughly how much was in their M-PESA, and when it was last used. Then you get a plan with every document, where to get it, and how long you have.",
      sw: "Anza na 'Anza dai'. Nitauliza mambo manne: nani amefariki, uhusiano wenu, kiasi cha takriban kwenye M-PESA yake, na lini ilitumika mara ya mwisho. Kisha utapata mpango wenye kila hati, mahali pa kuipata, na muda ulio nao.",
    },
    link: START,
  },
  {
    id: "pin",
    keywords: ["pin", "otp", "password", "nenosiri", "sim", "withdraw", "toa pesa", "kutoa", "his phone", "her phone", "simu yake", "use the phone"],
    answer: {
      en: "Please don't use your loved one's PIN or SIM to withdraw, even with good intentions. Safaricom treats it as unauthorised access, and it is a crime. And never share your own PIN or OTP with anyone. Urithi and I will never ask for them.",
      sw: "Tafadhali usitumie PIN au SIM ya mpendwa wako kutoa pesa, hata kwa nia nzuri. Safaricom inaichukulia kama matumizi yasiyoruhusiwa, na ni kosa la jinai. Kamwe usimpe mtu PIN au OTP yako. Urithi na mimi hatutawahi kuziomba.",
    },
    source: SAFARICOM,
  },
  {
    id: "loans",
    keywords: ["fuliza", "m-shwari", "mshwari", "loan", "debt", "deni", "mkopo", "owe"],
    answer: {
      en: "Loans like Fuliza or M-Shwari are not passed on to family members. You are not expected to repay them.",
      sw: "Mikopo kama Fuliza au M-Shwari hairithiwi na wanafamilia. Hutarajiwi kuilipa.",
    },
    source: SAFARICOM,
  },
  {
    id: "deadline",
    keywords: ["deadline", "how long", "time", "late", "too late", "expire", "years", "muda", "lini", "kuchelewa", "nimechelewa", "imechelewa", "miaka", "ukomo"],
    answer: {
      en: `If the M-PESA account has not been used for ${rules.dormancy.years_until_remittance} years, Safaricom sends the money to UFAA (once a year, by 1 November). It is not lost: you can still claim it from UFAA, and UFAA has no deadline. Before that, you claim directly from Safaricom.`,
      sw: `Akaunti ya M-PESA isipotumika kwa miaka ${rules.dormancy.years_until_remittance}, Safaricom hutuma pesa kwa UFAA (mara moja kwa mwaka, kufikia 1 Novemba). Hazipotei: bado unaweza kuzidai kutoka UFAA, na UFAA haina ukomo wa muda. Kabla ya hapo, unadai moja kwa moja kutoka Safaricom.`,
    },
    source: UFAA,
  },
  {
    id: "ufaa",
    keywords: ["ufaa", "unclaimed", "361", "find & claim", "find and claim", "form 4b", "4b", "form 5", "zilizosahaulika"],
    answer: {
      en: `To check if the money is already with UFAA, dial ${rules.dormancy.ufaa_ussd} or use 'Find & Claim' on ufaa.go.ke. ${PLAIN_LANGUAGE["ke-ufaa-beneficiary-claim"]!.en}`,
      sw: `Kuangalia kama pesa ziko UFAA, piga ${rules.dormancy.ufaa_ussd} au tumia 'Find & Claim' kwenye ufaa.go.ke. ${PLAIN_LANGUAGE["ke-ufaa-beneficiary-claim"]!.sw}`,
    },
    source: UFAA,
  },
  {
    id: "where-go",
    keywords: ["where", "office", "shop", "retail", "centre", "center", "branch", "go to", "ofisi", "duka", "kituo", "niende"],
    answer: {
      en: "For a Safaricom claim, take your original documents and the filled next-of-kin form in person to any Safaricom retail centre. If the money has already gone to UFAA, the claim goes to UFAA instead. Your plan tells you which one applies.",
      sw: "Kwa dai la Safaricom, peleka hati zako halisi na fomu ya ndugu wa karibu iliyojazwa kwa mtu mwenyewe katika kituo chochote cha Safaricom. Kama pesa zimeshaenda UFAA, dai linapelekwa UFAA. Mpango wako utakuonyesha lipi.",
    },
    link: START,
    source: SAFARICOM,
  },
  {
    id: "documents",
    keywords: ["document", "documents", "papers", "what do i bring", "what to bring", "hati", "nyaraka", "karatasi", "nilete"],
    answer: {
      en: "Every Safaricom claim needs the filled next-of-kin form, the original death certificate and your original ID. What else you need depends on the balance: tell me roughly how much was in the account (for example 'about 50,000'), or start your plan for the full list.",
      sw: "Kila dai la Safaricom linahitaji fomu ya ndugu wa karibu iliyojazwa, cheti halisi cha kifo na kitambulisho chako halisi. Hati nyingine zinategemea salio: niambie takriban kiasi kilichokuwa kwenye akaunti (kwa mfano 'karibu 50,000'), au anza mpango wako upate orodha kamili.",
    },
    link: START,
    source: SAFARICOM,
  },
  {
    id: "unknown-balance",
    keywords: ["don't know how much", "dont know how much", "not sure how much", "unknown balance", "sijui kiasi", "sijui salio"],
    answer: {
      en: "That's common. Safaricom can tell the next of kin the balance during the claim. If you don't know it, your plan prepares you for the strictest case (a court grant), so nothing is missing on the day.",
      sw: "Hilo ni la kawaida. Safaricom inaweza kumweleza ndugu wa karibu salio wakati wa dai. Usipolijua, mpango wako unakuandaa kwa hali ngumu zaidi (hati ya mahakama), ili usikose kitu siku hiyo.",
    },
    link: START,
  },
  {
    id: "chief",
    keywords: ["chief", "chifu", "assistant chief", "affidavit", "kiapo", "commissioner", "dcc", "kamishna", "public trustee", "mdhamini"],
    answer: {
      en: "A Chief's letter with a sworn affidavit works only for balances up to KSh 30,000. From KSh 30,001 to 200,000 you need a letter from the Deputy County Commissioner, County Commissioner or Public Trustee, or a court grant. Above KSh 200,000 only a court grant is accepted.",
      sw: "Barua ya Chifu pamoja na kiapo inafaa kwa salio hadi KSh 30,000 tu. Kuanzia KSh 30,001 hadi 200,000 unahitaji barua ya Naibu Kamishna wa Kaunti, Kamishna wa Kaunti au Mdhamini wa Umma, au hati ya mahakama. Zaidi ya KSh 200,000 ni hati ya mahakama pekee.",
    },
    source: SAFARICOM,
  },
  {
    id: "court",
    keywords: ["court", "grant", "probate", "letters of administration", "mahakama", "wosia", "will", "lawyer", "advocate", "wakili"],
    answer: {
      en: "A Grant of Probate (when there is a will) or Letters of Administration (when there isn't) come from the court. They're needed above KSh 200,000, and they're always accepted at lower amounts too. For large or disputed estates, an advocate can help with the court process.",
      sw: "Grant of Probate (kukiwa na wosia) au Letters of Administration (bila wosia) hutolewa na mahakama. Zinahitajika kwa salio zaidi ya KSh 200,000, na zinakubaliwa pia kwa viwango vya chini. Kwa mali kubwa au yenye mgogoro, wakili anaweza kusaidia mchakato wa mahakama.",
    },
    source: SAFARICOM,
  },
  {
    id: "processing",
    keywords: ["how many days", "processing", "when will i get", "paid", "payment", "siku ngapi", "nitalipwa", "lini nitapata"],
    answer: {
      en: `Safaricom pays the claim only to a registered M-PESA account. If the money is with UFAA, a complete beneficiary claim takes about ${rules.dormancy.beneficiary_processing_days} days. Urithi itself never holds or moves money.`,
      sw: `Safaricom hulipa dai kwa akaunti ya M-PESA iliyosajiliwa tu. Kama pesa ziko UFAA, dai kamili huchukua takriban siku ${rules.dormancy.beneficiary_processing_days}. Urithi yenyewe haishiki wala haitumi pesa.`,
    },
    source: UFAA,
  },
  {
    id: "privacy",
    keywords: ["privacy", "data", "safe", "secure", "who sees", "stored", "faragha", "salama", "taarifa zangu"],
    answer: {
      en: "Your answers stay on this phone. Nothing you type here, including your questions to me, is sent to a server. You can delete everything on the Privacy page.",
      sw: "Majibu yako yanabaki kwenye simu hii. Hakuna unachoandika hapa, pamoja na maswali yako kwangu, kinachotumwa kwa seva. Unaweza kufuta kila kitu kwenye ukurasa wa Faragha.",
    },
    link: { href: "/privacy", label: { en: "Privacy", sw: "Faragha" } },
  },
  {
    id: "who-is-akp",
    keywords: ["who are you", "are you real", "real person", "a person", "are you human", "human", "robot", "bot", "wewe ni nani", "akp", "mtu halisi"],
    answer: {
      en: "I'm AKP, Urithi's guide. I'm automated, not a person or a lawyer. I only answer from rules Urithi has checked against Safaricom's and UFAA's own pages, and I'll tell you when I don't know.",
      sw: "Mimi ni AKP, mwongozo wa Urithi. Mimi ni programu, si mtu wala wakili. Najibu tu kutoka kwa sheria ambazo Urithi imehakiki kwenye kurasa za Safaricom na UFAA, na nitakuambia nisipojua.",
    },
  },
  {
    id: "safaricom-affiliation",
    keywords: ["safaricom app", "are you safaricom", "official", "rasmi", "ni safaricom"],
    answer: {
      en: "Urithi is independent. It is not part of Safaricom or UFAA, and only they can decide and pay a claim. Urithi helps you arrive with the right documents.",
      sw: "Urithi ni huru. Si sehemu ya Safaricom wala UFAA, na ni wao tu wanaoweza kuamua na kulipa dai. Urithi inakusaidia kufika na hati sahihi.",
    },
  },
  {
    id: "dispute",
    keywords: ["dispute", "fight", "siblings", "brother", "sister", "wife", "husband", "two wives", "mgogoro", "ndugu", "mke", "mume", "wanabishana"],
    answer: {
      en: "When family members disagree about who should claim, Safaricom and UFAA will expect a court grant that names the administrator. I can't settle disputes. An advocate or the Public Trustee can advise.",
      sw: "Wanafamilia wasipokubaliana kuhusu nani adai, Safaricom na UFAA watatarajia hati ya mahakama inayomtaja msimamizi. Siwezi kutatua migogoro. Wakili au Mdhamini wa Umma anaweza kushauri.",
    },
  },
  {
    id: "name-mismatch",
    keywords: ["spelling", "spelled", "different name", "names", "name is different", "jina tofauti", "majina tofauti", "mismatch"],
    answer: {
      en: "If names are spelled differently across documents (for example on the ID and the death certificate), bring a sworn affidavit explaining the difference.",
      sw: "Kama majina yameandikwa tofauti kwenye hati (kwa mfano kitambulisho na cheti cha kifo), leta hati ya kiapo inayoeleza tofauti hiyo.",
    },
    source: UFAA,
  },
  {
    id: "cost",
    keywords: ["cost", "fee", "price", "pay urithi", "free", "bei", "gharama", "bure", "malipo"],
    answer: {
      en: "Urithi is free. Some documents can carry their own costs, for example commissioning an affidavit or court filing fees, which you pay directly to those offices.",
      sw: "Urithi ni bure. Baadhi ya hati zinaweza kuwa na gharama zake, kwa mfano kuidhinisha kiapo au ada za mahakama, ambazo unalipa moja kwa moja kwa ofisi hizo.",
    },
  },
];

export interface AkpReply {
  text: string;
  entryId: string | null;
  link?: { href: string; label: string };
  source?: string;
}

const GREETING = /^(hi|hello|hey|habari|hujambo|mambo|niaje|sasa)\b/;
const THANKS = /\b(thank|thanks|asante|shukran)\b/;
const GRIEF = /\b(died|passed|lost|death|sad|grief|amefariki|alifariki|msiba|huzuni)\b/;

function normalise(s: string): string {
  return s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
}

/** Reads an amount like "50,000", "50k", "KSh 1.2m" or "elfu hamsini" is not attempted (digits only). */
export function readAmount(q: string): number | null {
  const m = q.match(/(?:ksh\.?|kes|sh\.?)?\s*(\d[\d,\s]*(?:\.\d+)?)\s*(k|m|million|thousand|elfu)?\b/i);
  if (!m) return null;
  const digits = m[1] ?? "";
  const raw = Number(digits.replace(/[,\s]/g, ""));
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const unit = (m[2] ?? "").toLowerCase();
  const hasCurrency = /\b(ksh|kes|sh|shillings?|bob|pesa|salio|balance)\b/.test(q);
  if (!unit && !hasCurrency && raw < 1000) return null; // "2 years", "1 November", "dial 361"
  const value = unit === "k" || unit === "thousand" || unit === "elfu" ? raw * 1_000 : unit === "m" || unit === "million" ? raw * 1_000_000 : raw;
  // Ignore things that are clearly not balances: years, *361#, phone-length numbers.
  if (/\*\d+#/.test(q) && value < 1000) return null;
  if (/\b(19|20)\d{2}\b/.test(digits) && !unit && value < 2100) return null;
  return value;
}

const TIER_IDS = {
  le_30k: "ke-safaricom-nok-tier-le-30k",
  "30k_to_200k": "ke-safaricom-nok-tier-30k-200k",
  gt_200k: "ke-safaricom-nok-tier-gt-200k",
} as const;

function score(q: string, entry: KnowledgeEntry): number {
  let s = 0;
  for (const k of entry.keywords) {
    const pattern = new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`);
    if (pattern.test(q)) s += k.includes(" ") ? 3 : 2;
  }
  return s;
}

export function answer(question: string, lang: Lang): AkpReply {
  const q = normalise(question);
  const pick = (e: KnowledgeEntry): AkpReply => ({
    text: e.answer[lang],
    entryId: e.id,
    link: e.link ? { href: e.link.href, label: e.link.label[lang] } : undefined,
    source: e.source,
  });

  if (!q) return { text: lang === "sw" ? "Andika swali lako hapa chini." : "Type your question below.", entryId: null };

  // Safety always wins: any mention of a PIN, OTP or password gets the safety answer first.
  const safety = KNOWLEDGE.find((e) => e.id === "pin")!;
  if (/\b(pin|otp|password|nenosiri)\b/.test(q)) return pick(safety);

  // A balance amount: answer with the exact tier from the verified rules.
  const amount = readAmount(q);
  if (amount !== null && amount >= 1) {
    const band = classifyBalanceBand(amount);
    if (band !== "unknown") {
      return { text: PLAIN_LANGUAGE[TIER_IDS[band]]![lang], entryId: `tier:${band}`, link: { href: START.href, label: START.label[lang] }, source: SAFARICOM };
    }
  }

  let best: KnowledgeEntry | null = null;
  let bestScore = 0;
  for (const e of KNOWLEDGE) {
    const s = score(q, e);
    if (s > bestScore) {
      best = e;
      bestScore = s;
    }
  }
  if (best) return pick(best);

  if (THANKS.test(q)) {
    return { text: lang === "sw" ? "Karibu sana. Niko hapa ukihitaji kitu kingine." : "You're very welcome. I'm here if you need anything else.", entryId: "thanks" };
  }
  if (GRIEF.test(q)) {
    return {
      text: lang === "sw"
        ? "Pole sana kwa msiba wako. Tuchukue hatua moja moja. Ukiwa tayari, anza mpango wa familia na nitakuonyesha kila hati unayohitaji."
        : "I'm so sorry for your loss. Let's take it one step at a time. When you're ready, start your family's plan and I'll show you every document you need.",
      entryId: "grief",
      link: { href: START.href, label: START.label[lang] },
    };
  }
  if (GREETING.test(q)) {
    return {
      text: lang === "sw"
        ? "Habari! Mimi ni AKP. Niulize kuhusu hati, muda, UFAA au mahali pa kwenda."
        : "Hi! I'm AKP. Ask me about documents, deadlines, UFAA or where to go.",
      entryId: "greeting",
    };
  }
  return {
    text: lang === "sw"
      ? "Sina jibu la uhakika kwa hilo bado, na sitaki kukisia kuhusu jambo muhimu kama hili. Unaweza kumtumia Sandeep swali hili kwa barua pepe, au uulize Safaricom au UFAA moja kwa moja."
      : "I don't have a checked answer for that yet, and I won't guess on something this important. You can email this question to Sandeep, or ask Safaricom or UFAA directly.",
    entryId: null,
  };
}

/** Quick questions shown as buttons. */
export const SUGGESTIONS: Record<Lang, string[]> = {
  en: ["Where do I start?", "What documents do I need?", "Is it too late?", "Can I use their PIN?", "Is my data safe?"],
  sw: ["Nianzie wapi?", "Nahitaji hati gani?", "Je, nimechelewa?", "Naweza kutumia PIN yake?", "Taarifa zangu ziko salama?"],
};
