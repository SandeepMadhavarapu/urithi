/* eslint-disable @next/next/no-img-element -- inline data: URIs bundled with the demo */
"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Lock, ShieldAlert, X } from "lucide-react";
import { Screen } from "@/components/verify/story/StoryMode";
import { BABA_PHOTO, SCHOOL_PHOTO, SELFIE_PHOTO } from "@/components/verify/photos";

/**
 * Night & Brass marketing site (from the Stitch export, 12 Dec 2026), built for real.
 * One orchestrated load in the hero, one count-up, one scroll-led phone, one log stream.
 * Numbers here match the family lab (labs/family) and the sandbox run (docs/INTEGRATIONS.md).
 */

const REPO = "https://github.com/SandeepMadhavarapu/urithi";
const PW = 360;
const PH = 760;

type Assets = typeof import("@/components/verify/story/assets");

function useInView<T extends Element>(threshold = 0.35) {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setSeen(true), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, threshold]);
  return { ref, seen };
}

/** 0 to 1 over `ms` once `run` is true; jumps to 1 for reduced motion. */
function useProgress(run: boolean, ms: number) {
  const [p, setP] = useState(0);
  useEffect(() => {
    if (!run) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setP(1);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setP(k);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, ms]);
  return p;
}

const ease = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const fmt = (n: number) => n.toLocaleString("en-KE");

function Logo({ size = 18 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5 font-semibold tracking-tight" style={{ fontSize: size }}>
      <span aria-hidden="true" className="inline-block rounded-full" style={{ width: size * 0.5, height: size * 0.5, background: "radial-gradient(circle at 35% 30%, #F4E6C8, #B8925A 70%)", boxShadow: `0 0 ${size}px rgba(184,146,90,.7)` }} />
      urithi
    </span>
  );
}

function Phone({ children, scale = 1, className = "" }: { children: ReactNode; scale?: number; className?: string }) {
  return (
    <div className={className} style={{ width: (PW + 24) * scale, height: (PH + 24) * scale }}>
      <div className="rounded-[48px] bg-black p-3 shadow-[0_50px_100px_-20px_rgba(0,0,0,.85),0_0_0_1px_rgba(242,237,228,.08)]" style={{ width: PW + 24, height: PH + 24, transform: `scale(${scale})`, transformOrigin: "top left" }}>
        <div className="relative h-full w-full overflow-hidden rounded-[38px] bg-[#0E0C0A] text-[#F2EDE4]">{children}</div>
      </div>
    </div>
  );
}

/** Responsive phone scale from the container width. */
function useFit(max: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [s, setS] = useState(max);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setS(Math.min(max, el.clientWidth / (PW + 24))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [max]);
  return { ref, s };
}

const Section = ({ id, children, className = "" }: { id?: string; children: ReactNode; className?: string }) => (
  <section id={id} className={`relative mx-auto w-full max-w-[1200px] px-5 sm:px-8 ${className}`}>
    {children}
  </section>
);

const H2 = ({ children }: { children: ReactNode }) => <h2 className="max-w-[16ch] text-[40px] font-semibold leading-[1.02] tracking-[-0.03em] sm:text-[60px]">{children}</h2>;

/* ---------------- hero phone: the family payout ---------------- */

function HeroScreen({ p }: { p: number }) {
  const e = ease(p);
  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="relative h-[42%] overflow-hidden">
        <img src={SCHOOL_PHOTO} alt="" className="h-full w-full object-cover" style={{ transform: `scale(${1.08 - 0.08 * e})` }} />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#0E0C0A]" />
      </div>
      <div className="relative -mt-8 flex flex-1 flex-col px-6 pb-7">
        <p className="text-[17px] font-medium leading-snug">It’s done. Baba’s money reached his family.</p>
        <p className="mt-2 text-[46px] font-semibold leading-none tracking-tight tabular-nums text-[#D3B482]" style={{ textShadow: `0 0 ${28 * e}px rgba(184,146,90,.55)` }}>
          KSh {fmt(Math.round(13950 * e))}
        </p>
        <p className="mt-1 text-[13px] text-[#A79F92]">sent to Grace, by family agreement</p>
        <div className="mt-4 flex items-center gap-3 rounded-[16px] border border-[#B8925A]/40 bg-[#261F15] px-3.5 py-3" style={{ opacity: Math.min(1, e * 1.3) }}>
          <Lock className="h-4 w-4 shrink-0 text-[#D3B482]" aria-hidden="true" />
          <span className="flex-1 text-[13px]">Peter’s share, kept safe for him</span>
          <span className="text-[14px] font-semibold tabular-nums text-[#D3B482]">KSh 4,500</span>
        </div>
        <div className="mt-3 divide-y divide-white/10 rounded-[16px] border border-white/10 bg-[#1C2421] px-3.5 text-[12.5px]" style={{ opacity: Math.min(1, e * 1.3) }}>
          {[["From", "Josephat Kamau Mwangi"], ["To", "07•• ••• 412"], ["Status", "Confirmed by status check"]].map(([a, b]) => (
            <p key={a} className="flex justify-between py-2.5">
              <span className="text-[#A79F92]">{a}</span>
              <span className="font-semibold">{b}</span>
            </p>
          ))}
        </div>
        <p className="mt-auto text-center font-proverb text-[16px] italic text-[#F2EDE4]/85" style={{ opacity: Math.max(0, e * 2 - 1) }} lang="sw">
          Urithi wa baba ni amani ya familia.
        </p>
      </div>
    </div>
  );
}

/* ---------------- sections ---------------- */

const STEPS = [
  { n: "01", t: "Relationship", s: "Grace says she is Josephat’s daughter, so Urithi knows which relatives to tell and which shares to protect.", beat: 4 },
  { n: "02", t: "Balance", s: "Up to KSh 30,000 can be claimed online. Larger amounts get a guided Help Point visit.", beat: 5 },
  { n: "03", t: "Death record", s: "The entry number and ID are checked against the death register. The Record dot turns brass.", beat: 6 },
  { n: "04", t: "Verify you", s: "National ID, a live selfie and a SIM-swap check, so nobody can pretend to be Grace.", beat: 7 },
  { n: "05", t: "Promise", s: "One plain declaration. A false claim is a criminal offence.", beat: 8 },
  { n: "06", t: "Family notice", s: "Every adult relative gets an SMS and seven days to agree or object.", beat: 9 },
];

const FAMILY = [
  { i: "GK", name: "Grace Wanjiku Kamau", role: "Adult daughter, claimant", amt: 4500, c: "#B8925A", ok: true },
  { i: "WM", name: "Wanjiru Mwangi", role: "Spouse, consented by SMS", amt: 6000, c: "#8E7A5C", ok: true },
  { i: "DK", name: "Daniel Kamau", role: "Adult son, consented by SMS", amt: 3450, c: "#5E6B60", ok: true },
];

const LOG = [
  ["09:12:04", "Death record checked", "UR-8419", "9f4a…c21e"],
  ["09:14:31", "ID and face match, 97%", "UR-8419", "3b81…7d04"],
  ["09:14:33", "SIM-swap check: flag for staff", "UR-8419", "e72c…119a"],
  ["09:15:02", "Family notified by SMS", "UR-8419", "4a19…8f30"],
  ["13 Dec", "Two staff approved", "UR-8419", "7c02…5e6b"],
  ["14 Dec", "Payout instructed, sent once", "UR-8419", "1d88…440c"],
  ["14 Dec", "Status check: completed, paid", "UR-8419", "8e51…a92f"],
];

const TIMELINE = [
  ["Prepared", "Instruction saved before anything is sent"],
  ["Sent once", "Daraja B2C request, never resent automatically"],
  ["Result received", "Treated as a claim: Daraja callbacks are unsigned"],
  ["Status confirmed", "Transaction Status query matches amount and receipt"],
  ["Paid", "Exactly one pair of ledger entries"],
];

export function Site({ onWatch, onTry, onStaff }: { onWatch: () => void; onTry: () => void; onStaff: () => void }) {
  const [assets, setAssets] = useState<Assets | null>(null);
  useEffect(() => {
    void import("@/components/verify/story/assets").then(setAssets);
  }, []);

  // Hero: one orchestrated load.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLoaded(true), 250);
    return () => clearTimeout(t);
  }, []);
  const heroP = useProgress(loaded, 2200);
  const heroFit = useFit(0.86);

  // Steps: the phone follows the step nearest the middle of the screen.
  const [active, setActive] = useState(0);
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    rows.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  const [stepP, setStepP] = useState(0);
  useEffect(() => {
    setStepP(0);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 3600);
      setStepP(k);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  const stepFit = useFit(0.78);

  const log = useInView<HTMLDivElement>(0.3);
  const logP = useProgress(log.seen, 2800);
  const bank = useInView<HTMLDivElement>(0.4);
  const bankP = useProgress(bank.seen, 1400);

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="relative overflow-x-clip bg-[#0E0C0A] font-verify text-[#F2EDE4] [color-scheme:dark]">
      {/* film grain */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[.05] mix-blend-soft-light" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")" }} />

      {/* nav */}
      <header className="sticky top-0 z-30 border-b border-white/[.06] bg-[#0E0C0A]/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8">
          <Logo />
          <nav aria-label="Site" className="hidden gap-8 text-[14px] text-[#A79F92] md:flex">
            {[["How it works", "how"], ["Families", "families"], ["Security", "engine"], ["For operators", "console"]].map(([l, id]) => (
              <button key={id} type="button" onClick={() => go(id!)} className="transition hover:text-[#F2EDE4]">
                {l}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <a href={REPO} className="hidden h-10 items-center rounded-[12px] border border-[#F2EDE4]/25 px-4 text-[14px] font-medium sm:inline-flex">
              GitHub
            </a>
            <button type="button" onClick={onTry} className="h-10 rounded-[12px] bg-[#F2EDE4] px-4 text-[14px] font-semibold text-[#0E0C0A]">
              View the prototype
            </button>
          </div>
        </div>
      </header>

      {/* 1 hero */}
      <Section className="pb-10 pt-14 sm:pt-20">
        <div aria-hidden="true" className="pointer-events-none absolute right-[-10%] top-0 h-[760px] w-[760px] rounded-full" style={{ background: "radial-gradient(closest-side, rgba(184,146,90,.22), transparent)", opacity: ease(heroP * 2) }} />
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,.95fr)]">
          <div style={{ opacity: loaded ? 1 : 0, transform: loaded ? "none" : "translateY(12px)", transition: "opacity .8s ease, transform .8s ease" }}>
            <h1 className="text-[48px] font-semibold leading-[.98] tracking-[-0.035em] sm:text-[76px] xl:text-[88px]">
              What Baba saved
              <br />
              should reach his family.
            </h1>
            <p className="mt-7 max-w-[34ch] text-[19px] leading-[1.55] text-[#A79F92]">Urithi lets families claim a loved one’s mobile money from a phone, safely, without the queue.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <button type="button" onClick={onWatch} className="h-14 rounded-[14px] bg-[#F2EDE4] px-6 text-[16px] font-semibold text-[#0E0C0A] transition hover:bg-white">
                Watch Grace’s claim
              </button>
              <button type="button" onClick={onTry} className="h-14 rounded-[14px] border border-[#F2EDE4]/30 px-6 text-[16px] font-semibold transition hover:border-[#F2EDE4]/60">
                Open the live prototype
              </button>
            </div>
            <p className="mt-8 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-[#A79F92]">
              <span>Payout flow tested end to end against the Safaricom Daraja sandbox</span>
              <span className="text-[#B8925A]">·</span>
              <span>Synthetic data</span>
              <span className="text-[#B8925A]">·</span>
              <span>Open source</span>
            </p>
          </div>
          <div ref={heroFit.ref} className="relative mx-auto w-full max-w-[340px] lg:max-w-[340px]">
            <div style={{ transform: `rotate(${loaded ? 4 : 8}deg) translateY(${loaded ? 0 : 30}px)`, opacity: loaded ? 1 : 0, transition: "transform 1.2s cubic-bezier(.2,.8,.2,1) .2s, opacity 1s ease .2s" }}>
              <Phone scale={heroFit.s}>
                <HeroScreen p={heroP} />
              </Phone>
            </div>
          </div>
        </div>
      </Section>

      {/* 2 problem */}
      <Section className="py-24 sm:py-36">
        <div className="border-y border-[#B8925A]/30 py-12 sm:py-16">
          <p className="text-[64px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-[#D3B482] sm:text-[140px]">KSh 3.2 billion</p>
          <p className="mt-6 max-w-[56ch] text-[19px] text-[#F2EDE4]/90">in M-PESA funds surrendered as unclaimed assets, as at November 2024 (Unclaimed Financial Assets Authority).</p>
          <p className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[17px] text-[#A79F92]">
            <span>3 trips to a shop</span>
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#B8925A]" />
            <span>2 days off work</span>
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#B8925A]" />
            <span>School fees still due on Monday</span>
          </p>
        </div>
      </Section>

      {/* 3 six steps */}
      <Section id="how" className="py-12 sm:py-24">
        <H2>Six calm steps, from phone to payout.</H2>
        <div className="mt-14 grid gap-12 lg:grid-cols-[400px_minmax(0,1fr)]">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div ref={stepFit.ref} className="mx-auto w-full max-w-[330px]">
              <Phone scale={stepFit.s}>
                <Screen beat={STEPS[active]!.beat} p={stepP} a={assets} />
              </Phone>
            </div>
          </div>
          <ol className="space-y-6 lg:py-[22vh]">
            {STEPS.map((s, i) => (
              <li
                key={s.n}
                ref={(el) => {
                  rows.current[i] = el;
                }}
                data-i={i}
                className={`rounded-[22px] border p-6 transition duration-500 sm:p-8 ${i === active ? "border-[#B8925A]/40 bg-[#1C2421]" : "border-transparent opacity-40"}`}
              >
                <button type="button" onClick={() => setActive(i)} className="block w-full text-left">
                  <span className="text-[15px] font-semibold tabular-nums text-[#B8925A]">{s.n}</span>
                  <span className="mt-2 block text-[28px] font-semibold tracking-tight sm:text-[32px]">{s.t}</span>
                  <span className="mt-2 block max-w-[46ch] text-[17px] leading-relaxed text-[#A79F92]">{s.s}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      {/* 4 families */}
      <Section id="families" className="py-24 sm:py-36">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <H2>Families are not one person.</H2>
            <p className="mt-6 max-w-[40ch] text-[19px] leading-relaxed text-[#A79F92]">Every adult agrees. Wanjiru and Daniel asked for their shares to go to Grace. A child’s share is protected and never paid to anyone else.</p>
          </div>
          <div className="rounded-[26px] border border-white/[.08] bg-[#1C2421] p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <img src={BABA_PHOTO} alt="" className="h-11 w-11 rounded-full object-cover ring-1 ring-[#B8925A]/60" />
              <div className="flex-1">
                <p className="text-[15px] font-semibold">Estate of Josephat Kamau Mwangi</p>
                <p className="text-[13px] text-[#A79F92]">Family register, revision 5</p>
              </div>
              <p className="text-[18px] font-semibold tabular-nums text-[#D3B482]">KSh 18,450</p>
            </div>
            <div className="mt-6 flex h-3 overflow-hidden rounded-full" aria-label="Split: Grace 4,500, Wanjiru 6,000, Daniel 3,450, Peter 4,500 protected">
              {[...FAMILY.map((f) => [f.amt, f.c] as const), [4500, "#D3B482"] as const].map(([amt, c], i) => (
                <span key={i} style={{ width: `${(amt / 18450) * 100}%`, background: c }} className={i ? "border-l-2 border-[#1C2421]" : ""} />
              ))}
            </div>
            <ul className="mt-6 divide-y divide-white/[.07]">
              {FAMILY.map((f) => (
                <li key={f.i} className="flex items-center gap-3 py-3.5">
                  <span className="relative grid h-10 w-10 place-items-center rounded-full text-[13px] font-semibold" style={{ background: `${f.c}33`, color: "#F2EDE4" }}>
                    {f.i}
                    <span className="absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full bg-[#B8925A] text-[#0E0C0A]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  </span>
                  <span className="flex-1">
                    <span className="block text-[15px] font-semibold">{f.name}</span>
                    <span className="block text-[13px] text-[#A79F92]">{f.role}</span>
                  </span>
                  <span className="text-[15px] font-semibold tabular-nums">KSh {fmt(f.amt)}</span>
                </li>
              ))}
              <li className="flex items-center gap-3 rounded-[16px] border border-[#B8925A]/40 bg-[#261F15] px-3 py-3.5">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-[#B8925A]/20">
                  <Lock className="h-4 w-4 text-[#D3B482]" aria-hidden="true" />
                </span>
                <span className="flex-1">
                  <span className="block text-[15px] font-semibold">Peter Kamau (minor)</span>
                  <span className="block text-[13px] text-[#E5CFA8]">Protected for Peter. No one can redirect it.</span>
                </span>
                <span className="text-[15px] font-semibold tabular-nums text-[#D3B482]">KSh 4,500</span>
              </li>
            </ul>
          </div>
        </div>
      </Section>

      {/* 5 fraud */}
      <div className="border-y border-white/[.06] bg-[#141A17]">
        <Section className="py-20 sm:py-28">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <H2>Fraud stops here.</H2>
            <p className="text-[17px] text-[#A79F92]">Nothing paid. Grace’s claim keeps moving.</p>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <div className="rounded-[24px] border border-white/[.08] bg-[#1C2421] p-7">
              <p className="flex items-center justify-between text-[17px] font-semibold">
                Grace’s claim <span className="rounded-full bg-[#261F15] px-3 py-1 text-[12px] text-[#E5CFA8]">Moving calmly</span>
              </p>
              <dl className="mt-6 space-y-3 text-[15px]">
                {[["Death register", "Matched"], ["Live selfie", "97% match"], ["SIM changed 3 days ago", "Reviewed by staff"]].map(([a, b]) => (
                  <div key={a} className="flex justify-between border-b border-white/[.06] pb-3">
                    <dt className="text-[#A79F92]">{a}</dt>
                    <dd className="font-semibold text-[#D3B482]">{b}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="relative overflow-hidden rounded-[24px] border border-[#C0614F]/40 bg-[#2A1815] p-7">
              <span className="absolute right-6 top-6 rotate-[8deg] rounded-[8px] border-2 border-[#C0614F] px-3 py-1 text-[15px] font-bold tracking-wide text-[#F0B6AA]">BLOCKED</span>
              <p className="flex items-center gap-2 text-[17px] font-semibold">
                <ShieldAlert className="h-5 w-5 text-[#F0B6AA]" aria-hidden="true" /> A stranger’s claim
              </p>
              <ul className="mt-6 space-y-3 text-[15px] text-[#F0B6AA]">
                {["Face already used on another claim", "SIM changed 20 hours ago", "A claim for Josephat is already open"].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <X className="h-4 w-4 shrink-0" aria-hidden="true" /> {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Section>
      </div>

      {/* 6 behind the screen */}
      <Section id="engine" className="py-24 sm:py-36">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <H2>Behind the screen.</H2>
            <p className="mt-4 text-[18px] text-[#A79F92]">Every decision is signed, sent once and auditable.</p>
          </div>
          <span className="rounded-full border border-[#B8925A]/50 px-4 py-2 text-[13px] text-[#E5CFA8]">Payout flow tested end to end against the Safaricom Daraja sandbox</span>
        </div>
        <div ref={log.ref} className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="overflow-hidden rounded-[22px] border border-white/[.08] bg-[#0A0908]">
            <p className="flex items-center gap-2 border-b border-white/[.06] px-5 py-3 text-[13px] text-[#A79F92]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#C0614F]/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#B8925A]/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#5E6B60]" />
              <span className="ml-2">urithi-engine.log · signed audit stream</span>
            </p>
            <ul className="space-y-1 p-4 text-[15px] tabular-nums">
              {LOG.map((l, i) => {
                const shown = logP * LOG.length > i;
                const newest = shown && logP * LOG.length < i + 1.6;
                return (
                  <li key={i} className={`grid grid-cols-[72px_minmax(0,1fr)_auto] gap-3 rounded-[10px] px-3 py-2 transition duration-500 ${newest ? "bg-[#261F15] text-[#E5CFA8]" : ""}`} style={{ opacity: shown ? 1 : 0, transform: shown ? "none" : "translateY(6px)" }}>
                    <span className="text-[#A79F92]">{l[0]}</span>
                    <span className="truncate">{l[1]}</span>
                    <span className="hidden text-[13px] text-[#A79F92] sm:inline">sha256:{l[3]}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <ol className="rounded-[22px] border border-white/[.08] bg-[#1C2421] p-6">
            {TIMELINE.map(([t, s], i) => {
              const on = logP > (i + 1) / (TIMELINE.length + 1);
              return (
                <li key={t} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < TIMELINE.length - 1 && <span aria-hidden="true" className="absolute left-[11px] top-7 h-[calc(100%-20px)] w-px bg-white/10" />}
                  <span className={`relative grid h-6 w-6 shrink-0 place-items-center rounded-full transition duration-500 ${on ? "bg-[#B8925A] text-[#0E0C0A] shadow-[0_0_14px_rgba(184,146,90,.6)]" : "border border-white/20"}`}>{on && <Check className="h-3.5 w-3.5" aria-hidden="true" />}</span>
                  <span>
                    <span className="block text-[16px] font-semibold">{i === TIMELINE.length - 1 ? `${t}: KSh 13,950 to Grace` : t}</span>
                    <span className="block text-[14px] text-[#A79F92]">{s}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </Section>

      {/* 7 two people */}
      <Section id="console" className="py-12 sm:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <H2>Two people, always.</H2>
          <p className="text-[17px] text-[#A79F92]">No single operator can release funds alone.</p>
        </div>
        <div className="mt-12 rounded-[26px] border border-white/[.08] bg-[#141A17] p-3 shadow-[0_40px_80px_-30px_rgba(0,0,0,.8)]">
          <div className="grid gap-3 rounded-[20px] bg-[#0E0C0A] p-5 md:grid-cols-[1fr_1.3fr_1fr]">
            <div className="rounded-[16px] border border-white/[.07] bg-[#1C2421] p-4">
              <p className="text-[13px] text-[#A79F92]">Risk-sorted queue</p>
              {[["UR-8397", "Face reused, new SIM", true], ["UR-8419", "Grace Wanjiku Kamau", false], ["UR-8415", "Daniel Ochieng Otieno", false]].map(([id, n, bad]) => (
                <div key={id as string} className={`mt-3 rounded-[12px] p-3 text-[14px] ${bad ? "bg-[#2A1815] text-[#F0B6AA]" : id === "UR-8419" ? "bg-[#261F15] ring-1 ring-[#B8925A]/50" : "bg-white/[.03]"}`}>
                  <span className="block font-semibold tabular-nums">{id as string}</span>
                  <span className="block text-[13px] opacity-80">{n as string}</span>
                </div>
              ))}
            </div>
            <div className="rounded-[16px] border border-white/[.07] bg-[#1C2421] p-4">
              <p className="flex justify-between text-[13px] text-[#A79F92]">
                ID photo against live selfie <span className="font-semibold text-[#D3B482]">97% match</span>
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <img src={SELFIE_PHOTO} alt="ID photo (illustration)" className="aspect-square w-full rounded-[12px] object-cover grayscale" />
                <img src={SELFIE_PHOTO} alt="Live selfie (illustration)" className="aspect-square w-full rounded-[12px] object-cover" />
              </div>
            </div>
            <div className="rounded-[16px] border border-white/[.07] bg-[#1C2421] p-4">
              <p className="text-[13px] text-[#A79F92]">Maker-checker approval</p>
              {["Amina O. (maker)", "Peter K. (checker)"].map((n) => (
                <p key={n} className="mt-3 flex items-center justify-between rounded-[12px] bg-white/[.03] p-3 text-[14px]">
                  {n} <Check className="h-4 w-4 text-[#D3B482]" aria-hidden="true" />
                </p>
              ))}
              <p className="mt-4 text-[15px] font-semibold text-[#D3B482]">2 of 2 approved</p>
              <button type="button" onClick={onStaff} className="mt-4 h-11 w-full rounded-[12px] border border-[#F2EDE4]/25 text-[14px] font-semibold">
                Open the staff console
              </button>
            </div>
          </div>
        </div>
      </Section>

      {/* 8 any phone */}
      <Section className="py-24 sm:py-36">
        <div className="grid items-center gap-12 md:grid-cols-2">
          <div>
            <H2>Works on any phone.</H2>
            <p className="mt-6 max-w-[38ch] text-[19px] leading-relaxed text-[#A79F92]">No smartphone needed. Aunt Beatrice, upcountry, can start or answer a claim by USSD and free SMS.</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6">
            <div className="w-[220px] rounded-[36px] bg-[#1C2421] p-4 ring-1 ring-white/10">
              <div className="rounded-[10px] bg-[#C9D2B4] p-3 font-mono text-[12px] leading-snug text-[#1F2618]">
                <p>*000*70# (demo code)</p>
                <p className="mt-2 font-bold">Urithi family guide</p>
                <p>1. Start a claim</p>
                <p>2. Check a claim</p>
                <p>3. Answer a family notice</p>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((k) => (
                  <span key={k} className="grid h-8 place-items-center rounded-[8px] bg-white/[.06] text-[13px] font-semibold">
                    {k}
                  </span>
                ))}
              </div>
            </div>
            <div className="max-w-[240px] rounded-[18px] rounded-bl-[4px] border border-white/[.08] bg-[#1C2421] p-4 text-[14px] leading-relaxed">
              <p className="text-[12px] text-[#A79F92]">Free SMS from Urithi</p>
              <p className="mt-1.5">Claim UR-8419 for Josephat Kamau Mwangi is verified. Reply 1 if this is fine, 2 to object. Notice ends 13 Dec.</p>
            </div>
          </div>
        </div>
      </Section>

      {/* 9 built like a bank */}
      <Section className="py-12 sm:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <H2>Built like a bank.</H2>
          <a href={`${REPO}/blob/main/labs/security/README.md`} className="text-[16px] font-semibold text-[#D3B482] underline decoration-[#B8925A]/40 underline-offset-4">
            Read the security report
          </a>
        </div>
        <div ref={bank.ref} className="mt-12 grid divide-y divide-[#B8925A]/25 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            [`${(1.2 * ease(bankP)).toFixed(1)}M`, "policy scenarios tested"],
            ["0", "double payments in 10,000 replays"],
            [`${Math.round(100 * ease(bankP))}%`, "of decisions signed"],
          ].map(([n, l]) => (
            <div key={l} className="px-0 py-8 sm:px-8 sm:first:pl-0">
              <p className="text-[72px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[104px]">{n}</p>
              <p className="mt-3 text-[16px] text-[#A79F92]">{l}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* 10 proverb */}
      <Section className="py-28 text-center sm:py-40">
        <span aria-hidden="true" className="mx-auto block h-2 w-2 rounded-full bg-[#D3B482] shadow-[0_0_30px_8px_rgba(184,146,90,.45)]" />
        <p className="mt-10 font-proverb text-[36px] italic leading-tight sm:text-[56px]" lang="sw">
          Urithi wa baba ni amani ya familia.
        </p>
        <p className="mt-4 text-[16px] text-[#A79F92]">A father’s inheritance is his family’s peace.</p>
      </Section>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/[.08] bg-[#0E0C0A] text-[#F2EDE4]">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 px-5 py-10 sm:px-8">
        <Logo />
        <nav aria-label="Footer" className="flex flex-wrap gap-6 text-[14px] text-[#A79F92]">
          <a href={REPO}>GitHub</a>
          <a href={`${REPO}/blob/main/labs/security/README.md`}>Security report</a>
          <a href={`${REPO}/tree/main/labs/family`}>Family lab</a>
          <a href={`${REPO}/blob/main/docs/INTEGRATIONS.md`}>Integrations</a>
        </nav>
        <p className="w-full text-[13px] text-[#A79F92]/80">Independent concept prototype by Sandeep Madhavarapu. Not affiliated with Safaricom or any mobile operator. All names, numbers and balances are invented; no registry, ID or payment system is contacted from this page.</p>
      </div>
    </footer>
  );
}
