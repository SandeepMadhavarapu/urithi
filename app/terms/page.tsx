"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

const SECTIONS = {
  en: {
    eyebrow: "Terms of use",
    title: "Plain terms for a free guide",
    items: [
      {
        title: "What Urithi is",
        body: "A free guide that shows which documents Safaricom or UFAA ask for, where to get them and how long you have. It is independent: it is not part of, endorsed by, or connected to Safaricom PLC or UFAA.",
      },
      {
        title: "What Urithi is not",
        body: "It does not claim, hold or move money, and it cannot release an M-PESA balance. Only Safaricom (or UFAA, once the money has been sent there) decides a claim and pays it.",
      },
      {
        title: "Information, not legal advice",
        body: "Each rule links to Safaricom's or UFAA's own published page and shows the date it was last checked. Requirements can change, and an office may ask for more in your case. Confirm with Safaricom, UFAA or an advocate before you rely on it, especially for large balances or disputes in the family.",
      },
      {
        title: "Use it honestly",
        body: "Only plan a claim you are entitled to make. Filing a false affidavit or impersonating a next of kin is perjury and fraud under Kenyan law. Never use a deceased person's PIN or SIM.",
      },
      {
        title: "Your information",
        body: "Your answers stay in this browser and are never sent to a server. You can export or delete them at any time on the Privacy page.",
      },
      {
        title: "No guarantee",
        body: "Urithi is provided as it is, without any guarantee that a claim will succeed or that every detail is current. To the extent the law allows, Urithi is not liable for decisions made by Safaricom, UFAA or any office.",
      },
    ],
    contact: "Questions, or a rule that looks wrong? Email",
  },
  sw: {
    eyebrow: "Masharti ya matumizi",
    title: "Masharti rahisi ya mwongozo wa bure",
    items: [
      {
        title: "Urithi ni nini",
        body: "Mwongozo wa bure unaoonyesha nyaraka ambazo Safaricom au UFAA huomba, mahali pa kuzipata na muda ulio nao. Ni huru: si sehemu ya, haijaidhinishwa na, wala haiunganishwi na Safaricom PLC au UFAA.",
      },
      {
        title: "Urithi si nini",
        body: "Haidai, haishiki wala haitumi pesa, na haiwezi kutoa salio la M-PESA. Ni Safaricom pekee (au UFAA, pesa zikishapelekwa huko) inayoamua dai na kulilipa.",
      },
      {
        title: "Taarifa, si ushauri wa kisheria",
        body: "Kila sheria inaunganishwa na ukurasa rasmi wa Safaricom au UFAA na tarehe ilipokaguliwa mara ya mwisho. Masharti yanaweza kubadilika, na ofisi inaweza kuomba zaidi katika kesi yako. Thibitisha na Safaricom, UFAA au wakili kabla ya kutegemea, hasa kwa salio kubwa au migogoro ya familia.",
      },
      {
        title: "Itumie kwa uaminifu",
        body: "Panga dai unalostahili tu. Kuwasilisha kiapo cha uongo au kujifanya ndugu wa karibu ni kosa la kiapo cha uongo na udanganyifu chini ya sheria za Kenya. Kamwe usitumie PIN au SIM ya marehemu.",
      },
      {
        title: "Taarifa zako",
        body: "Majibu yako yanabaki kwenye kivinjari hiki na hayatumwi kwa seva. Unaweza kuyapakua au kuyafuta wakati wowote kwenye ukurasa wa Faragha.",
      },
      {
        title: "Hakuna dhamana",
        body: "Urithi inatolewa kama ilivyo, bila dhamana kwamba dai litafanikiwa au kwamba kila undani ni wa sasa. Kwa kadiri sheria inavyoruhusu, Urithi haiwajibiki kwa maamuzi ya Safaricom, UFAA au ofisi yoyote.",
      },
    ],
    contact: "Una swali, au sheria inayoonekana si sahihi? Tuma barua pepe kwa",
  },
} as const;

export default function TermsPage() {
  const { locale } = useI18n();
  const c = SECTIONS[locale];
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-2">
        <p className="eyebrow">{c.eyebrow}</p>
        <h1 className="font-display text-3xl leading-tight text-nb-ivory sm:text-4xl">{c.title}</h1>
      </header>
      <div className="space-y-4">
        {c.items.map((s) => (
          <section key={s.title} className="card p-6">
            <h2 className="text-base font-semibold text-nb-ivory">{s.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-nb-mist">{s.body}</p>
          </section>
        ))}
      </div>
      <p className="text-sm text-nb-sand">
        {c.contact}{" "}
        <a className="underline hover:text-nb-ivory" href="mailto:madhavarapusandeep@gmail.com?subject=Urithi%20feedback">
          madhavarapusandeep@gmail.com
        </a>
        . <Link href="/privacy" className="underline hover:text-nb-ivory">Privacy</Link>
      </p>
    </div>
  );
}
