"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Clapperboard, Clock, MessageSquareText, Phone, RotateCcw, ShieldCheck, Smartphone, Route } from "lucide-react";
import { loadClaims, resetDemo, saveClaim } from "@/lib/verify/store";
import { Claim } from "@/lib/verify/types";
import { FamilyFlow } from "./FamilyFlow";
import { Tracker } from "./Tracker";
import { Objection } from "./Objection";
import { Ussd } from "./Ussd";
import { Staff } from "./Staff";
import { Impact } from "./Impact";
import { Glow, KangaBand, Orb } from "./ui";
import { StoryMode } from "./story/StoryMode";

const VIEWS = [
  { id: "story", label: "Watch a claim", icon: Clapperboard },
  { id: "family", label: "Family app", icon: Smartphone },
  { id: "tracker", label: "Claim tracker", icon: Route },
  { id: "sms", label: "Relative's SMS link", icon: MessageSquareText },
  { id: "basic-phone", label: "Basic phone", icon: Phone },
  { id: "staff", label: "Staff console", icon: ShieldCheck },
  { id: "impact", label: "Impact", icon: BarChart3 },
] as const;
type View = (typeof VIEWS)[number]["id"];

const INTRO: Record<View, string> = {
  story: "Watch one real claim from start to finish on a single phone: every check, every family reply, a fraud attempt, and the payout. The feed on the side shows the engine working underneath.",
  family: "A grieving family member claims a small balance online in about 15 minutes: no queue, no folder.",
  tracker: "The family can see every step, like tracking a parcel.",
  sms: "Every next of kin gets an SMS link and 7 days to object. One objection puts the claim on hold.",
  "basic-phone": "No smartphone? Check status or reply to a family notice by USSD.",
  staff: "Two different staff must approve. Fraud flags block approval, and money only goes to the claimant's own registered number.",
  impact: "What a pilot would measure.",
};

function hashView(): View {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (VIEWS.find((v) => v.id === h)?.id ?? "story") as View;
}

export default function VerifyApp() {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [view, setView] = useState<View>("story");
  const [offsetDays, setOffsetDays] = useState(0);
  const [trackerId, setTrackerId] = useState("UR-8419");
  const [staffId, setStaffId] = useState("UR-8419");
  const [sms, setSms] = useState({ claimId: "UR-8402", kinId: "k1" });

  const now = useCallback(() => Date.now() + offsetDays * 86_400_000, [offsetDays]);

  useEffect(() => {
    void loadClaims().then(setClaims);
    setView(hashView());
    const on = () => setView(hashView());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const go = (v: View) => {
    setView(v);
    try {
      window.location.hash = v;
    } catch {
      // sandboxed frame without hash access
    }
  };

  const save = async (c: Claim) => setClaims(await saveClaim(c));

  if (!claims) return <p className="p-6 text-sm text-ug-muted">Loading the prototype…</p>;
  const tracked = claims.find((c) => c.id === trackerId) ?? claims[0]!;
  const smsClaim = claims.find((c) => c.id === sms.claimId);

  return (
    <div className="relative space-y-6 overflow-hidden rounded-[28px] bg-ug-cotton px-4 pb-10 pt-2 font-verify [&>*:not(:first-child)]:relative text-ug-ink [color-scheme:dark] sm:px-8">
      <Glow gold="85% 0%" violet="0% 0%" />
      <header className="relative">
        <div className="grid gap-5 py-7 sm:py-10 md:grid-cols-[auto_minmax(0,1fr)] md:items-end md:gap-12">
          <h2 className="flex items-center gap-3 font-display text-[40px] font-semibold leading-[.95] tracking-[-0.03em] sm:text-[56px]">
            <Orb size={36} />
            The full engine
          </h2>
          <div className="max-w-xl">
            <p className="text-[19px] font-medium leading-snug sm:text-[21px]">Claim a loved one’s mobile money from your phone, safely, without the queue.</p>
            <p className="mt-2 text-[14px] leading-relaxed text-ug-muted">
              A working prototype by a student, not affiliated with any mobile operator. Registries, IDs and payments are simulated, and everything stays in this browser.
            </p>
          </div>
        </div>
        <KangaBand />
      </header>

      <nav aria-label="Prototype views" className="relative -mx-1 flex gap-1 overflow-x-auto border-b border-white/10 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => go(v.id)}
            aria-current={view === v.id ? "page" : undefined}
            className={`relative inline-flex min-h-[48px] shrink-0 items-center gap-2 px-3 text-[14px] font-semibold transition ${
              view === v.id ? "text-ug-ink" : "text-ug-muted hover:text-ug-ink"
            }`}
          >
            <v.icon className="h-4 w-4" aria-hidden="true" />
            {v.label}
            {view === v.id && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ug-turmeric shadow-[0_0_10px_#B8925A]" aria-hidden="true" />}
          </button>
        ))}
      </nav>

      <div className={`relative flex flex-wrap items-center justify-between gap-3 ${view === "story" ? "hidden" : ""}`}>
        <p className="max-w-xl text-[15px] text-ug-muted">{INTRO[view]}</p>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-ug-muted">
            <Clock className="h-4 w-4" aria-hidden="true" /> Demo clock: {offsetDays ? `${offsetDays} days ahead` : "today"}
          </span>
          <button type="button" onClick={() => setOffsetDays((d) => d + 7)} className="min-h-[40px] rounded-[10px] border border-white/10 bg-white/[.045] px-3 font-semibold hover:bg-white/[.06]">
            Skip 7 days
          </button>
          <button
            type="button"
            onClick={async () => {
              setOffsetDays(0);
              setClaims(await resetDemo());
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-white/10 bg-white/[.045] px-3 font-semibold hover:bg-white/[.06]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset demo
          </button>
        </div>
      </div>

      {view === "story" && <StoryMode onTry={() => go("family")} onStaff={() => go("staff")} />}
      {view === "family" && (
        <FamilyFlow
          key={claims.length}
          claims={claims}
          now={now}
          onSave={save}
          onDone={(id) => {
            setTrackerId(id);
            setStaffId(id);
            go("tracker");
          }}
        />
      )}
      {view === "tracker" && (
        <div className="space-y-3">
          <label className="mx-auto block max-w-[392px] text-[13px]">
            <span className="mb-1.5 block font-medium text-ug-muted">Showing claim</span>
            <select value={tracked.id} onChange={(e) => setTrackerId(e.target.value)} className="h-12 w-full rounded-[12px] border border-white/10 bg-white/[.045] px-3 text-base">
              {claims.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} · {c.claimant.name}
                </option>
              ))}
            </select>
          </label>
          <Tracker
            claim={tracked}
            now={now()}
            onOpenSms={(kinId) => {
              setSms({ claimId: tracked.id, kinId });
              go("sms");
            }}
          />
        </div>
      )}
      {view === "sms" &&
        (smsClaim ? (
          <Objection key={`${sms.claimId}-${sms.kinId}`} claim={smsClaim} kinId={sms.kinId} now={now()} onSave={save} />
        ) : (
          <p className="text-sm">That claim no longer exists. Reset the demo.</p>
        ))}
      {view === "basic-phone" && <Ussd claims={claims} now={now()} onSave={save} />}
      {view === "staff" && <Staff claims={claims} selectedId={staffId} onSelect={setStaffId} now={now()} onSave={save} />}
      {view === "impact" && <Impact claims={claims} />}
    </div>
  );
}
