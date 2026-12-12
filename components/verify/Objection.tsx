import { useState } from "react";
import { recordKinResponse } from "@/lib/verify/engine";
import { Claim, TransitionError } from "@/lib/verify/types";
import { AppBar, fmtDate, PhoneFrame, PrimaryButton, TrustLine } from "./ui";

const RELATION: Record<string, string> = { spouse: "Spouse", child: "Child", parent: "Parent", sibling: "Sibling", other: "Relative" };

export function Objection(props: { claim: Claim; kinId: string; now: number; onSave: (c: Claim) => Promise<void> }) {
  const { claim, kinId, now } = props;
  const kin = claim.kin.find((k) => k.id === kinId);
  const [choice, setChoice] = useState<"ok" | "object" | null>(null);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!choice) return;
    setError(null);
    try {
      await props.onSave(recordKinResponse(claim, kinId, choice, reason.trim() || undefined, now));
      setMsg(choice === "ok" ? "Asante. Your reply was recorded and the claim can continue." : "Thank you. The claim is now on hold and nothing will be paid until a person has spoken to the family.");
    } catch (e) {
      setError(e instanceof TransitionError ? e.message : "Could not record your reply.");
    }
  }

  return (
    <PhoneFrame label="Relative’s objection page">
      <AppBar />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-3">
        <p className="text-[13px] text-ug-muted">Family notice{claim.noticeEndsAt ? `, open until ${fmtDate(claim.noticeEndsAt)}` : ""}</p>
        <h2 className="-mt-2 text-[24px] font-semibold leading-tight">Someone in your family started a claim</h2>
        <p className="text-[14px] leading-relaxed text-ug-muted">
          {kin ? `${kin.name}, you` : "You"} were listed as a relative of {claim.deathRecord?.deceasedName}. Does this look right to you?
        </p>
        <dl className="divide-y divide-white/10 rounded-[14px] border border-white/10 bg-white/[.045] text-[14px]">
          {[
            ["Claimant", claim.claimant.name],
            ["Relationship", RELATION[claim.relationship]],
            ["Amount", "Up to KSh 30,000"],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 px-3.5 py-3">
              <dt className="text-ug-muted">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        {msg ? (
          <p className="rounded-[14px] bg-[#DDF3E8] p-4 text-[14px] text-ug-leaf" role="status">
            {msg}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {(["ok", "object"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={choice === c}
                  onClick={() => setChoice(c)}
                  className={`min-h-[54px] rounded-[14px] border text-[15px] font-semibold transition ${
                    choice === c ? (c === "ok" ? "border-ug-leaf bg-ug-leaf text-white" : "border-ug-kanga bg-ug-kanga text-white") : "border-white/10 bg-white/[.045]"
                  }`}
                >
                  {c === "ok" ? "This is fine" : "I object"}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-ug-muted">Reason (optional)</span>
              <textarea
                value={reason}
                maxLength={280}
                onChange={(e) => setReason(e.target.value)}
                placeholder="For example: another family member is handling the estate"
                className="h-24 w-full rounded-[12px] border border-white/10 bg-white/[.045] p-3 text-base text-ug-ink placeholder:text-ug-muted/60 focus:border-ug-indigo focus:outline-none"
              />
            </label>
            {error && <p className="rounded-[12px] bg-[#FBE3E4] p-3 text-[13px] text-ug-kanga">{error}</p>}
            <div className="mt-auto">
              <PrimaryButton disabled={!choice || !kin} onClick={send}>
                Send my reply
              </PrimaryButton>
            </div>
          </>
        )}
      </div>
      <TrustLine />
    </PhoneFrame>
  );
}
