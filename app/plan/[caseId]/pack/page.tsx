"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { computeReadiness, evaluateClaim } from "@/lib/rules/engine";
import { DemoCaseRecord } from "@/lib/rules/demo-cases";
import { ChecklistDocument } from "@/lib/rules/types";
import { getCaseById } from "@/lib/demo-store";

function Box({ on }: { on: boolean }) {
  return (
    <span
      className={`inline-flex h-4 w-4 items-center justify-center rounded-[3px] border-2 text-[10px] font-bold leading-none ${on ? "border-nb-sage bg-nb-sage text-nb-night" : "border-nb-brass"}`}
      role="img"
      aria-label={on ? "have it" : "still needed"}
    >
      {on ? "✓" : ""}
    </span>
  );
}

function Row({ doc, have }: { doc: ChecklistDocument; have: boolean }) {
  return (
    <tr className="border-t border-nb-line align-top">
      <td className="py-2 pr-3">
        <Box on={have} />
      </td>
      <td className="py-2 pr-3">
        <p className="font-semibold text-nb-ivory">{doc.name}</p>
        <p className="text-xs text-nb-sand">{doc.where_to_get_it}</p>
      </td>
      <td className="py-2 text-xs text-nb-ivory">{doc.bring_as}</td>
    </tr>
  );
}

export default function VisitPackPage() {
  const params = useParams<{ caseId: string }>();
  const [record, setRecord] = useState<DemoCaseRecord | null | undefined>(undefined);

  useEffect(() => {
    setRecord(getCaseById(params.caseId) ?? null);
  }, [params.caseId]);

  const plan = useMemo(() => (record ? evaluateClaim(record.input) : null), [record]);
  if (record === undefined) return null;
  if (!record || !plan) {
    return (
      <p className="text-sm text-nb-sand">
        Plan not found on this device. <Link href="/start" className="underline">Start a new plan</Link>.
      </p>
    );
  }

  const readiness = computeReadiness(plan, record.checked_doc_ids);
  const have = new Set(record.checked_doc_ids);
  const option = readiness.best_option;
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const office = plan.routed_to_ufaa ? "UFAA" : "Safaricom retail centre";
  const questions = plan.routed_to_ufaa
    ? [
        "Has this account's money been received by UFAA? (search first: *361# or ufaa.go.ke)",
        "Do you accept a Certificate of Summary Administration for this amount?",
        "Where should the Form 4B be commissioned?",
      ]
    : [
        "Is the account now frozen?",
        "Which balance tier applies to this account?",
        "Is there anything missing before you accept the claim?",
        "How long until the money reaches my M-PESA?",
      ];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/plan/${record.id}`} className="inline-flex items-center gap-1.5 text-sm text-nb-mist hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to plan
        </Link>
        <button type="button" onClick={() => window.print()} className="btn-primary">
          <Printer className="h-4 w-4" aria-hidden="true" /> Print or save as PDF
        </button>
      </div>

      <article className="card space-y-6 p-8 print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-4 border-b-2 border-nb-brass pb-4">
          <div>
            <p className="eyebrow">Visit pack · {office}</p>
            <h1 className="mt-1 font-display text-3xl text-nb-ivory">{plan.path_name}</h1>
            <p className="mt-1 text-sm text-nb-mist">
              {record.account_nickname} · claimant: {record.claimant_relationship.toLowerCase()} · {record.input.county} County
            </p>
          </div>
          <div className="text-right text-xs text-nb-sand">
            <p className="font-display text-lg text-nb-ivory">Urithi</p>
            <p>Prepared {today}</p>
          </div>
        </header>

        <section className="grid grid-cols-3 gap-3 text-center print-break">
          <div className="rounded-xl bg-nb-forest p-3">
            <p className="text-[10px] uppercase tracking-wide text-nb-sand">Ready</p>
            <p className="font-display text-2xl text-nb-ivory">{readiness.percent}%</p>
          </div>
          <div className="rounded-xl bg-nb-forest p-3">
            <p className="text-[10px] uppercase tracking-wide text-nb-sand">UFAA clock</p>
            <p className="font-display text-2xl text-nb-ivory">
              {plan.deadline_status.days_remaining === null
                ? "Unknown"
                : plan.deadline_status.days_remaining < 0
                  ? "Passed"
                  : `${plan.deadline_status.days_remaining} days`}
            </p>
          </div>
          <div className="rounded-xl bg-nb-forest p-3">
            <p className="text-[10px] uppercase tracking-wide text-nb-sand">Payout to</p>
            <p className="text-sm font-semibold text-nb-ivory">
              {plan.routed_to_ufaa ? "Bank / payout form" : "Claimant's registered M‑PESA"}
            </p>
          </div>
        </section>

        <section className="print-break">
          <h2 className="font-semibold text-nb-ivory">Bring these documents</h2>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wide text-nb-sand">
                <th className="w-8 pb-1">
                  <span className="sr-only">Have it</span>
                </th>
                <th className="pb-1">Document</th>
                <th className="w-40 pb-1">Bring as</th>
              </tr>
            </thead>
            <tbody>
              {plan.required_documents.map((d) => (
                <Row key={d.id} doc={d} have={have.has(d.id)} />
              ))}
              {option?.documents.map((d) => (
                <Row key={d.id} doc={d} have={have.has(d.id)} />
              ))}
            </tbody>
          </table>
          {option && (
            <p className="mt-2 text-xs text-nb-sand">
              Supporting route chosen: <span className="font-semibold">{option.label}</span>. Other accepted routes are listed in the
              full plan.
            </p>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2 print:grid-cols-2 print-break">
          <div>
            <h2 className="font-semibold text-nb-ivory">Questions to ask at the counter</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-nb-ivory">
              {questions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ol>
          </div>
          <div className="rounded-xl border-2 border-nb-clay/60 p-3 text-xs text-nb-clay-text">
            <p className="font-semibold">Remember</p>
            <ul className="mt-1 space-y-1">
              <li>• Never use the deceased&apos;s PIN or SIM to withdraw — it is treated as a crime.</li>
              <li>• Nobody genuine will ask you for a PIN or OTP to release this money.</li>
              <li>• Loans such as Fuliza or M-Shwari are not inherited.</li>
            </ul>
          </div>
        </section>

        <footer className="border-t border-nb-line pt-3 text-[10px] leading-relaxed text-nb-sand">
          Based on rules v{plan.rules_version}, checked {plan.rules_last_verified} against {plan.source_urls.join(" · ")}. Urithi is an
          independent student prototype, not affiliated with Safaricom PLC or UFAA. General information, not legal advice.
        </footer>
      </article>
    </div>
  );
}
