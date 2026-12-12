import { Check, MessageSquareText } from "lucide-react";
import { openSignals } from "@/lib/verify/engine";
import { Claim, REQUIRED_APPROVALS } from "@/lib/verify/types";
import { AppBar, fmtDate, ksh, mask, PhoneFrame, TrustLine } from "./ui";

type Step = { title: string; sub: string; state: "done" | "current" | "todo" | "alert" };

function steps(c: Claim, now: number): Step[] {
  const held = c.status === "on_hold";
  const afterNotice = ["in_review", "approved", "payout_pending", "paid"].includes(c.status);
  const daysLeft = c.noticeEndsAt ? Math.max(0, Math.ceil((c.noticeEndsAt - now) / 86_400_000)) : 0;
  const objections = c.kin.filter((k) => k.response === "object").length;
  return [
    { title: "Submitted", sub: c.submittedAt ? fmtDate(c.submittedAt) : "Not yet", state: c.submittedAt ? "done" : "current" },
    { title: "Records verified", sub: "Death record and ID matched", state: c.deathRecord?.outcome === "matched" && c.identity?.idMatched ? "done" : "todo" },
    {
      title: "Family notice",
      sub: afterNotice
        ? `Ended ${c.noticeEndsAt ? fmtDate(c.noticeEndsAt) : ""} · no objections`
        : objections
          ? `${objections} objection — a person will call you`
          : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left · ends ${c.noticeEndsAt ? fmtDate(c.noticeEndsAt) : ""}`,
      state: afterNotice ? "done" : held ? "alert" : "current",
    },
    {
      title: "Final review",
      sub: `${c.approvals.length} of ${REQUIRED_APPROVALS} staff approvals`,
      state: ["approved", "payout_pending", "paid"].includes(c.status) ? "done" : c.status === "in_review" ? "current" : "todo",
    },
    {
      title: "Paid",
      sub: c.status === "paid" ? `${ksh(c.payout!.amountCents)} · receipt ${c.payout!.receipt}` : `To ${mask(c.claimant.msisdn)} only`,
      state: c.status === "paid" ? "done" : c.status === "payout_pending" ? "current" : "todo",
    },
  ];
}

export function Tracker({ claim, now, onOpenSms }: { claim: Claim; now: number; onOpenSms: (kinId: string) => void }) {
  const routed = claim.status === "routed_in_person";
  const held = claim.status === "on_hold";
  return (
    <PhoneFrame label="Claim tracker">
      <AppBar />
      <div className="flex flex-1 flex-col gap-5 px-5 pb-5 pt-3">
        <div>
          <p className="text-[13px] text-ug-muted">
            Claim {claim.id} for {claim.deathRecord?.deceasedName ?? "your loved one"}
          </p>
          <h2 className="mt-1 text-[24px] font-semibold leading-tight">
            {claim.status === "paid" ? "Paid. We hope this helps your family." : held ? "We’re doing one more check" : routed ? "This claim needs a short visit" : "Your claim is on its way"}
          </h2>
        </div>

        {routed ? (
          <div className="space-y-2 rounded-[14px] border border-white/10 bg-white/[.045] p-4 text-[14px]">
            <p>{claim.routedReason}</p>
            <p className="font-semibold">Bring your original national ID, the death certificate, and a chief’s letter or family consent.</p>
            <p className="text-ug-muted">Urithi Help Point, Moi Avenue, Nairobi (demo). Mon–Sat, 8:30–17:00.</p>
          </div>
        ) : (
          <ol className="relative">
            {steps(claim, now).map((s, i, all) => (
              <li key={s.title} className="relative flex gap-3.5 pb-5 last:pb-0">
                {i < all.length - 1 && (
                  <span className={`absolute left-[11px] top-7 h-[calc(100%-20px)] w-[2px] ${s.state === "done" ? "bg-ug-leaf" : "bg-ug-line"}`} aria-hidden="true" />
                )}
                <span
                  className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                    s.state === "done" ? "bg-ug-leaf text-white" : s.state === "current" ? "bg-ug-turmeric ring-4 ring-ug-turmeric/25" : s.state === "alert" ? "bg-ug-kanga ring-4 ring-ug-kanga/20" : "border-2 border-white/10 bg-white/[.045]"
                  }`}
                >
                  {s.state === "done" && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                </span>
                <span className="-mt-0.5">
                  <span className="block text-[15px] font-semibold">{s.title}</span>
                  <span className="block text-[13px] text-ug-muted">{s.sub}</span>
                </span>
              </li>
            ))}
          </ol>
        )}

        {held && (
          <p className="rounded-[14px] bg-white/[.06] p-4 text-[14px] leading-relaxed">
            Nothing has been paid out and the money is safe. {openSignals(claim).some((s) => s.code === "FACE_REUSED") ? "Please visit a Help Point with your original ID." : "Our team will call you within 2 working days."}
          </p>
        )}

        {claim.kin.length > 0 && !routed && (
          <div>
            <p className="mb-2 text-[13px] font-medium text-ug-muted">Family told by SMS</p>
            <ul className="divide-y divide-white/10 rounded-[14px] border border-white/10 bg-white/[.045]">
              {claim.kin.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-2 px-3.5 py-3 text-[14px]">
                  <span>
                    {k.name} <span className="text-ug-muted">({k.relationship})</span>
                  </span>
                  {k.response === "pending" && ["family_notice", "on_hold"].includes(claim.status) ? (
                    <button
                      type="button"
                      onClick={() => onOpenSms(k.id)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-white/[.06] px-2.5 text-[12px] font-semibold text-ug-ink hover:bg-ug-line"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" /> Open their SMS
                    </button>
                  ) : (
                    <span className={`text-[13px] ${k.response === "ok" ? "text-ug-leaf" : k.response === "object" ? "text-ug-kanga" : "text-ug-muted"}`}>
                      {k.response === "ok" ? "Confirmed" : k.response === "object" ? "Objected" : "No reply"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <TrustLine />
    </PhoneFrame>
  );
}
