"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  ClipboardList,
  FileSignature,
  Footprints,
  Link2,
  MessageCircleQuestion,
  ShieldOff,
  Smartphone,
  TestTube2,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { DEMO_CASES, DemoCaseRecord } from "@/lib/rules/demo-cases";
import { evaluateClaim } from "@/lib/rules/engine";
import { loadUserCases } from "@/lib/demo-store";

const LEVEL_DOT: Record<string, string> = {
  green: "bg-nb-sage",
  amber: "bg-nb-brass",
  red: "bg-nb-clay",
  unknown: "bg-nb-sand",
};

function CaseCard({ c }: { c: DemoCaseRecord }) {
  const plan = evaluateClaim(c.input);
  return (
    <Link
      href={`/plan/${c.id}`}
      className="card group flex flex-col gap-3 p-5 transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow">{c.input.county} County</span>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-nb-mist">
          <span className={`h-2 w-2 rounded-full ${LEVEL_DOT[plan.deadline_status.level]}`} />
          {plan.deadline_status.label}
        </span>
      </div>
      <p className="font-display text-lg leading-snug text-nb-ivory">{c.account_nickname}</p>
      <p className="text-sm text-nb-sand">
        {c.claimant_relationship} · {plan.path_name}
      </p>
      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-nb-ivory">
        Open plan
        <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </Link>
  );
}

export default function LandingPage() {
  const { t } = useI18n();
  const l = t.landing;
  const [userCases, setUserCases] = useState<DemoCaseRecord[]>([]);

  useEffect(() => {
    setUserCases(loadUserCases());
  }, []);

  const stats = [
    {
      value: l.stat1Value,
      label: l.stat1Label,
      source: "Money254",
      href: "https://money254.co.ke/post/what-happens-to-a-deceased-person-mpesa-balance-info",
    },
    {
      value: l.stat2Value,
      label: l.stat2Label,
      source: "UFAA / Safaricom",
      href: "https://ufaa.go.ke/faqs/",
    },
    {
      value: l.stat3Value,
      label: l.stat3Label,
      source: "Safaricom",
      href: "https://www.safaricom.co.ke/personal/m-pesa/m-pesa-legal/m-pesa-next-of-kin-claim",
    },
  ];

  const how = [
    { icon: MessageCircleQuestion, title: l.how1Title, body: l.how1Body },
    { icon: ClipboardList, title: l.how2Title, body: l.how2Body },
    { icon: FileSignature, title: l.how3Title, body: l.how3Body },
    { icon: Footprints, title: l.how4Title, body: l.how4Body },
  ];

  const trust = [
    { icon: Link2, title: l.trust1Title, body: l.trust1Body },
    { icon: Smartphone, title: l.trust2Title, body: l.trust2Body },
    { icon: ShieldOff, title: l.trust3Title, body: l.trust3Body },
    { icon: TestTube2, title: l.trust4Title, body: l.trust4Body },
  ];

  return (
    <div className="space-y-16 sm:space-y-20">
      {/* Hero */}
      <section className="pt-4 sm:pt-8">
        <p className="eyebrow">{l.eyebrow}</p>
        <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.1] tracking-tight text-nb-ivory sm:text-5xl">
          {l.heroTitle}
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-nb-mist sm:text-lg">
          {l.heroSubtitle}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/start" className="btn-primary">
            {l.ctaStart}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href={`/plan/${DEMO_CASES[0]!.id}`} className="btn-secondary">
            {l.ctaDemo}
          </Link>
        </div>
      </section>

      {/* Stats */}
      <section className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.value} className="card p-6">
            <p className="font-display text-4xl text-nb-ivory">{s.value}</p>
            <p className="mt-2 text-sm leading-relaxed text-nb-mist">{s.label}</p>
            <a
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block text-[11px] font-medium text-nb-sand underline"
            >
              Source: {s.source}
            </a>
          </div>
        ))}
      </section>

      {/* How it works */}
      <section>
        <h2 className="font-display text-3xl text-nb-ivory">{l.howTitle}</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {how.map((step, i) => (
            <li key={step.title} className="card p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-nb-brass text-sm font-semibold text-nb-night">
                  {i + 1}
                </span>
                <step.icon className="h-5 w-5 text-nb-sand" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-semibold text-nb-ivory">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-nb-sand">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Example families */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-3xl text-nb-ivory">{l.demoTitle}</h2>
            <p className="mt-1 text-sm text-nb-sand">{l.demoSubtitle}</p>
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {DEMO_CASES.map((c) => (
            <CaseCard key={c.id} c={c} />
          ))}
        </div>
        {userCases.length > 0 && (
          <div className="mt-10">
            <h3 className="font-display text-2xl text-nb-ivory">{l.myCasesTitle}</h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {userCases.map((c) => (
                <CaseCard key={c.id} c={c} />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Trust */}
      <section className="rounded-3xl border border-nb-line bg-nb-forest px-6 py-10 text-nb-ivory sm:px-10">
        <h2 className="max-w-2xl font-display text-3xl leading-tight">{l.trustTitle}</h2>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {trust.map((item) => (
            <div key={item.title} className="flex gap-4">
              <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-nb-brass" aria-hidden="true" />
              <div>
                <h3 className="font-semibold">{item.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-nb-sand">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Retail angle */}
      <section className="card flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:p-8">
        <BadgeCheck className="h-10 w-10 shrink-0 text-nb-sand" aria-hidden="true" />
        <div>
          <h2 className="font-display text-2xl text-nb-ivory">{l.retailTitle}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-nb-mist">{l.retailBody}</p>
        </div>
      </section>
    </div>
  );
}
