"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AkpAvatar } from "@/components/akp/AkpAvatar";
import { SUGGESTIONS, answer, type AkpReply } from "@/lib/akp/knowledge";
import { useI18n } from "@/lib/i18n";

const SEEN_KEY = "urithi.akp.tourSeen.v1";
const CONTACT = "madhavarapusandeep@gmail.com";

const TOUR = {
  en: [
    { title: "Hi, I'm AKP", body: "I'm so sorry for your loss. Let me show you how Urithi works. This takes under a minute, and you can skip any time." },
    { title: "Start here", body: "Tap 'Start a claim'. I'll ask four things: who passed away, how you're related, roughly how much was in their M-PESA, and when it was last used." },
    { title: "Get your family's plan", body: "You'll see every document you need, where to get each one, and how much time you have before the money moves to UFAA. You can print it or save it as a PDF." },
    { title: "Stay safe", body: "Never use your loved one's PIN or SIM, and never share your own. Urithi and I will never ask for a PIN, OTP or password." },
    { title: "I'm here when you need me", body: "Your answers stay on this phone. Tap my picture at the bottom of any page to ask me a question." },
  ],
  sw: [
    { title: "Habari, mimi ni AKP", body: "Pole sana kwa msiba wako. Nikuonyeshe jinsi Urithi inavyofanya kazi. Inachukua chini ya dakika moja, na unaweza kuruka wakati wowote." },
    { title: "Anza hapa", body: "Bonyeza 'Anza dai'. Nitauliza mambo manne: nani amefariki, uhusiano wenu, kiasi cha takriban kwenye M-PESA yake, na lini ilitumika mara ya mwisho." },
    { title: "Pata mpango wa familia", body: "Utaona kila hati unayohitaji, mahali pa kuipata, na muda ulio nao kabla pesa hazijaenda UFAA. Unaweza kuuchapisha au kuuhifadhi kama PDF." },
    { title: "Kuwa salama", body: "Kamwe usitumie PIN au SIM ya mpendwa wako, wala usimpe mtu yako. Urithi na mimi hatutawahi kuomba PIN, OTP au nenosiri." },
    { title: "Niko hapa ukinihitaji", body: "Majibu yako yanabaki kwenye simu hii. Bonyeza picha yangu chini ya ukurasa wowote kuniuliza swali." },
  ],
} as const;

const UI = {
  en: {
    open: "Ask AKP, your Urithi guide",
    close: "Close",
    next: "Next",
    back: "Back",
    skip: "Skip",
    start: "Start a claim",
    ask: "Ask me a question",
    tour: "Show me around",
    placeholder: "Type your question…",
    send: "Ask",
    hello: "Hi, I'm AKP. Ask me anything about claiming a loved one's M-PESA money.",
    note: "AKP is an automated guide, not a person or a lawyer. Your questions stay on this phone.",
    source: "Source",
    emailIt: "Email this question to Sandeep",
    step: (i: number, n: number) => `Step ${i} of ${n}`,
  },
  sw: {
    open: "Muulize AKP, mwongozo wako wa Urithi",
    close: "Funga",
    next: "Endelea",
    back: "Rudi",
    skip: "Ruka",
    start: "Anza dai",
    ask: "Niulize swali",
    tour: "Nionyeshe",
    placeholder: "Andika swali lako…",
    send: "Uliza",
    hello: "Habari, mimi ni AKP. Niulize lolote kuhusu kudai pesa za M-PESA za mpendwa wako.",
    note: "AKP ni mwongozo wa programu, si mtu wala wakili. Maswali yako yanabaki kwenye simu hii.",
    source: "Chanzo",
    emailIt: "Tuma swali hili kwa Sandeep",
    step: (i: number, n: number) => `Hatua ${i} kati ya ${n}`,
  },
} as const;

type Msg = { from: "me" | "akp"; text: string; reply?: AkpReply; question?: string };
type Mode = "closed" | "tour" | "chat";

export function AkpGuide() {
  const { locale } = useI18n();
  const lang = locale === "sw" ? "sw" : "en";
  const t = UI[lang];
  const steps = TOUR[lang];
  const pathname = usePathname();

  const [mode, setMode] = useState<Mode>("closed");
  const [step, setStep] = useState(0);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  // First visit on the home page: AKP introduces herself once.
  useEffect(() => {
    if (pathname !== "/") return;
    try {
      if (!window.localStorage.getItem(SEEN_KEY)) {
        const id = window.setTimeout(() => setMode("tour"), 700);
        return () => window.clearTimeout(id);
      }
    } catch {
      /* storage blocked: skip the automatic tour */
    }
  }, [pathname]);

  useEffect(() => {
    if (mode === "closed") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs]);

  function markSeen() {
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  function close() {
    if (mode === "tour") markSeen();
    setMode("closed");
    launcherRef.current?.focus();
  }

  function openChat() {
    markSeen();
    setMode("chat");
    window.setTimeout(() => inputRef.current?.focus(), 50);
  }

  function ask(question: string) {
    const q = question.trim();
    if (!q) return;
    const reply = answer(q, lang);
    setMsgs((m) => [...m, { from: "me", text: q }, { from: "akp", text: reply.text, reply, question: q }]);
    setDraft("");
  }

  const last = step === steps.length - 1;
  const current = steps[step] ?? steps[0];
  if (pathname?.startsWith("/verify")) return null; // the preview page is not for families

  return (
    <>
      {mode === "closed" && (
        <button
          ref={launcherRef}
          type="button"
          onClick={openChat}
          className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-nb-brass/60 bg-nb-ink py-1 pl-1 pr-4 text-sm font-medium text-nb-ivory shadow-lg shadow-black/40 hover:border-nb-brass-hover print:hidden"
          aria-label={t.open}
        >
          <AkpAvatar size={40} />
          <span aria-hidden="true">AKP</span>
        </button>
      )}

      {mode !== "closed" && (
        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="false"
          aria-labelledby="akp-title"
          className="fixed inset-x-2 bottom-2 z-50 flex max-h-[85svh] flex-col overflow-hidden rounded-2xl border border-nb-edge bg-nb-ink text-nb-ivory shadow-2xl shadow-black/60 outline-none sm:inset-x-auto sm:right-4 sm:w-[24rem] print:hidden"
        >
          <div className="flex items-center gap-3 border-b border-nb-line px-4 py-3">
            <AkpAvatar size={44} />
            <div className="min-w-0 flex-1">
              <p id="akp-title" className="font-display text-lg leading-tight">AKP</p>
              <p className="text-xs text-nb-sand">{lang === "sw" ? "Mwongozo wako wa Urithi" : "Your Urithi guide"}</p>
            </div>
            <button type="button" onClick={close} className="rounded-md px-2 py-1 text-sm text-nb-mist hover:text-nb-ivory" aria-label={t.close}>
              ✕
            </button>
          </div>

          {mode === "tour" && (
            <div className="space-y-4 px-4 py-4">
              <p className="text-xs text-nb-sand" aria-live="polite">{t.step(step + 1, steps.length)}</p>
              <div>
                <h2 className="font-display text-xl text-nb-ivory">{current.title}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-nb-mist">{current.body}</p>
              </div>
              <div className="flex gap-1.5" aria-hidden="true">
                {steps.map((_, i) => (
                  <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-nb-brass" : "bg-nb-line"}`} />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {step > 0 && (
                  <button type="button" className="btn-secondary" onClick={() => setStep(step - 1)}>
                    {t.back}
                  </button>
                )}
                {!last && (
                  <button type="button" className="btn-primary" onClick={() => setStep(step + 1)}>
                    {t.next}
                  </button>
                )}
                {last && (
                  <>
                    <Link href="/start" className="btn-primary" onClick={() => { markSeen(); setMode("closed"); }}>
                      {t.start}
                    </Link>
                    <button type="button" className="btn-secondary" onClick={openChat}>
                      {t.ask}
                    </button>
                  </>
                )}
                {!last && (
                  <button type="button" onClick={close} className="ml-auto text-sm text-nb-sand underline hover:text-nb-ivory">
                    {t.skip}
                  </button>
                )}
              </div>
            </div>
          )}

          {mode === "chat" && (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
                <Bubble from="akp">{t.hello}</Bubble>
                {msgs.map((m, i) => (
                  <Bubble key={i} from={m.from}>
                    {m.text}
                    {m.reply?.link && (
                      <Link href={m.reply.link.href} onClick={() => setMode("closed")} className="mt-2 block font-semibold text-nb-brass-text underline">
                        {m.reply.link.label}
                      </Link>
                    )}
                    {m.reply?.source && (
                      <a href={m.reply.source} target="_blank" rel="noopener noreferrer" className="mt-1 block text-xs text-nb-sand underline">
                        {t.source}: {new URL(m.reply.source).hostname.replace(/^www\./, "")}
                      </a>
                    )}
                    {m.reply && m.reply.entryId === null && m.question && (
                      <a
                        href={`mailto:${CONTACT}?subject=${encodeURIComponent("Question for AKP")}&body=${encodeURIComponent(m.question)}`}
                        className="mt-2 block font-semibold text-nb-brass-text underline"
                      >
                        {t.emailIt}
                      </a>
                    )}
                  </Bubble>
                ))}
                {msgs.length === 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {SUGGESTIONS[lang].map((s) => (
                      <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-nb-edge px-3 py-1.5 text-sm text-nb-mist hover:border-nb-brass hover:text-nb-ivory">
                        {s}
                      </button>
                    ))}
                    <button type="button" onClick={() => { setStep(0); setMode("tour"); }} className="rounded-full border border-nb-brass/50 px-3 py-1.5 text-sm text-nb-brass-text hover:border-nb-brass">
                      {t.tour}
                    </button>
                  </div>
                )}
                <div ref={endRef} />
              </div>
              <form
                className="flex gap-2 border-t border-nb-line px-3 py-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(draft);
                }}
              >
                <label htmlFor="akp-input" className="sr-only">{t.placeholder}</label>
                <input
                  id="akp-input"
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t.placeholder}
                  autoComplete="off"
                  maxLength={300}
                  className="min-w-0 flex-1 rounded-lg border border-nb-edge bg-nb-night px-3 py-2 text-[16px] text-nb-ivory placeholder:text-nb-sand focus:border-nb-brass"
                />
                <button type="submit" className="btn-primary px-4">{t.send}</button>
              </form>
              <p className="px-4 pb-3 text-[11px] leading-snug text-nb-sand">{t.note}</p>
            </>
          )}
        </div>
      )}
    </>
  );
}

function Bubble({ from, children }: { from: "me" | "akp"; children: React.ReactNode }) {
  return (
    <div className={`flex ${from === "me" ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed ${
          from === "me" ? "rounded-br-sm bg-nb-brass-bg text-nb-brass-text" : "rounded-bl-sm bg-nb-forest text-nb-ivory"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
