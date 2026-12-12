import { SELFIE_PHOTO } from "./photos";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BadgeCheck, CheckCircle2, Fingerprint, Lock, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";
import {
  approve,
  clearSignal,
  closeNoticeWindow,
  createPayoutInstruction,
  openSignals,
  recordPayoutResult,
  retryPayout,
  riskScore,
  routeInPerson,
  STATUS_LABEL,
} from "@/lib/verify/engine";
import { verifyAudit } from "@/lib/verify/audit";
import { Claim, REQUIRED_APPROVALS, TransitionError } from "@/lib/verify/types";
import { fmtTime, ksh, mask, Pill, SimNote, STATUS_TONE } from "./ui";

const REVIEWERS = [
  { id: "staff:amina.o", name: "Amina O." },
  { id: "staff:peter.k", name: "Peter K." },
];

type Props = { claims: Claim[]; selectedId: string; onSelect: (id: string) => void; now: number; onSave: (c: Claim) => Promise<void> };

function Initials({ name, tone, photo }: { name: string; tone: string; photo?: string }) {
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt="" className={`aspect-square w-full rounded-[14px] object-cover ring-1 ring-white/10 ${tone}`} />;
  }
  return (
    <div className={`grid aspect-square w-full place-items-center rounded-[14px] text-3xl font-semibold ring-1 ring-white/10 ${tone}`}>
      {name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
    </div>
  );
}

export function Staff({ claims, selectedId, onSelect, now, onSave }: Props) {
  const queue = useMemo(
    () => [...claims].filter((c) => c.status !== "draft").sort((a, b) => riskScore(b) - riskScore(a) || b.createdAt - a.createdAt),
    [claims],
  );
  const claim = claims.find((c) => c.id === selectedId) ?? queue[0];
  const [reviewer, setReviewer] = useState(REVIEWERS[0]!.id);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [chain, setChain] = useState<{ ok: boolean; brokenAt?: number } | null>(null);
  const [tamper, setTamper] = useState(false);

  useEffect(() => {
    if (!claim) return;
    const events = tamper ? claim.audit.map((e, i) => (i === 1 ? { ...e, detail: `${e.detail} (edited)` } : e)) : claim.audit;
    void verifyAudit(events).then(setChain);
  }, [claim, tamper]);

  if (!claim) return <p>No claims yet.</p>;

  async function act(fn: () => Claim, success: string) {
    try {
      await onSave(fn());
      setToast({ tone: "ok", text: success });
    } catch (e) {
      setToast({ tone: "err", text: e instanceof TransitionError ? e.message : "Action failed." });
    }
  }

  const signals = openSignals(claim);
  const approveBlock =
    claim.status !== "in_review"
      ? `Claim is ${STATUS_LABEL[claim.status].toLowerCase()}.`
      : signals.length
        ? `Resolve ${signals.length} risk flag${signals.length > 1 ? "s" : ""} before approval.`
        : claim.approvals.some((a) => a.reviewer === reviewer)
          ? "You already approved. A second reviewer must sign off."
          : null;

  function confirmPayout(replay: boolean) {
    const p = claim!.payout!;
    const receipt = replay && p.receipt ? p.receipt : `SBX${claim!.id.slice(3)}${(now % 100000).toString(36).toUpperCase()}`;
    try {
      const r = recordPayoutResult(claim!, { idempotencyKey: p.idempotencyKey, receipt, amountCents: p.amountCents, msisdn: p.msisdn, outcome: "succeeded" }, now);
      if (r.duplicate) setToast({ tone: "ok", text: `Duplicate confirmation ${receipt} ignored — nothing paid twice.` });
      else void onSave(r.claim).then(() => setToast({ tone: "ok", text: `Provider confirmed ${receipt}. Claim marked paid.` }));
    } catch (e) {
      setToast({ tone: "err", text: e instanceof TransitionError ? e.message : "Confirmation rejected." });
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
      {/* Queue */}
      <section aria-label="Claims queue" className="rounded-[16px] border border-white/10 bg-white/[.045] p-3">
        <h3 className="px-1 pb-2 text-sm font-bold text-ug-ink">Queue ({queue.length}) · sorted by risk</h3>
        <ul className="space-y-2">
          {queue.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(c.id);
                  setTamper(false);
                  setToast(null);
                }}
                className={`w-full rounded-[12px] p-3 text-left transition ${c.id === claim.id ? "bg-ug-turmeric/[.16] text-ug-ink ring-1 ring-ug-turmeric/60 shadow-[0_0_24px_rgba(184,146,90,.25)]" : "bg-white/[.04] ring-1 ring-white/[.06] hover:bg-white/[.07]"}`}
              >
                <span className="flex items-center justify-between text-xs">
                  <span className="tabular-nums">#{c.id}</span>
                  <span className={`rounded-full px-2 py-0.5 font-bold ${riskScore(c) > 50 ? "bg-[#2A1815] text-[#F0B6AA] ring-1 ring-ug-kanga/40" : riskScore(c) > 20 ? "bg-[#261F15] text-[#E5CFA8] ring-1 ring-ug-turmeric/40" : "bg-white/[.07] text-ug-muted"}`}>
                    Risk {riskScore(c)}
                  </span>
                </span>
                <span className="mt-1 block font-semibold">{c.claimant.name}</span>
                <span className={`flex justify-between text-xs ${c.id === claim.id ? "text-white/70" : "text-ug-muted"}`}>
                  <span>{c.walletBalanceCents !== undefined ? ksh(c.walletBalanceCents) : "—"}</span>
                  <span>{STATUS_LABEL[c.status]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* Detail */}
      <section aria-label="Claim detail" className="space-y-4">
        <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="tabular-nums text-xs text-ug-muted">
                Claim #{claim.id} · submitted {claim.submittedAt ? fmtTime(claim.submittedAt) : "—"}
              </p>
              <h3 className="text-2xl font-bold text-ug-ink">{claim.claimant.name}</h3>
              <p className="text-sm text-ug-muted">
                {claim.relationship[0]!.toUpperCase() + claim.relationship.slice(1)} of {claim.deathRecord?.deceasedName} · payout to {mask(claim.claimant.msisdn)} only
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-ug-muted">Wallet balance</p>
              <p className="text-2xl font-bold">{claim.walletBalanceCents !== undefined ? ksh(claim.walletBalanceCents) : "—"}</p>
              <Pill tone={STATUS_TONE[claim.status]!}>{STATUS_LABEL[claim.status]}</Pill>
            </div>
          </div>

          <div className="mt-4 grid max-w-xs grid-cols-2 gap-3">
            <figure>
              <figcaption className="mb-1 text-xs text-ug-muted">ID photo · {claim.claimant.nationalId}</figcaption>
              <Initials name={claim.claimant.name} tone="bg-white/[.06] text-ug-ink grayscale contrast-125" photo={claim.claimant.name.startsWith("Grace") ? SELFIE_PHOTO : undefined} />
            </figure>
            <figure>
              <figcaption className="mb-1 flex justify-between text-xs text-ug-muted">
                <span>Live selfie</span>
                <span className={claim.identity && claim.identity.faceMatchScore >= 85 ? "font-semibold text-ug-gold" : "font-semibold text-ug-kanga"}>
                  {claim.identity?.faceMatchScore ?? 0}% match
                </span>
              </figcaption>
              <Initials name={claim.claimant.name} tone="bg-ug-turmeric/10 text-[#E5CFA8]" photo={claim.claimant.name.startsWith("Grace") ? SELFIE_PHOTO : undefined} />
            </figure>
          </div>
          <div className="mt-3"><SimNote>photos are illustrations or initials; registry, ID and face-match results come from demo data.</SimNote></div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
            <h4 className="mb-2 flex items-center justify-between font-bold">
              Death record check
              {claim.deathRecord?.outcome === "matched" && <Pill tone="emerald">All 3 passed</Pill>}
            </h4>
            <ul className="space-y-1.5 text-sm">
              <li>✓ Record found · entry {claim.deathRecord?.entryNo}</li>
              <li>✓ Name matches ID {claim.deathRecord?.deceasedNationalId}</li>
              <li>✓ Date of death {claim.deathRecord?.dateOfDeath}</li>
            </ul>
          </div>
          <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
            <h4 className="mb-2 font-bold">Family notice</h4>
            <ul className="space-y-1.5 text-sm">
              {claim.kin.map((k) => (
                <li key={k.id} className="flex justify-between gap-2">
                  <span>
                    {k.name} ({k.relationship})
                  </span>
                  <span className={k.response === "object" ? "font-semibold text-ug-kanga" : k.response === "ok" ? "text-ug-gold" : "text-ug-muted"}>
                    {k.response === "pending" ? "No reply" : k.response === "ok" ? "Confirmed" : "Objected"}
                  </span>
                </li>
              ))}
            </ul>
            {claim.noticeEndsAt && <p className="mt-2 text-xs text-ug-muted">Window ends {fmtTime(claim.noticeEndsAt)}</p>}
          </div>
        </div>

        <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
          <h4 className="mb-3 font-bold">Automated risk signals</h4>
          {claim.signals.length === 0 && <p className="text-sm text-ug-muted">No signals raised.</p>}
          <ul className="space-y-3">
            {claim.signals.map((s) => (
              <li key={s.id} className={`rounded-[12px] p-3 text-sm ${s.status === "triggered" ? "bg-ug-kanga/10" : "bg-ug-turmeric/10"}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex gap-2">
                    {s.status === "triggered" ? <AlertTriangle className="h-4 w-4 shrink-0 text-ug-kanga" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-ug-gold" aria-hidden="true" />}
                    <span>
                      <strong>{s.code.replaceAll("_", " ").toLowerCase()}</strong> — {s.detail}
                      {s.clearNote && <span className="block text-xs text-ug-gold">Cleared by {s.clearedBy?.replace("staff:", "")}: {s.clearNote}</span>}
                    </span>
                  </span>
                  <span className={`text-xs font-bold ${s.status === "triggered" ? "text-ug-kanga" : "text-ug-gold"}`}>{s.status === "triggered" ? "Triggered" : "Cleared"}</span>
                </div>
                {s.status === "triggered" && s.code !== "FACE_REUSED" && (
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      aria-label={`Reason for clearing ${s.code}`}
                      placeholder="Why is this safe? (e.g. customer replaced a stolen SIM at a shop with original ID)"
                      value={notes[s.id] ?? ""}
                      onChange={(e) => setNotes({ ...notes, [s.id]: e.target.value })}
                      className="h-11 min-w-0 flex-1 rounded-lg border border-red-200 bg-white/[.045] px-3 text-base"
                    />
                    <button
                      type="button"
                      onClick={() => act(() => clearSignal(claim, s.id, reviewer, notes[s.id] ?? "", now), `${s.code} cleared with a reason.`)}
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-ug-indigo bg-white/[.045] px-4 text-[14px] font-semibold text-ug-ink hover:bg-white/[.06]"
                    >
                      Mark reviewed
                    </button>
                  </div>
                )}
                {s.status === "triggered" && s.code === "FACE_REUSED" && <p className="mt-2 text-xs font-semibold text-ug-kanga">Cannot be cleared online — route to a Help Point.</p>}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Decision + audit */}
      <section aria-label="Decision and audit" className="space-y-4">
        <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
          <h4 className="font-bold">Maker-checker decision</h4>
          <p className="mb-3 text-xs text-ug-muted">Two different staff must approve before money moves.</p>
          <label className="mb-3 block text-sm">
            <span className="mb-1 block text-xs font-semibold text-ug-muted">Acting as</span>
            <select value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="h-11 w-full rounded-lg border border-white/10 bg-white/[.045] px-3 text-base">
              {REVIEWERS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.id === REVIEWERS[0]!.id ? "checker 1" : "checker 2"})
                </option>
              ))}
            </select>
          </label>
          {approveBlock && claim.status === "in_review" && (
            <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-ug-gold">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" /> {approveBlock}
            </p>
          )}
          <div className="space-y-2">
            <button type="button" disabled={Boolean(approveBlock)} onClick={() => act(() => approve(claim, reviewer, now), "Approval recorded.")} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] bg-ug-ink px-4 text-[14px] font-semibold text-ug-cotton disabled:bg-ug-line disabled:text-ug-muted w-full">
              <BadgeCheck className="h-4 w-4" aria-hidden="true" /> Approve ({claim.approvals.length}/{REQUIRED_APPROVALS})
            </button>
            {claim.status === "family_notice" && (
              <button type="button" onClick={() => act(() => closeNoticeWindow(claim, now), "Notice window closed; claim moved to review.")} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-ug-indigo bg-white/[.045] px-4 text-[14px] font-semibold text-ug-ink hover:bg-white/[.06] w-full">
                Run end-of-notice check
              </button>
            )}
            {!["paid", "payout_pending", "routed_in_person"].includes(claim.status) && (
              <button type="button" onClick={() => act(() => routeInPerson(claim, reviewer, "Staff routed the claim to a Help Point for in-person checks.", now), "Routed to a Help Point.")} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-ug-indigo bg-white/[.045] px-4 text-[14px] font-semibold text-ug-ink hover:bg-white/[.06] w-full">
                Send to Help Point
              </button>
            )}
          </div>
        </div>

        <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
          <h4 className="font-bold">Payout</h4>
          <p className="mb-3 text-xs text-ug-muted">An instruction only. “Paid” needs a matching provider confirmation.</p>
          {claim.status === "approved" && (
            <button type="button" onClick={() => act(() => createPayoutInstruction(claim, now), "Payout instruction created.")} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] bg-ug-ink px-4 text-[14px] font-semibold text-ug-cotton disabled:bg-ug-line disabled:text-ug-muted w-full">
              Create payout instruction
            </button>
          )}
          {claim.payout && (
            <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              <dt className="text-ug-muted">Key</dt>
              <dd className="tabular-nums">{claim.payout.idempotencyKey}</dd>
              <dt className="text-ug-muted">Amount</dt>
              <dd>{ksh(claim.payout.amountCents)}</dd>
              <dt className="text-ug-muted">To</dt>
              <dd>{mask(claim.payout.msisdn)}</dd>
              <dt className="text-ug-muted">Status</dt>
              <dd className="font-semibold">{claim.payout.status}{claim.payout.receipt ? ` · ${claim.payout.receipt}` : ""}</dd>
            </dl>
          )}
          {claim.status === "payout_pending" && claim.payout?.status === "pending" && (
            <button type="button" onClick={() => confirmPayout(false)} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-ug-indigo bg-white/[.045] px-4 text-[14px] font-semibold text-ug-ink hover:bg-white/[.06] w-full">
              Simulate provider confirmation
            </button>
          )}
          {claim.status === "paid" && (
            <button type="button" onClick={() => confirmPayout(true)} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-ug-indigo bg-white/[.045] px-4 text-[14px] font-semibold text-ug-ink hover:bg-white/[.06] w-full">
              Replay the same confirmation
            </button>
          )}
          {claim.payout?.status === "failed" && (
            <button type="button" onClick={() => act(() => retryPayout(claim, now), "Retry queued with the same key.")} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-ug-indigo bg-white/[.045] px-4 text-[14px] font-semibold text-ug-ink hover:bg-white/[.06] w-full">
              Retry payout
            </button>
          )}
          {!claim.payout && claim.status !== "approved" && <p className="text-sm text-ug-muted">Available after two approvals.</p>}
          <div className="mt-3"><SimNote>no money moves in this prototype; the confirmation stands in for a provider callback.</SimNote></div>
        </div>

        {toast && (
          <p role="status" className={`rounded-[12px] p-3 text-sm font-semibold ${toast.tone === "ok" ? "bg-ug-turmeric/10 text-ug-gold" : "bg-ug-kanga/10 text-ug-kanga"}`}>
            {toast.text}
          </p>
        )}

        <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
          <h4 className="mb-1 flex items-center justify-between font-bold">
            Audit trail
            {chain && (chain.ok ? <span className="flex items-center gap-1 text-xs text-ug-gold"><ShieldCheck className="h-4 w-4" aria-hidden="true" /> Chain intact</span> : <span className="flex items-center gap-1 text-xs text-ug-kanga"><ShieldAlert className="h-4 w-4" aria-hidden="true" /> Broken at #{chain.brokenAt}</span>)}
          </h4>
          <p className="mb-3 text-xs text-ug-muted">Each entry is hash-linked to the one before it.</p>
          <ol className="max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
            {[...claim.audit].reverse().map((e) => (
              <li key={e.seq} className="border-l-2 border-white/10 pl-2">
                <span className="font-semibold">{e.action.replaceAll("_", " ").toLowerCase()}</span> · {e.actor.replace("staff:", "")}
                <span className="block text-ug-muted">{fmtTime(e.at)} · {e.detail}</span>
                {e.hash && <span className="block tabular-nums text-[10px] text-ug-muted/70">{e.hash.slice(0, 16)}…</span>}
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setTamper((t) => !t)} className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-ug-ink underline">
            <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" /> {tamper ? "Undo tamper test" : "Tamper test: edit event #1 in a local copy"}
          </button>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-ug-muted">
          <UserRound className="h-3.5 w-3.5" aria-hidden="true" /> Demo reviewers. Real staff would sign in with MFA.
        </p>
      </section>
    </div>
  );
}
