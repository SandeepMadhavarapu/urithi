/* eslint-disable @next/next/no-img-element -- images are inline data: URIs bundled with the demo, so next/image adds nothing */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, Pause, Play, RotateCcw, ShieldAlert, Volume2, VolumeX } from "lucide-react";
import { sealAudit } from "@/lib/verify/audit";
import { buildStory, StoryEvent } from "@/lib/verify/story";
import { Glow, Orb } from "../ui";
import { BabaCard } from "../BabaCard";
import { SCHOOL_PHOTO, WELCOME_PHOTO } from "../photos";

type Assets = typeof import("./assets");

/* ---------- timeline ---------- */

type Beat = { chapter: string; dur: number; caption: string; sub?: string; date: string };
const BEATS: Beat[] = [
  { chapter: "The loss", dur: 5, caption: "“Baba… you were saving it for Peter’s school.”", sub: "Grace’s father left KSh 18,450 on his phone when he died.", date: "Sat 12 Oct" },
  { chapter: "The loss", dur: 4.5, caption: "“Three trips. Two days off work. Peter’s fees are due Monday.”", sub: "Today, families claim in person, with paperwork, again and again.", date: "Wed 4 Dec" },
  { chapter: "Apply", dur: 3.5, caption: "A friend sends Grace a link.", sub: "No app store, no account, no password.", date: "Fri 6 Dec" },
  { chapter: "Apply", dur: 3.5, caption: "“This time, I didn’t need a queue. Just the truth.”", date: "Fri 6 Dec" },
  { chapter: "Apply", dur: 3.5, caption: "Who are you to them?", sub: "The answer decides who else in the family must be told.", date: "Fri 6 Dec" },
  { chapter: "Apply", dur: 3, caption: "Roughly how much?", sub: "Up to KSh 30,000 can be claimed online. Larger amounts get a guided visit.", date: "Fri 6 Dec" },
  { chapter: "Verify", dur: 6, caption: "“It checked Baba’s death record with the civil registry.”", sub: "Entry number and ID must match the death register.", date: "Fri 6 Dec" },
  { chapter: "Verify", dur: 5.5, caption: "“My ID. My face.”", sub: "National ID check, live selfie, and a SIM-swap check.", date: "Fri 6 Dec" },
  { chapter: "Verify", dur: 3, caption: "One honest promise.", sub: "Making a false claim is a criminal offence.", date: "Fri 6 Dec" },
  { chapter: "Family", dur: 5, caption: "“My family got seven days to say if anything was wrong.”", sub: "Every next of kin gets an SMS.", date: "Fri 6 Dec" },
  { chapter: "Family", dur: 4.5, caption: "Aunt Beatrice, upcountry, on a basic phone.", sub: "“Ni sawa. Ni Grace.” (It’s fine. It’s Grace.)", date: "Sat 7 Dec" },
  { chapter: "Fraud", dur: 5.5, caption: "“And if anyone else tried to claim you…”", sub: "A stranger tries Baba’s money with a stolen ID and Grace’s photo.", date: "Sun 8 Dec" },
  { chapter: "Wait", dur: 4, caption: "“I could see every step, like tracking a parcel.”", sub: "Seven days pass. No objections.", date: "Fri 13 Dec" },
  { chapter: "Approve", dur: 5, caption: "Two different staff approve.", sub: "Never one person alone. Every step is hash-chained in the audit log.", date: "Fri 13 Dec" },
  { chapter: "Paid", dur: 5.5, caption: "“No queue. No folder. No begging for letters.”", sub: "Paid only to Grace’s own registered number.", date: "Fri 13 Dec" },
  { chapter: "Paid", dur: 7, caption: "“Asante, Baba. We’re okay.”", date: "Mon 16 Dec" },
];
const STARTS = BEATS.reduce<number[]>((a, b, i) => [...a, i === 0 ? 0 : a[i - 1]! + BEATS[i - 1]!.dur], []);
const TOTAL = STARTS[STARTS.length - 1]! + BEATS[BEATS.length - 1]!.dur;
const CHAPTERS = Array.from(new Set(BEATS.map((b) => b.chapter)));

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3;
const between = (p: number, a: number, b: number) => ease((p - a) / (b - a));
const typed = (s: string, p: number, a: number, b: number) => s.slice(0, Math.round(s.length * clamp((p - a) / (b - a))));

function beatAt(t: number): number {
  let i = 0;
  while (i < BEATS.length - 1 && t >= STARTS[i + 1]!) i++;
  return i;
}

/* ---------- phone building blocks ---------- */

const PW = 360;
const PH = 760;

function Finger({ x, y, at, p }: { x: number; y: number; at: number; p: number }) {
  const show = p > at - 0.18 && p < at + 0.12;
  if (!show) return null;
  const arrive = between(p, at - 0.18, at - 0.04);
  const press = p >= at - 0.02 && p < at + 0.06;
  const ripple = clamp((p - at + 0.02) / 0.12);
  return (
    <div className="pointer-events-none absolute z-30" style={{ left: `${x}%`, top: `${y}%`, transform: `translate(${(1 - arrive) * 60}px, ${(1 - arrive) * 80}px)` }}>
      {ripple > 0 && ripple < 1 && (
        <span className="absolute rounded-full border-2 border-white/80" style={{ width: 20 + ripple * 50, height: 20 + ripple * 50, left: -(10 + ripple * 25), top: -(10 + ripple * 25), opacity: 1 - ripple }} />
      )}
      <span
        className="absolute block h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-white/5 shadow-lg backdrop-blur-sm"
        style={{ transform: `translate(-50%,-50%) scale(${press ? 0.8 : 1})` }}
      />
    </div>
  );
}

function StatusBar({ time, light = false }: { time: string; light?: boolean }) {
  return (
    <div className={`flex items-center justify-between px-7 pt-3 text-[13px] font-semibold ${light ? "text-white" : "text-ug-ink"}`}>
      <span>{time}</span>
      <span className="h-6 w-24 rounded-full bg-ug-deep" aria-hidden="true" />
      <span>5G ▮▮▮</span>
    </div>
  );
}

function AppHeader() {
  return (
    <div className="flex h-11 items-center justify-between px-5 pt-1">
      <span className="w-14" />
      <span className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight text-ug-ink">
        <Orb size={16} /> Urithi
      </span>
      <span className="flex w-14 justify-end"><span className="whitespace-nowrap rounded-full border border-white/10 bg-white/[.06] px-2 py-0.5 text-[10px] font-semibold text-ug-muted"><span className="text-ug-ink">EN</span> · SW</span></span>
    </div>
  );
}

const STEP_NAMES = ["Relationship", "Balance", "Death record", "Your ID", "Declaration", "Family notice"];
function Progress({ step }: { step: number }) {
  return (
    <div className="px-5 pt-1">
      <div className="flex gap-1.5">
        {STEP_NAMES.map((n, i) => (
          <span key={n} className={`h-1 flex-1 rounded-full ${i < step ? "bg-ug-violet shadow-[0_0_8px_rgba(184,146,90,.8)]" : "bg-white/10"}`} />
        ))}
      </div>
      <p className="mt-1.5 text-[11px] font-medium text-ug-muted">
        Step {step} of 6: {STEP_NAMES[step - 1]}
      </p>
      {step >= 3 && (
        <div className="-mx-5 [&>div]:mt-2.5 [&>div]:scale-[.97]">
          <BabaCard name="Josephat K. Mwangi" amount="KSh 18,450" done={[step >= 4, step >= 5, false, false]} current={step <= 3 ? 0 : step === 4 ? 1 : 2} />
        </div>
      )}
    </div>
  );
}

function Option({ title, sub, on }: { title: string; sub: string; on: boolean }) {
  return (
    <div className={`flex items-center justify-between rounded-[14px] px-4 py-3 ${on ? "border border-ug-violet bg-ug-violet/[.14] text-ug-ink shadow-[0_0_0_1px_#B8925A]" : "border border-white/10 bg-white/[.045] text-ug-ink"}`}>
      <span>
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className={`block text-[12px] ${on ? "text-ug-muted" : "text-ug-muted"}`}>{sub}</span>
      </span>
      {on && (
        <span className="grid h-6 w-6 place-items-center rounded-full bg-ug-turmeric text-ug-cotton">
          <Check className="h-3.5 w-3.5" />
        </span>
      )}
    </div>
  );
}

function Btn({ children, dim = false, pressed = false }: { children: ReactNode; dim?: boolean; pressed?: boolean }) {
  return (
    <div className={`grid h-12 place-items-center rounded-[14px] bg-[#F2EDE4] text-[15px] font-semibold text-[#0E0C0A] shadow-[0_6px_18px_rgba(0,0,0,.35)] transition ${dim ? "opacity-40" : ""} ${pressed ? "scale-95 brightness-90" : ""}`}>
      {children}
    </div>
  );
}

function Tick({ on, children }: { on: number; children: string }) {
  return (
    <div className="flex items-center gap-2 text-[14px]" style={{ opacity: 0.35 + 0.65 * on }}>
      <span className="grid h-6 w-6 place-items-center rounded-full" style={{ background: on > 0.5 ? "#B8925A" : "rgba(255,255,255,.1)", color: "#0C0A24" }}>
        {on > 0.5 && <Check className="h-3.5 w-3.5" />}
      </span>
      {children}
    </div>
  );
}

function TrackerScreen({ notice, approvals, paid, kinOk, day }: { notice: "sent" | "running" | "done"; approvals: number; paid: boolean; kinOk: boolean; day: number }) {
  const rows: { t: string; s: string; state: "done" | "now" | "todo" }[] = [
    { t: "Submitted", s: "6 Dec 2026, 10:19", state: "done" },
    { t: "Records verified", s: "Death record and ID matched", state: "done" },
    { t: "Family notice", s: notice === "done" ? "Ended 13 Dec · no objections" : `Day ${day} of 7 · ends 13 Dec`, state: notice === "done" ? "done" : "now" },
    { t: "Final review", s: `${approvals} of 2 staff approvals`, state: approvals >= 2 ? "done" : notice === "done" ? "now" : "todo" },
    { t: "Paid", s: paid ? "KSh 13,950 · receipt SBX8419K2Q · Peter’s KSh 4,500 held" : "To 07•• ••• 412 only", state: paid ? "done" : approvals >= 2 ? "now" : "todo" },
  ];
  return (
    <div className="px-5 pt-5">
      <h3 className="text-[22px] font-bold leading-tight">{paid ? "Paid. We hope this helps your family." : "Your claim is moving calmly"}</h3>
      <p className="mt-1 text-[12px] text-ug-muted">Claim UR-8419 · for Josephat Kamau Mwangi</p>
      <ol className="mt-5 space-y-4">
        {rows.map((r) => (
          <li key={r.t} className="flex gap-3">
            <span
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full"
              style={{ background: r.state === "done" ? "#B8925A" : r.state === "now" ? "#B8925A" : "rgba(255,255,255,.12)", boxShadow: r.state === "now" ? "0 0 18px rgba(184,146,90,.8)" : undefined }}
            >
              {r.state === "done" && <Check className="h-4 w-4" />}
            </span>
            <span>
              <span className="block text-[15px] font-semibold">{r.t}</span>
              <span className="block text-[12px] text-ug-muted">{r.s}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-5 rounded-[14px] bg-white/[.045] border border-white/10 p-3 text-[13px]">
        <p className="mb-1.5 text-[11px] font-semibold text-ug-muted">Family notified by SMS</p>
        <p className="flex justify-between">
          Beatrice Mwangi (Aunt) <span className={kinOk ? "text-ug-leaf" : "text-ug-muted"}>{kinOk ? "Confirmed ✓" : "Waiting"}</span>
        </p>
        <p className="mt-1 flex justify-between">
          Samuel Kamau (Uncle) <span className="text-ug-muted">{notice === "done" ? "No reply" : "Waiting"}</span>
        </p>
      </div>
    </div>
  );
}

function Screen({ beat, p, a }: { beat: number; p: number; a: Assets | null }) {
  switch (beat) {
    case 0:
      return (
        <div className="absolute inset-0">
          {a && <img src={a.baba} alt="Lock-screen photo of Baba laughing with Peter (illustration)" className="absolute inset-0 h-full w-full object-cover object-[60%_50%] opacity-60" />}
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/10 to-black/70" />
          <div className="relative">
            <StatusBar time="21:42" light />
            <p className="mt-10 text-center text-[64px] font-light leading-none text-white">21:42</p>
            <p className="text-center text-sm text-ug-muted">Saturday, 12 October</p>
            <div className="mx-4 mt-16 rounded-[14px] border border-white/10 bg-[#1C2421]/90 p-3 text-ug-ink shadow-xl backdrop-blur" style={{ opacity: between(p, 0.1, 0.25), transform: `translateY(${(1 - between(p, 0.1, 0.25)) * -20}px)` }}>
              <p className="flex justify-between text-[11px] font-semibold text-ug-muted">
                <span>MESSAGES · Baba ❤️</span>
                <span>12 Oct</span>
              </p>
              <p className="mt-1 text-[14px]">Nimekutumia kitu kidogo. Hii ni ya Peter’s school. Usiguze! 😄</p>
            </div>
            <div className="mx-4 mt-3 rounded-[14px] border border-white/10 bg-[#1C2421]/90 p-3 text-ug-ink shadow-xl backdrop-blur" style={{ opacity: between(p, 0.55, 0.7) }}>
              <p className="text-[11px] font-semibold text-ug-muted">MOBILE MONEY · 16 Oct</p>
              <p className="mt-1 text-[14px]">This account has been closed. Next of kin may claim the balance at a shop.</p>
            </div>
          </div>
        </div>
      );
    case 1: {
      const items = ["Visit 1 (16 Oct): need death certificate ✗", "Visit 2 (2 Nov): need chief’s letter ✗", "Visit 3 (20 Nov): need affidavit ✗", "Peter’s fees due Monday 💔"];
      return (
        <div className="absolute inset-0 bg-[#141A17] text-ug-ink">
          <StatusBar time="18:05" light={false} />
          <p className="px-6 pt-6 text-xs font-semibold text-ug-gold">Notes</p>
          <h3 className="px-6 text-[24px] font-bold">Claim for Baba</h3>
          <ul className="mt-4 space-y-3 px-6 text-[15px]">
            {items.map((s, i) => (
              <li key={s} className={i === 3 ? "font-semibold text-ug-kanga" : ""}>
                {typed(s, p, 0.05 + i * 0.22, 0.22 + i * 0.22)}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 2: {
      const apps = [
        ["Phone", "#34c759"],
        ["Messages", "#30b0c7"],
        ["Camera", "#8e8e93"],
        ["Photos", "#ff9f0a"],
        ["Maps", "#5ac8fa"],
        ["Clock", "#1c1c1e"],
        ["Notes", "#ffd60a"],
        ["Urithi", "orb"],
      ];
      const open = between(p, 0.7, 0.95);
      return (
        <div className="absolute inset-0 bg-gradient-to-b from-[#2b2419] to-[#0e0c0a]">
          <StatusBar time="10:12" light />
          <div className="grid grid-cols-4 gap-y-6 px-6 pt-10">
            {apps.map(([n, c]) => (
              <div key={n} className="flex flex-col items-center gap-1">
                <span className="grid h-14 w-14 place-items-center rounded-[14px]" style={{ background: c === "orb" ? "#16213a" : c, boxShadow: c === "orb" ? "0 0 0 2px #B8925A" : undefined }}>
                  {c === "orb" && <Orb size={30} />}
                </span>
                <span className="text-[11px] text-white">{n}</span>
              </div>
            ))}
          </div>
          <div className="absolute left-4 right-4 top-[45%] rounded-[14px] border border-white/10 bg-[#1C2421]/90 p-3 text-ug-ink" style={{ opacity: between(p, 0.05, 0.2) * (1 - open) }}>
            <p className="text-[11px] font-semibold text-ug-muted">MESSAGES · Wanjiru</p>
            <p className="text-[13px]">Pole sana. Try this, my cousin used it for her mum’s M-PESA: urithi.app</p>
          </div>
          <Finger x={84} y={33} at={0.62} p={p} />
          {open > 0 && (
            <div className="absolute inset-0 grid place-items-center bg-ug-cotton" style={{ opacity: open, clipPath: `circle(${open * 120}% at 84% 33%)` }}>
              <Orb size={80} />
            </div>
          )}
        </div>
      );
    }
    case 3:
      return (
        <div className="absolute inset-0 flex flex-col">
          <div className="absolute inset-x-0 top-0 h-[330px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">
            <img src={WELCOME_PHOTO} alt="" className="h-full w-full object-cover object-[60%_30%]" style={{ transform: `scale(${1.06 - 0.06 * p})` }} />
            <div className="absolute inset-0 bg-gradient-to-b from-ug-cotton/60 to-transparent to-30%" />
          </div>
          <div className="relative"><StatusBar time="10:12" /></div>
          <div className="relative h-[270px]" />
          <h3 className="relative px-5 text-[34px] font-semibold leading-none tracking-tight">Urithi</h3>
          <p className="relative px-5 pt-3 text-[16px] leading-snug text-ug-ink/90">We’re sorry for your loss. We’ll help you claim what they left behind, safely.</p>
          <p className="relative px-5 pt-3 text-[13px] text-ug-muted">Apply in about 15 minutes. Paid in about 7 days, after your family has been told.</p>
          <div className="mt-auto px-5 pb-16">
            <Btn pressed={p > 0.74 && p < 0.84}>Start my claim →</Btn>
          </div>
          <Finger x={50} y={87} at={0.78} p={p} />
        </div>
      );
    case 4: {
      const child = p > 0.45;
      return (
        <div className="absolute inset-0 flex flex-col">
          <StatusBar time="10:13" />
          <AppHeader />
          <Progress step={1} />
          <h3 className="px-5 pt-4 text-[21px] font-bold">Who are you to them?</h3>
          <div className="space-y-2.5 px-5 pt-3">
            <Option title="Spouse" sub="Husband or wife" on={false} />
            <Option title="Child" sub="Adult son or daughter (18+)" on={child} />
            <Option title="Parent" sub="Mother or father" on={false} />
            <Option title="Sibling" sub="Brother or sister" on={false} />
          </div>
          <div className="mt-auto px-5 pb-16">
            <Btn dim={!child} pressed={p > 0.82 && p < 0.9}>Continue as Child</Btn>
          </div>
          <Finger x={50} y={42} at={0.42} p={p} />
          <Finger x={50} y={87} at={0.85} p={p} />
        </div>
      );
    }
    case 5: {
      const on = p > 0.4;
      return (
        <div className="absolute inset-0 flex flex-col">
          <StatusBar time="10:13" />
          <AppHeader />
          <Progress step={2} />
          <h3 className="px-5 pt-4 text-[21px] font-bold leading-tight">Roughly how much was in his wallet?</h3>
          <div className="space-y-2.5 px-5 pt-3">
            <Option title="Up to KSh 30,000" sub="Eligible for an online claim" on={on} />
            <Option title="KSh 30,000 – 200,000" sub="Guided Help Point visit" on={false} />
            <Option title="Not sure" sub="We’ll check safely for you" on={false} />
          </div>
          <div className="mt-auto px-5 pb-16">
            <Btn dim={!on} pressed={p > 0.8 && p < 0.9}>Continue</Btn>
          </div>
          <Finger x={50} y={36} at={0.37} p={p} />
          <Finger x={50} y={87} at={0.84} p={p} />
        </div>
      );
    }
    case 6:
      return (
        <div className="absolute inset-0 flex flex-col">
          <StatusBar time="10:14" />
          <AppHeader />
          <Progress step={3} />
          <h3 className="px-5 pt-4 text-[21px] font-bold">Confirm the death record</h3>
          <div className="space-y-3 px-5 pt-3">
            <div>
              <p className="mb-1 text-[12px] font-semibold text-ug-muted">Death certificate entry number</p>
              <div className="h-11 rounded-xl border border-white/10 bg-white/[.045] border border-white/10 px-3 py-2.5 font-mono text-[15px]">{typed("DR 0849 1204", p, 0.03, 0.22)}</div>
            </div>
            <div>
              <p className="mb-1 text-[12px] font-semibold text-ug-muted">His national ID number</p>
              <div className="h-11 rounded-xl border border-white/10 bg-white/[.045] border border-white/10 px-3 py-2.5 font-mono text-[15px]">{typed("21489834", p, 0.25, 0.38)}</div>
            </div>
            <div className="grid h-11 place-items-center rounded-full border border-ug-indigo/40 text-[14px] font-semibold" style={{ background: p > 0.42 && p < 0.5 ? "#E4E0EE" : undefined }}>
              Check with the civil registry
            </div>
            <div className="space-y-2 pt-1">
              <Tick on={between(p, 0.5, 0.56)}>Record found in the death register</Tick>
              <Tick on={between(p, 0.6, 0.66)}>Name matches the ID</Tick>
              <Tick on={between(p, 0.7, 0.76)}>Date of death confirmed</Tick>
            </div>
            <div className="flex items-center gap-3 rounded-[14px] bg-uv-sand p-3 text-uv-navy" style={{ opacity: between(p, 0.8, 0.9), transform: `translateY(${(1 - between(p, 0.8, 0.9)) * 12}px)` }}>
              <span className="grid h-10 w-10 place-items-center rounded-full bg-ug-violet/30 font-semibold text-ug-ink ring-1 ring-ug-turmeric/50">JK</span>
              <span>
                <span className="block font-semibold">Josephat Kamau Mwangi</span>
                <span className="block text-[12px] text-ug-muted">Passed on 14 Oct 2026</span>
              </span>
            </div>
          </div>
          <Finger x={50} y={60} at={0.46} p={p} />
        </div>
      );
    case 7: {
      const ring = between(p, 0.25, 0.75);
      const done = p > 0.76;
      return (
        <div className="absolute inset-0 flex flex-col">
          <StatusBar time="10:15" />
          <AppHeader />
          <Progress step={4} />
          <h3 className="px-5 pt-4 text-[21px] font-bold">Let’s confirm it’s you</h3>
          <div className="mx-5 mt-3 h-11 rounded-xl border border-white/10 bg-white/[.045] border border-white/10 px-3 py-2.5 font-mono text-[15px]">{typed("28910455", p, 0.02, 0.18)}</div>
          <div className="relative mx-auto mt-6 h-56 w-56">
            <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
              <circle cx="50" cy="50" r="46" fill="none" stroke="#E4E0EE" strokeWidth="4" />
              <circle cx="50" cy="50" r="46" fill="none" stroke={done ? "#B8925A" : "#B8925A"} strokeWidth="4" strokeDasharray={`${ring * 289} 289`} strokeLinecap="round" />
            </svg>
            <div className="absolute inset-3 overflow-hidden rounded-full bg-white/[.045] border border-white/10">
              {a && <img src={a.face} alt="Grace’s selfie (illustration)" className="h-full w-full object-cover" style={{ opacity: between(p, 0.18, 0.3) }} />}
              {!done && p > 0.25 && <div className="absolute left-0 right-0 h-1 bg-ug-turmeric/80 shadow-[0_0_14px_#B8925A]" style={{ top: `${((p * 6) % 1) * 100}%` }} />}
            </div>
          </div>
          <p className="mt-3 text-center text-[14px] text-ug-muted">{done ? "" : p > 0.25 ? "Look at the light and blink…" : "Opening camera…"}</p>
          {done && (
            <div className="mx-auto -mt-2 rounded-full bg-uv-sand px-4 py-1.5 text-[14px] font-semibold text-ug-leaf">✓ It’s really you · 97% match</div>
          )}
          <div className="mx-5 mt-3 space-y-1.5">
            <Tick on={between(p, 0.8, 0.86)}>ID found in the national register</Tick>
            <Tick on={between(p, 0.86, 0.92)}>No recent SIM swap</Tick>
          </div>
        </div>
      );
    }
    case 8: {
      const on = p > 0.4;
      return (
        <div className="absolute inset-0 flex flex-col">
          <StatusBar time="10:17" />
          <AppHeader />
          <Progress step={5} />
          <h3 className="px-5 pt-4 text-[21px] font-bold leading-tight">One final promise before you submit</h3>
          <div className="mx-5 mt-4 flex gap-3 rounded-[14px] bg-uv-sand p-4 text-uv-navy">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md" style={{ background: on ? "#B8925A" : "rgba(255,255,255,.18)", color: "#0C0A24" }}>
              {on && <Check className="h-4 w-4 text-white" />}
            </span>
            <span className="text-[14px] font-semibold">I confirm I am entitled to claim and the information I gave is true.</span>
          </div>
          <p className="mx-5 mt-3 rounded-[14px] bg-ug-kanga/10 p-3 text-[13px] text-ug-kanga">Making a false claim, or pretending to be someone else, is a criminal offence.</p>
          <div className="mt-auto px-5 pb-16">
            <Btn dim={!on} pressed={p > 0.8 && p < 0.9}>Continue</Btn>
          </div>
          <Finger x={16} y={34} at={0.37} p={p} />
          <Finger x={50} y={87} at={0.84} p={p} />
        </div>
      );
    }
    case 9: {
      const sent = p > 0.38;
      const fly = between(p, 0.38, 0.7);
      if (p > 0.72) return (
        <div className="absolute inset-0">
          <StatusBar time="10:19" />
          <AppHeader />
          <TrackerScreen notice="sent" approvals={0} paid={false} kinOk={false} day={1} />
        </div>
      );
      return (
        <div className="absolute inset-0 flex flex-col">
          <StatusBar time="10:18" />
          <AppHeader />
          <Progress step={6} />
          <h3 className="px-5 pt-4 text-[21px] font-bold">Let other family members know</h3>
          <p className="flex items-center gap-3 px-5 pt-3 text-[13px] text-ug-muted">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-4 border-ug-turmeric font-bold text-ug-ink">7d</span>
            They get a calm SMS and 7 days to say if anything is wrong.
          </p>
          {["Beatrice Mwangi · Aunt", "Samuel Kamau · Uncle"].map((n) => (
            <div key={n} className="mx-5 mt-3 rounded-[14px] border border-white/10 bg-white/[.05] p-3 text-[14px] font-semibold text-ug-ink">
              {n}
              {sent && <span className="float-right text-ug-gold">SMS sent ✓</span>}
            </div>
          ))}
          {sent && fly < 1 && (
            <span className="absolute text-3xl" style={{ left: `${45 + fly * 60}%`, top: `${70 - fly * 50}%`, opacity: 1 - fly, transform: `rotate(-20deg) scale(${1 + fly})` }}>
              ✉️
            </span>
          )}
          <div className="mt-auto px-5 pb-16">
            <Btn pressed={p > 0.32 && p < 0.4}>Send family notice & submit</Btn>
          </div>
          <Finger x={50} y={87} at={0.35} p={p} />
        </div>
      );
    }
    case 10:
    case 11:
      return (
        <div className="absolute inset-0">
          <StatusBar time={beat === 10 ? "08:02" : "14:40"} />
          <AppHeader />
          <TrackerScreen notice="running" approvals={0} paid={false} kinOk={beat === 11 || p > 0.62} day={beat === 10 ? 2 : 3} />
        </div>
      );
    case 12: {
      const day = Math.min(7, 3 + Math.floor(p * 5));
      const done = p > 0.82;
      return (
        <div className="absolute inset-0">
          <StatusBar time="09:00" />
          <AppHeader />
          <TrackerScreen notice={done ? "done" : "running"} approvals={0} paid={false} kinOk day={day} />
          <div className="absolute right-6 top-[190px] grid h-16 w-14 place-items-center rounded-xl bg-white/[.045] text-ug-ink shadow-xl" style={{ transform: `rotateX(${(p * 5 % 1) * 30}deg)` }}>
            <span className="text-[10px] font-bold text-ug-kanga">DEC</span>
            <span className="-mt-2 text-2xl font-bold">{6 + day}</span>
          </div>
        </div>
      );
    }
    case 13: {
      const n = p > 0.62 ? 2 : p > 0.3 ? 1 : 0;
      return (
        <div className="absolute inset-0">
          <StatusBar time="12:10" />
          <AppHeader />
          <TrackerScreen notice="done" approvals={n} paid={false} kinOk day={7} />
        </div>
      );
    }
    default: {
      const banner = between(p, beat === 14 ? 0.05 : 0, beat === 14 ? 0.18 : 0.01);
      const hero = beat === 15 ? 1 : between(p, 0.3, 0.45);
      return (
        <div className="absolute inset-0">
          <StatusBar time="13:12" />
          <AppHeader />
          <TrackerScreen notice="done" approvals={2} paid kinOk day={7} />
          {hero > 0 && <PayoutHero k={hero} p={beat === 15 ? 1 : between(p, 0.35, 0.8)} />}
          <div className="absolute left-3 right-3 top-9 rounded-[14px] border border-white/10 bg-[#1C2421]/90 p-3 text-ug-ink shadow-2xl" style={{ opacity: banner, transform: `translateY(${(1 - banner) * -40}px)` }}>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ug-muted">
              <Orb size={14} /> URITHI · now
            </p>
            <p className="text-[14px] font-semibold">KSh 13,950 sent to your registered number 07•• ••• 412.</p>
            <p className="text-[12px] text-ug-muted">Peter’s KSh 4,500 is held safely for him.</p>
          </div>
          {beat === 14 &&
            Array.from({ length: 18 }, (_, i) => {
              const st = 0.15 + ((i * 37) % 100) / 300;
              const lt = clamp((p - st) / 0.5);
              if (lt <= 0 || lt >= 1) return null;
              return (
                <span key={i} className="absolute h-3 w-3 rounded-full bg-ug-turmeric shadow-[0_0_12px_#B8925A]" style={{ left: `${10 + ((i * 53) % 80)}%`, top: `${85 - lt * 70}%`, opacity: 1 - lt }} />
              );
            })}
        </div>
      );
    }
  }
}

/* ---------- side actors ---------- */

function ActorCard({ beat, p, a, fraudInfo }: { beat: number; p: number; a: Assets | null; fraudInfo: { duplicateOf?: string } }) {
  if (beat === 10) {
    const pressed = p > 0.45;
    return (
      <div className="overflow-hidden rounded-[16px] bg-ug-deep ring-1 ring-white/10">
        {a && <img src={a.aunt} alt="Aunt Beatrice reading her phone at a farmhouse (illustration)" className="h-40 w-full object-cover" />}
        <div className="flex gap-4 p-4">
          <div className="w-32 shrink-0 rounded-2xl bg-white/[.06] p-2">
            <div className="h-28 rounded bg-[#c9dbb8] p-1.5 font-mono text-[9px] leading-tight text-[#14260f]">
              {pressed
                ? "Asante. Your reply was recorded."
                : "URITHI: Grace Wanjiku is claiming Josephat Kamau Mwangi's balance. Reply 1 if OK, 2 to object."}
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-1">
              {["1", "2", "3"].map((k) => (
                <span key={k} className={`grid h-5 place-items-center rounded text-[10px] font-bold text-white ${k === "1" && p > 0.4 && p < 0.55 ? "bg-ug-turmeric" : "bg-slate-600"}`}>
                  {k}
                </span>
              ))}
            </div>
          </div>
          <div className="text-sm text-white/80">
            <p className="font-semibold text-white">Aunt Beatrice · Nyeri</p>
            <p className="mt-1">No smartphone needed. She replies <strong>1</strong> to confirm, or <strong>2</strong> to object and put the claim on hold.</p>
          </div>
        </div>
      </div>
    );
  }
  if (beat === 11) {
    const blocked = p > 0.42;
    return (
      <div className="overflow-hidden rounded-[16px] bg-ug-deep ring-2 ring-ug-kanga/70">
        <div className="relative">
          {a && <img src={a.fraud} alt="A stranger holding a stolen ID (illustration)" className="h-40 w-full object-cover" />}
          {blocked && (
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-6 rounded-lg border-4 border-red-500 bg-black/50 px-4 py-1 text-2xl font-black tracking-wide text-ug-kanga" style={{ transform: `translate(-50%,-50%) rotate(-6deg) scale(${1.4 - 0.4 * between(p, 0.42, 0.55)})` }}>
              BLOCKED
            </span>
          )}
        </div>
        <ul className="space-y-2 p-4 text-sm">
          {[
            ["Face already used on claim UR-8419", 0.2],
            ["SIM replaced 20 hours ago", 0.28],
            [`A claim for Josephat is already open${fraudInfo.duplicateOf ? ` (${fraudInfo.duplicateOf})` : ""}`, 0.36],
          ].map(([t, at]) => (
            <li key={t as string} className="flex gap-2 text-ug-kanga" style={{ opacity: between(p, at as number, (at as number) + 0.06) }}>
              <ShieldAlert className="h-4 w-4 shrink-0 text-ug-kanga" /> {t}
            </li>
          ))}
          <li className="pt-1 text-white/70" style={{ opacity: between(p, 0.6, 0.7) }}>
            Claim UR-8420 held. Nothing paid. Grace’s claim keeps moving.
          </li>
        </ul>
      </div>
    );
  }
  if (beat === 13) {
    const rev = [
      { n: "Amina O.", at: 0.3 },
      { n: "Peter K.", at: 0.62 },
    ];
    return (
      <div className="rounded-[20px] border border-white/10 bg-white/[.05] p-5 text-ug-ink backdrop-blur-md">
        <p className="text-xs font-semibold text-ug-muted">Urithi Review Console · claim UR-8419</p>
        <p className="mt-1 text-lg font-bold">Maker-checker decision</p>
        <div className="mt-3 space-y-2">
          {rev.map((r) => (
            <div key={r.n} className="flex items-center justify-between rounded-xl bg-white/[.045] p-3">
              <span className="font-semibold">{r.n}</span>
              <span className={p > r.at ? "font-semibold text-ug-gold" : "text-ug-muted"}>{p > r.at ? "Approved ✓" : "Reviewing…"}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-white/[.045] p-3 text-sm" style={{ opacity: between(p, 0.78, 0.88) }}>
          Payout instruction: <strong>KSh 13,950</strong> → 07•• ••• 412 only
          <span className="block text-xs tabular-nums text-ug-muted">key payout-UR-8419 · KSh 4,500 held for Peter (minor)</span>
        </p>
      </div>
    );
  }
  if (beat === 14 && a) {
    return (
      <div className="overflow-hidden rounded-[16px] bg-ug-deep ring-1 ring-white/10">
        <img src={a.hug} alt="Grace and Peter hugging, both smiling through tears (illustration)" className="w-full object-cover" />
      </div>
    );
  }
  if (beat === 15 && a) {
    return (
      <div className="overflow-hidden rounded-[16px] bg-ug-deep ring-1 ring-white/10">
        <img src={a.school} alt="Peter waving to Grace at the school gate on Monday morning (illustration)" className="w-full object-cover" />
        <p className="p-3 text-sm text-white/85">Monday morning. Peter’s fees are paid.</p>
      </div>
    );
  }
  return null;
}

/* ---------- behind-the-screen feed ---------- */

const FRAUD_SHOWN = new Set(["CLAIM_STARTED", "IDENTITY_CHECKED", "SIM_CHECKED", "PLACED_ON_HOLD"]);

const LABEL: Record<string, string> = {
  CLAIM_STARTED: "Claim opened",
  DEATH_RECORD_CHECKED: "Civil registry checked",
  IDENTITY_CHECKED: "ID + face match",
  SIM_CHECKED: "SIM-swap check",
  DECLARATION_ACCEPTED: "Declaration signed",
  FAMILY_NOTICE_SENT: "SMS to next of kin",
  KIN_CONFIRMED: "Relative confirmed",
  PLACED_ON_HOLD: "Claim held",
  NOTICE_WINDOW_CLOSED: "7-day window closed",
  APPROVED: "Staff approval",
  CLAIM_APPROVED: "Maker-checker complete",
  PAYOUT_INSTRUCTED: "Payout instructed",
  PAYOUT_CONFIRMED: "Payout confirmed",
};

function Feed({ events, beat }: { events: StoryEvent[]; beat: number }) {
  const shown = events
    .filter((e) => e.beat <= beat && (e.claimId === "UR-8419" || FRAUD_SHOWN.has(e.action)))
    .sort((x, y) => y.beat - x.beat || y.at - x.at);
  return (
    <div className="text-ug-ink">
      <div className="rounded-[20px] border border-white/10 bg-white/[.05] px-4 pb-3 pt-3 backdrop-blur-md">
        <p className="flex items-baseline justify-between border-b border-white/10 pb-2">
          <span className="text-[15px] font-semibold">Behind the screen</span>
          <span className="text-[12px] text-ug-muted">{shown.length} engine events</span>
        </p>
        <ol className="max-h-[230px] overflow-y-auto lg:max-h-[320px]" aria-live="polite">
          {shown.length === 0 && <li className="py-3 text-[13px] text-ug-muted">Nothing yet. Grace hasn’t opened Urithi.</li>}
          {shown.map((e) => {
            const fraud = e.claimId !== "UR-8419";
            const fresh = e.beat === beat;
            return (
              <li key={`${e.claimId}-${e.seq}`} className={`border-b border-dotted border-white/10 py-2 text-[13px] ${fresh ? "animate-[urFresh_1.6s_ease-out]" : ""}`}>
                <span className="flex justify-between gap-2">
                  <span className={`font-semibold ${fraud ? "text-ug-kanga" : ""}`}>
                    {fraud ? "Held: " : ""}
                    {LABEL[e.action] ?? e.action}
                  </span>
                  <span className="tabular-nums text-[12px] text-ug-muted">{e.claimId}</span>
                </span>
                <span className="block text-ug-muted">{e.detail}</span>
                {e.hash && <span className="block truncate text-[10.5px] tabular-nums text-ug-muted/70">sha-256 {e.hash.slice(0, 24)}</span>}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/* ---------- player ---------- */

export function StoryMode({ onTry, onStaff }: { onTry: () => void; onStaff: () => void }) {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState(true);
  const [started, setStarted] = useState(false);
  const [events, setEvents] = useState<StoryEvent[]>([]);
  const audio = useRef<HTMLAudioElement | null>(null);
  const last = useRef<number | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const story = useMemo(() => buildStory(), []);

  useEffect(() => {
    void import("./assets").then(setAssets);
    void (async () => {
      const g = await sealAudit(story.grace.audit);
      const f = await sealAudit(story.fraud.audit);
      const hash = new Map<string, string | undefined>([
        ...g.map((e) => [`UR-8419-${e.seq}`, e.hash] as const),
        ...f.map((e) => [`UR-8420-${e.seq}`, e.hash] as const),
      ]);
      setEvents(story.events.map((e) => ({ ...e, hash: hash.get(`${e.claimId}-${e.seq}`) })));
    })();
  }, [story]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / (PW + 24))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) {
      last.current = null;
      return;
    }
    let raf = 0;
    const tick = (ts: number) => {
      const au = audio.current;
      if (sound && au && !au.paused) {
        setT(Math.min(TOTAL, au.currentTime));
      } else {
        const dt = last.current === null ? 0 : (ts - last.current) / 1000;
        setT((x) => Math.min(TOTAL, x + dt));
      }
      last.current = ts;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, sound]);

  useEffect(() => {
    if (t >= TOTAL && playing) {
      setPlaying(false);
      audio.current?.pause();
    }
  }, [t, playing]);

  const play = useCallback(
    (from?: number) => {
      const start = from ?? (t >= TOTAL ? 0 : t);
      setT(start);
      setStarted(true);
      setPlaying(true);
      const au = audio.current;
      if (au && sound) {
        try {
          au.currentTime = start;
          void au.play().catch(() => setSound(false));
        } catch {
          setSound(false);
        }
      }
    },
    [t, sound],
  );

  const pause = () => {
    setPlaying(false);
    audio.current?.pause();
  };

  const seek = (to: number) => {
    setT(to);
    if (audio.current) {
      try {
        audio.current.currentTime = to;
      } catch {
        /* not loaded yet */
      }
    }
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    const au = audio.current;
    if (!au) return;
    if (next && playing) {
      au.currentTime = t;
      void au.play().catch(() => setSound(false));
    } else au.pause();
  };

  const beat = beatAt(t);
  const p = clamp((t - STARTS[beat]!) / BEATS[beat]!.dur);
  const b = BEATS[beat]!;
  const phoneStyle: CSSProperties = { width: PW + 24, height: PH + 24, transform: `scale(${scale})`, transformOrigin: "top left" };

  return (
    <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-[#0E0C0A] font-verify text-white">
      <Glow gold="50% 40%" violet="10% 0%" />
      {assets && <audio ref={audio} src={assets.soundtrack} preload="auto" />}
      <div className="relative p-4 sm:p-7">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_408px_minmax(0,1fr)] lg:items-start">
        {/* narrative */}
        <div className="order-1 lg:pt-10">
          <p className="flex items-baseline justify-between gap-3 text-[14px]">
            <span className="font-semibold text-ug-turmeric">
              {CHAPTERS.indexOf(b.chapter) + 1}. {b.chapter}
            </span>
            <span className="text-white/60">{b.date}</span>
          </p>
          <p key={beat} className="mt-3 animate-[urRise_.6s_ease-out] font-display text-[36px] font-semibold leading-[1.02] tracking-[-0.025em] sm:text-[46px]" style={{ textWrap: "balance" } as CSSProperties}>
            {b.caption}
          </p>
          {b.sub && <p className="mt-4 max-w-md text-[16px] leading-relaxed text-white/75">{b.sub}</p>}
          <div className="mt-8 hidden flex-wrap gap-x-4 gap-y-2 lg:flex">
            {CHAPTERS.map((c) => {
              const i = BEATS.findIndex((x) => x.chapter === c);
              const active = c === b.chapter;
              return (
                <button key={c} type="button" onClick={() => (playing ? play(STARTS[i]!) : seek(STARTS[i]!))} className={`min-h-[36px] border-b-2 text-[14px] font-semibold transition ${active ? "border-ug-turmeric text-white" : "border-transparent text-white/55 hover:text-white"}`}>
                  {CHAPTERS.indexOf(c) + 1}. {c}
                </button>
              );
            })}
          </div>
        </div>

        {/* phone */}
        <div ref={stage} className="order-2 w-full min-w-0">
          <div className="relative mx-auto" style={{ width: (PW + 24) * scale, height: (PH + 24) * scale }}>
          <div className="absolute left-0 top-0 rounded-[48px] bg-black p-3 shadow-[0_30px_80px_rgba(0,0,0,.6)]" style={phoneStyle}>
            <div className="relative h-full w-full overflow-hidden rounded-[38px] bg-ug-cotton text-ug-ink" role="img" aria-label={`Phone screen: ${b.caption}`}>
              <Screen beat={beat} p={p} a={assets} />
              {!started && (
                <button type="button" onClick={() => play(0)} className="absolute inset-0 z-40 grid place-items-center bg-[#0E0C0A]/70 text-white backdrop-blur-[2px]">
                  <span className="flex flex-col items-center gap-3">
                    <span className="grid h-20 w-20 place-items-center rounded-full bg-ug-turmeric text-ug-cotton shadow-[0_0_40px_rgba(184,146,90,.6)]">
                      <Play className="ml-1 h-9 w-9" />
                    </span>
                    <span className="font-display text-[28px] font-semibold leading-none tracking-tight">Watch Grace’s claim</span>
                    <span className="text-sm text-white/80">74 seconds, with sound</span>
                  </span>
                </button>
              )}
              {t >= TOTAL && (
                <div className="absolute inset-x-4 bottom-6 z-40 space-y-2">
                  <button type="button" onClick={onTry} className="h-12 w-full rounded-[14px] bg-[#F2EDE4] font-semibold text-[#0E0C0A]">
                    Try it yourself
                  </button>
                  <button type="button" onClick={onStaff} className="h-12 w-full rounded-[14px] border border-white/10 bg-[#1C2421] font-semibold text-ug-ink">
                    Open the staff console
                  </button>
                </div>
              )}
            </div>
          </div>
          </div>
        </div>

        {/* actors + feed */}
        <div className="order-3 space-y-4 lg:pt-10">
          <ActorCard beat={beat} p={p} a={assets} fraudInfo={{ duplicateOf: story.duplicateOf }} />
          <Feed events={events} beat={beat} />
        </div>
      </div>

      {/* controls */}
      <div className="mt-5 flex items-center gap-3">
        <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => (playing ? pause() : play())} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ug-turmeric text-ug-cotton shadow-[0_0_20px_rgba(184,146,90,.45)]">
          {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
        </button>
        <div className="relative h-1.5 flex-1 rounded-full bg-white/15">
          <div className="h-1.5 rounded-full bg-ug-turmeric shadow-[0_0_10px_#B8925A]" style={{ width: `${(t / TOTAL) * 100}%` }} />
          {CHAPTERS.map((c) => {
            const i = BEATS.findIndex((x) => x.chapter === c);
            return <span key={c} className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-white/5" style={{ left: `${(STARTS[i]! / TOTAL) * 100}%` }} aria-hidden="true" />;
          })}
          <input
            type="range"
            min={0}
            max={TOTAL}
            step={0.1}
            value={t}
            aria-label="Story position"
            onChange={(e) => (playing ? play(Number(e.target.value)) : seek(Number(e.target.value)))}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
        <span className="hidden w-16 shrink-0 text-right tabular-nums text-xs text-white/60 sm:block">
          {Math.floor(t)}s/{TOTAL}s
        </span>
        <button type="button" aria-label={sound ? "Mute" : "Unmute"} onClick={toggleSound} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10">
          {sound ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </button>
        <button type="button" aria-label="Replay" onClick={() => play(0)} className="hidden h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 sm:grid">
          <RotateCcw className="h-5 w-5" />
        </button>
      </div>
      <p className="mt-4 text-[12px] text-white/50">Illustrations and voices are AI-generated. Characters, numbers and events are fictional, played through the prototype’s real claim engine.</p>
      </div>
      <div className="relative border-t border-white/10 px-4 py-7 text-center sm:px-7">
        <p className="font-proverb text-[26px] italic leading-tight text-ug-gold sm:text-[32px]" lang="sw">
          Urithi wa baba ni amani ya familia.
        </p>
        <p className="mt-2 text-[13px] text-white/60">A father’s inheritance is his family’s peace.</p>
      </div>
    </div>
  );
}

/** The payout moment: the school gate fades in and the amount counts up in gold. */
function PayoutHero({ k, p }: { k: number; p: number }) {
  const ease = 1 - Math.pow(1 - p, 3);
  const amount = Math.round(13950 * ease);
  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-ug-cotton" style={{ opacity: k }}>
      <div className="relative h-[44%] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={SCHOOL_PHOTO} alt="" className="h-full w-full object-cover" style={{ transform: `scale(${1.08 - 0.08 * ease})` }} />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-ug-cotton" />
      </div>
      <div className="relative -mt-10 flex flex-1 flex-col px-6 pb-8">
        <p className="text-[19px] font-medium leading-snug">It’s done. Baba’s money reached his family.</p>
        <p className="mt-2 text-[52px] font-semibold leading-none tracking-tight tabular-nums text-ug-gold" style={{ textShadow: `0 0 ${30 * ease}px rgba(184,146,90,.55)` }}>
          KSh {amount.toLocaleString("en-KE")}
        </p>
        <p className="mt-1 text-[13px] text-ug-muted">sent to Grace, by family agreement</p>
        <div className="mt-3 flex items-center justify-between rounded-[14px] border border-ug-turmeric/40 bg-[#261F15] px-4 py-2.5 text-[13px]" style={{ opacity: Math.min(1, ease * 1.4) }}>
          <span>Peter’s share, protected for him</span>
          <span className="font-semibold tabular-nums text-ug-gold">KSh 4,500</span>
        </div>
        <div className="mt-3 divide-y divide-white/10 rounded-[16px] border border-white/10 bg-white/[.05] px-4 text-[13px]" style={{ opacity: Math.min(1, ease * 1.4) }}>
          {[["From", "Josephat Kamau Mwangi"], ["To", "07•• ••• 412"], ["Receipt", "SBX8419K2Q"]].map(([a, b]) => (
            <p key={a} className="flex justify-between py-2.5">
              <span className="text-ug-muted">{a}</span>
              <span className="font-semibold tabular-nums">{b}</span>
            </p>
          ))}
        </div>
        <p className="mt-5 text-center font-proverb text-[19px] italic text-ug-ink/90" style={{ opacity: Math.max(0, ease * 2 - 1) }} lang="sw">
          Urithi wa baba ni amani ya familia.
        </p>
        <p className="mt-1 text-center text-[12px] text-ug-muted" style={{ opacity: Math.max(0, ease * 2 - 1) }}>
          A father’s inheritance is his family’s peace.
        </p>
        <div className="mt-auto grid h-12 place-items-center rounded-[14px] bg-[#F2EDE4] text-[15px] font-semibold text-[#0E0C0A]" style={{ opacity: Math.max(0, ease * 2 - 1) }}>
          Done
        </div>
      </div>
    </div>
  );
}

/** Building blocks re-used by the film capture script (scripts outside the app render the same scenes frame by frame). */
export { ActorCard, Feed, PH, PW, Screen };
