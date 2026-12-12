import { useEffect, useState } from "react";
import { Camera, Check, CircleAlert, FileText, IdCard, ScanFace, Upload, Users } from "lucide-react";
import {
  attachDeathRecord,
  attachIdentity,
  checkSimSwap,
  newClaim,
  openClaimForDeceased,
  submitClaim,
} from "@/lib/verify/engine";
import { sha256OfBytes } from "@/lib/verify/audit";
import { faceIndex } from "@/lib/verify/seed";
import {
  DEMO_CLAIMANT,
  DEMO_DEATH_RECORD,
  DEMO_SELFIES,
  identityCheck,
  lastSimChangeAt,
  lookupCitizen,
  lookupDeathRecord,
  walletBalanceFor,
} from "@/lib/verify/simulated";
import { BalanceBand, Claim, DeathRecordCheck, Relationship, TransitionError } from "@/lib/verify/types";
import { nextClaimId } from "@/lib/verify/store";
import { AppBar, PhoneFrame, PrimaryButton, SecondaryButton, SimNote, Steps, TrustLine, ksh } from "./ui";
import { BabaCard } from "./BabaCard";
import { simulatedSources } from "@/lib/integrations/identity";

const SOURCES = simulatedSources();
import { SELFIE_PHOTO, WELCOME_PHOTO } from "./photos";

const STEPS = ["Relationship", "Balance", "Death record", "Your ID", "Declaration", "Family notice"];

const RELATIONSHIPS: { id: Relationship; title: string; sub: string }[] = [
  { id: "spouse", title: "Spouse", sub: "Husband or wife" },
  { id: "child", title: "Child", sub: "Adult son or daughter (18+)" },
  { id: "parent", title: "Parent", sub: "Mother or father" },
  { id: "sibling", title: "Sibling", sub: "Brother or sister" },
  { id: "other", title: "Other", sub: "Aunt, uncle, cousin, guardian" },
];

const BANDS: { id: BalanceBand; title: string; sub: string }[] = [
  { id: "up_to_30k", title: "Up to KSh 30,000", sub: "Eligible for an online claim" },
  { id: "30k_to_200k", title: "KSh 30,000 – 200,000", sub: "Guided Help Point visit" },
  { id: "not_sure", title: "Not sure", sub: "We'll check safely for you" },
];

type Props = { claims: Claim[]; now: () => number; onSave: (c: Claim) => Promise<void>; onDone: (id: string) => void };

function Choice({ title, sub, selected, onClick }: { title: string; sub: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex min-h-[62px] w-full items-center justify-between rounded-[14px] border px-4 py-3 text-left transition ${
        selected ? "border-ug-violet bg-ug-violet/[.14] shadow-[0_0_0_1px_#6D5BD0,0_8px_28px_rgba(109,91,208,.25)]" : "border-white/10 bg-white/[.045] hover:border-white/20"
      }`}
    >
      <span>
        <span className="block text-[16px] font-semibold">{title}</span>
        <span className="block text-[14px] text-ug-muted">{sub}</span>
      </span>
      {selected && (
        <span className="grid h-6 w-6 place-items-center rounded-full bg-ug-turmeric text-ug-cotton shadow-[0_0_12px_rgba(201,165,74,.6)]">
          <Check className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}

function Field(props: { id: string; label: string; value: string; onChange: (v: string) => void; inputMode?: "numeric" | "text" }) {
  return (
    <label htmlFor={props.id} className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ug-muted">{props.label}</span>
      <input
        id={props.id}
        value={props.value}
        inputMode={props.inputMode}
        onChange={(e) => props.onChange(e.target.value)}
        className="h-[52px] w-full rounded-[14px] border border-white/10 bg-white/[.045] px-4 text-base tabular-nums text-ug-ink focus:border-ug-violet focus:outline-none focus:ring-2 focus:ring-ug-violet/30"
      />
    </label>
  );
}

function Tick({ done, children }: { done: boolean; children: string }) {
  return (
    <li className={`flex items-center gap-2 text-[14px] transition ${done ? "text-ug-ink" : "text-ug-muted/60"}`}>
      <span className={`grid h-6 w-6 place-items-center rounded-full transition ${done ? "bg-ug-turmeric text-ug-cotton shadow-[0_0_12px_rgba(201,165,74,.55)]" : "bg-white/10"}`}>
        {done && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
      </span>
      {children}
    </li>
  );
}

export function FamilyFlow({ claims, now, onSave, onDone }: Props) {
  const [step, setStep] = useState(-1);
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [band, setBand] = useState<BalanceBand | null>(null);
  const [entryNo, setEntryNo] = useState(DEMO_DEATH_RECORD.entryNo);
  const [deceasedId, setDeceasedId] = useState(DEMO_DEATH_RECORD.deceasedNationalId);
  const [record, setRecord] = useState<DeathRecordCheck | null>(null);
  const [checking, setChecking] = useState(0);
  const [claimantId, setClaimantId] = useState(DEMO_CLAIMANT.nationalId);
  const [selfie, setSelfie] = useState<{ faceHash: string; score: number; label: string } | null>(null);
  const [draft, setDraft] = useState<Claim | null>(null);
  const [declared, setDeclared] = useState(false);
  const [kin, setKin] = useState([
    { id: "k1", name: "Mercy Waweru", relationship: "Sister", msisdn: "0711222333" },
    { id: "k2", name: "Joseph Waweru", relationship: "Brother", msisdn: "0722333444" },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const existing = record?.outcome === "matched" ? openClaimForDeceased(claims, record.deceasedNationalId) : undefined;

  async function runRecordCheck() {
    setError(null);
    setRecord(null);
    setChecking(1);
    // Goes through the same adapter interface a live registry connection would use.
    const t = now();
    const answer = await SOURCES.deathRegister.verify({ entryNumber: entryNo, deceasedNationalId: deceasedId }, t);
    if (answer.status === "unavailable" || answer.status === "rejected") {
      setChecking(0);
      setError(`${answer.source.name} could not be reached. Nothing has been assumed; please try again shortly.`);
      return;
    }
    const result: DeathRecordCheck =
      answer.status === "match"
        ? { entryNo, deceasedNationalId: deceasedId, outcome: "matched", deceasedName: answer.data!.deceasedName, dateOfDeath: answer.data!.dateOfDeath, checkedAt: t }
        : lookupDeathRecord(entryNo, deceasedId, t);
    [2, 3, 4].forEach((n, i) => setTimeout(() => setChecking(n), 450 * (i + 1)));
    setTimeout(() => setRecord(result), 1400);
  }

  async function onUpload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 8_000_000) {
      setError("Please choose a photo under 8 MB.");
      return;
    }
    const hash = await sha256OfBytes(await file.arrayBuffer());
    setSelfie({ faceHash: `upload-${hash.slice(0, 16)}`, score: 91, label: file.name });
  }

  function verifyIdentity() {
    setError(null);
    const person = lookupCitizen(claimantId);
    if (!person || !selfie || !relationship || !band || !record) {
      setError(person ? "Add a selfie first." : "That ID number is not in the demo register. Try 29873310.");
      return;
    }
    const t = now();
    let c = newClaim({
      id: nextClaimId(claims),
      now: t,
      claimant: { name: person.name, nationalId: person.nationalId, msisdn: person.msisdn },
      relationship,
      balanceBand: band,
    });
    c = attachDeathRecord(c, record);
    c = attachIdentity(c, identityCheck(claimantId, selfie, t), faceIndex(claims));
    c = checkSimSwap(c, lastSimChangeAt(claimantId, t), t);
    setDraft(c);
    setStep(4);
  }

  async function submit() {
    if (!draft || !record) return;
    setBusy(true);
    setError(null);
    try {
      const c = submitClaim(draft, {
        declarationAccepted: declared,
        kin,
        walletBalanceCents: walletBalanceFor(record.deceasedNationalId),
        now: now(),
      });
      await onSave(c);
      onDone(c.id);
    } catch (e) {
      setError(e instanceof TransitionError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const back = step >= 0 ? () => setStep((x) => Math.max(-1, x - 1)) : undefined;

  let body: React.ReactNode;
  if (step === -1) {
    body = (
      <div className="flex flex-1 flex-col">
        <div className="relative -mt-[86px] h-[330px] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={WELCOME_PHOTO} alt="" className="h-full w-full object-cover object-[60%_30%] opacity-90" />
          <div className="absolute inset-0 bg-gradient-to-b from-ug-cotton/70 via-transparent to-ug-cotton" />
        </div>
        <div className="relative -mt-14 flex flex-1 flex-col px-6 pb-5">
          <h2 className="text-[40px] font-semibold leading-none tracking-tight">Urithi</h2>
          <p className="mt-3 text-[18px] leading-[1.45] text-ug-ink/90">We’re sorry for your loss. We’ll help you claim what they left behind, safely.</p>
          <ul className="mt-auto space-y-3.5 pt-6 text-[16px]">
            {[
              [FileText, "Death certificate number"],
              [IdCard, "Your national ID"],
              [Camera, "A quick selfie"],
            ].map(([Icon, label]) => {
              const I = Icon as typeof FileText;
              return (
                <li key={label as string} className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[.05]">
                    <I className="h-[18px] w-[18px] text-ug-gold" aria-hidden="true" />
                  </span>
                  {label as string}
                </li>
              );
            })}
          </ul>
          <div className="pt-6">
            <PrimaryButton onClick={() => setStep(0)}>Start my claim</PrimaryButton>
          </div>
        </div>
      </div>
    );
  } else if (step === 0) {
    body = (
      <div className="flex flex-1 flex-col gap-2.5 px-5 pb-5 pt-4">
        <h2 className="text-[27px] font-semibold leading-[1.15] tracking-tight">Who are you to them?</h2>
        <p className="mb-1 text-[16px] text-ug-muted">This tells us who else in the family should be told.</p>
        {RELATIONSHIPS.map((r) => (
          <Choice key={r.id} title={r.title} sub={r.sub} selected={relationship === r.id} onClick={() => setRelationship(r.id)} />
        ))}
        <div className="mt-auto pt-4">
          <PrimaryButton disabled={!relationship} onClick={() => setStep(1)}>
            Continue
          </PrimaryButton>
        </div>
      </div>
    );
  } else if (step === 1) {
    body = (
      <div className="flex flex-1 flex-col gap-2.5 px-5 pb-5 pt-4">
        <h2 className="text-[27px] font-semibold leading-[1.15] tracking-tight">Roughly how much was in their wallet?</h2>
        <p className="mb-1 text-[16px] text-ug-muted">A guess is fine. We read the exact balance once the records check out.</p>
        {BANDS.map((b) => (
          <Choice key={b.id} title={b.title} sub={b.sub} selected={band === b.id} onClick={() => setBand(b.id)} />
        ))}
        <div className="mt-auto pt-4">
          <PrimaryButton disabled={!band} onClick={() => setStep(2)}>
            Continue
          </PrimaryButton>
        </div>
      </div>
    );
  } else if (step === 2) {
    body = (
      <div className="flex flex-1 flex-col gap-3.5 px-5 pb-5 pt-4">
        <h2 className="text-[27px] font-semibold leading-[1.15] tracking-tight">Confirm the death record</h2>
        <Field id="entry" label="Entry number on the death certificate" value={entryNo} onChange={setEntryNo} />
        <Field id="did" label="Their national ID number" value={deceasedId} onChange={setDeceasedId} inputMode="numeric" />
        <SecondaryButton onClick={runRecordCheck} disabled={checking > 0 && !record}>
          <FileText className="mr-2 inline h-4 w-4" aria-hidden="true" />
          Check with the civil registry
        </SecondaryButton>
        {checking > 0 && (
          <ul className="space-y-2" aria-live="polite">
            <Tick done={checking >= 2}>Searching the death register</Tick>
            <Tick done={checking >= 3 && record?.outcome !== "not_found"}>Name matches the ID</Tick>
            <Tick done={checking >= 4 && record?.outcome === "matched"}>Date of death confirmed</Tick>
          </ul>
        )}
        {record && record.outcome !== "matched" && (
          <p className="flex gap-2 rounded-[12px] bg-ug-kanga/10 p-3 text-[13px] text-ug-kanga">
            <CircleAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            {record.outcome === "not_found"
              ? "That entry number isn’t in the register. Check the certificate, or visit a Help Point."
              : "The ID doesn’t match this death record, so this claim can’t continue online."}
          </p>
        )}
        {existing && (
          <p className="rounded-[12px] bg-ug-turmeric/10 p-3 text-[13px] text-[#E8CE84]">
            A claim for {record?.deceasedName} is already open ({existing.id}). Only one claim per person can be open at a time.
          </p>
        )}
        <SimNote>
          checked against: {SOURCES.deathRegister.source.name} ({SOURCES.deathRegister.source.mode}). Try entry DR 0881 2345 with ID 12650934.
        </SimNote>
        <div className="mt-auto pt-2">
          <PrimaryButton disabled={record?.outcome !== "matched" || Boolean(existing)} onClick={() => setStep(3)}>
            Yes, this is them
          </PrimaryButton>
        </div>
      </div>
    );
  } else if (step === 3) {
    body = (
      <div className="flex flex-1 flex-col gap-3.5 px-5 pb-5 pt-4">
        <h2 className="text-[27px] font-semibold leading-[1.15] tracking-tight">Now, confirm it’s you</h2>
        <Field id="cid" label="Your national ID number" value={claimantId} onChange={setClaimantId} inputMode="numeric" />
        <SelfieRing selfie={selfie} />
        <div className="grid gap-2">
          {DEMO_SELFIES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelfie({ faceHash: s.faceHash, score: s.score, label: s.label })}
              className={`min-h-[44px] rounded-[12px] border px-3.5 text-left text-[14px] ${selfie?.faceHash === s.faceHash ? "border-ug-violet bg-ug-violet/[.14] font-semibold" : "border-white/10 bg-white/[.045] hover:bg-white/[.06]"}`}
            >
              {s.label}
            </button>
          ))}
          <label className="flex min-h-[46px] cursor-pointer items-center gap-2 rounded-[12px] border border-white/10 bg-white/[.045] px-3.5 text-[14px] hover:bg-white/[.06]">
            <Upload className="h-4 w-4" aria-hidden="true" /> Upload a photo instead
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => onUpload(e.target.files?.[0])} />
          </label>
        </div>
        <SimNote>the ID register and face match are simulated. A real pilot would use a certified liveness service.</SimNote>
        <div className="mt-auto pt-2">
          <PrimaryButton disabled={!selfie} onClick={verifyIdentity}>
            Verify me
          </PrimaryButton>
        </div>
      </div>
    );
  } else if (step === 4) {
    body = (
      <div className="flex flex-1 flex-col gap-3.5 px-5 pb-5 pt-4">
        <h2 className="text-[27px] font-semibold leading-[1.15] tracking-tight">One promise before you submit</h2>
        <label className="flex cursor-pointer gap-3 rounded-[14px] border border-white/10 bg-white/[.045] p-4">
          <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#6D5BD0]" />
          <span className="text-[16px] font-medium">I am entitled to claim, and everything I’ve entered is true.</span>
        </label>
        <p className="text-[14px] leading-relaxed text-ug-muted">Making a false claim, or pretending to be someone else, is a criminal offence. This promise protects every family.</p>
        <div className="mt-auto pt-2">
          <PrimaryButton disabled={!declared} onClick={() => setStep(5)}>
            Continue
          </PrimaryButton>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-1 flex-col gap-3.5 px-5 pb-5 pt-4">
        <h2 className="text-[27px] font-semibold leading-[1.15] tracking-tight">Tell the rest of the family</h2>
        <p className="text-[16px] leading-relaxed text-ug-muted">Each person gets an SMS and has 7 days to say if something is wrong. One objection pauses the claim.</p>
        <ul className="divide-y divide-white/10 rounded-[14px] border border-white/10 bg-white/[.045]">
          {kin.map((k, i) => (
            <li key={k.id} className="flex items-center gap-3 p-3.5">
              <Users className="h-5 w-5 shrink-0 text-ug-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <input
                  aria-label={`Relative ${i + 1} name`}
                  value={k.name}
                  onChange={(e) => setKin(kin.map((x) => (x.id === k.id ? { ...x, name: e.target.value } : x)))}
                  className="w-full bg-transparent text-[15px] font-semibold focus:outline-none"
                />
                <span className="block text-[13px] text-ug-muted">
                  {k.relationship} · {k.msisdn.slice(0, 2)}•• ••• {k.msisdn.slice(-3)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {draft && draft.signals.some((s) => s.status === "triggered") && (
          <p className="rounded-[12px] bg-ug-turmeric/10 p-3 text-[13px] text-[#E8CE84]">A security check raised a flag, so a staff member will look at this claim before anything moves.</p>
        )}
        {error && <p className="rounded-[12px] bg-ug-kanga/10 p-3 text-[13px] text-ug-kanga">{error}</p>}
        <div className="mt-auto pt-2">
          <PrimaryButton disabled={busy} onClick={submit}>
            {busy ? "Sending…" : "Send the SMS and submit"}
          </PrimaryButton>
        </div>
      </div>
    );
  }

  return (
    <PhoneFrame label="Urithi family app">
      <AppBar onBack={back} brand={step >= 0} />
      {step >= 0 && <Steps step={step + 1} total={STEPS.length} name={STEPS[step]!} />}
      {step >= 0 && (
        <BabaCard
          name={record?.outcome === "matched" ? record.deceasedName! : "Your loved one"}
          amount={record?.outcome === "matched" ? ksh(walletBalanceFor(record.deceasedNationalId)) : band === "up_to_30k" ? "Up to KSh 30,000" : "Balance to confirm"}
          done={[record?.outcome === "matched", Boolean(draft), false, false]}
          current={step <= 2 ? 0 : step === 3 ? 1 : 2}
        />
      )}
      {error && step < 5 && <p className="mx-5 mt-3 rounded-[12px] bg-ug-kanga/10 p-3 text-[13px] text-ug-kanga">{error}</p>}
      {body}
      <TrustLine />
    </PhoneFrame>
  );
}

/** The selfie frame: a gold ring fills while the face is checked, then the match shows. */
function SelfieRing({ selfie }: { selfie: { score: number; label: string } | null }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    if (!selfie) {
      setP(0);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 1400);
      setP(1 - Math.pow(1 - k, 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [selfie]);
  const r = 86;
  const c = 2 * Math.PI * r;
  return (
    <div className="grid place-items-center py-1">
      <div className="relative h-[176px] w-[176px]">
        <div className="absolute inset-0 rounded-full" style={{ boxShadow: selfie ? `0 0 ${40 * p}px rgba(201,165,74,${0.45 * p})` : "none" }} />
        <svg viewBox="0 0 188 188" width="176" height="176" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="94" cy="94" r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="4" strokeDasharray={selfie ? undefined : "4 7"} />
          <circle cx="94" cy="94" r={r} fill="none" stroke="#C9A54A" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} />
        </svg>
        <div className="absolute inset-[12px] grid place-items-center overflow-hidden rounded-full bg-white/[.05]">
          {selfie ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={SELFIE_PHOTO} alt="" className="h-full w-full object-cover" />
          ) : (
            <ScanFace className="h-14 w-14 text-ug-ink/40" aria-hidden="true" />
          )}
        </div>
      </div>
      <p className="mt-3 text-[15px] text-ug-muted" aria-live="polite">
        {!selfie ? "Hold the phone at eye level" : p < 1 ? "Turn slowly to your left" : <span className="font-semibold text-ug-gold">Face captured, {selfie.score}% match</span>}
      </p>
    </div>
  );
}
