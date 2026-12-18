"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  Printer,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { computeReadiness, evaluateClaim } from "@/lib/rules/engine";
import { DEMO_CASES, DemoCaseRecord } from "@/lib/rules/demo-cases";
import { CaseStatus, ChecklistDocument } from "@/lib/rules/types";
import { PLAIN_LANGUAGE } from "@/lib/rules/explanations";
import { LEGAL_GLOSSARY } from "@/lib/rules/glossary";
import { deleteCaseById, getCaseById, toggleCheckedDocument, updateCaseStatus } from "@/lib/demo-store";
import type { Authority, DraftTemplate } from "@/lib/pdf/templates";
import { useI18n } from "@/lib/i18n";
import { DeadlineMeter } from "@/components/DeadlineMeter";
import { ReadinessCard } from "@/components/ReadinessCard";
import { LegalTermTooltip } from "@/components/LegalTermTooltip";

const DOC_GLOSSARY: Record<string, keyof typeof LEGAL_GLOSSARY> = {
  affidavit_claimant: "affidavit",
  dcc_cc_letter: "dcc",
  public_trustee_letter: "public_trustee",
  grant_or_letters_of_admin: "letters_of_administration",
  ufaa_form_4b: "ufaa",
  ufaa_form_5: "indemnity_agreement",
};

const SAFARICOM_STEPS: { value: CaseStatus; label: string }[] = [
  { value: "not_started", label: "Not started" },
  { value: "documents_gathering", label: "Gathering documents" },
  { value: "submitted_retail_centre", label: "Submitted at the shop" },
  { value: "paid", label: "Paid" },
];
const UFAA_STEPS: { value: CaseStatus; label: string }[] = [
  { value: "not_started", label: "Not started" },
  { value: "documents_gathering", label: "Gathering documents" },
  { value: "routed_to_ufaa", label: "Submitted to UFAA" },
  { value: "paid", label: "Paid" },
];

function DocRow({
  doc,
  checked,
  onToggle,
}: {
  doc: ChecklistDocument;
  checked: boolean;
  onToggle: () => void;
}) {
  const glossaryKey = DOC_GLOSSARY[doc.id];
  return (
    <li className={`rounded-xl border p-4 transition ${checked ? "border-nb-sage-line bg-nb-sage-bg/50" : "border-nb-line bg-nb-ink"}`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          id={`doc-${doc.id}`}
          checked={checked}
          onChange={onToggle}
          className="mt-1 h-5 w-5 shrink-0 accent-nb-sage"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor={`doc-${doc.id}`} className="block cursor-pointer font-semibold text-nb-ivory">
            {doc.name}
            {!doc.required && (
              <span className="ml-2 rounded-md bg-nb-forest px-1.5 py-0.5 text-[11px] font-medium text-nb-sand">
                Only if it applies
              </span>
            )}
          </label>
          {glossaryKey && <LegalTermTooltip termKey={glossaryKey} />}
          <p className="text-sm text-nb-sand">{doc.what_it_is}</p>
          <p className="text-xs text-nb-sand">
            <span className="font-semibold text-nb-mist">Get it from:</span> {doc.where_to_get_it} ·{" "}
            <span className="font-semibold text-nb-mist">Bring:</span> {doc.bring_as}
          </p>
          {doc.conditional_note && <p className="text-xs text-nb-brass-text">{doc.conditional_note}</p>}
        </div>
      </div>
    </li>
  );
}

export default function ClaimPlanPage() {
  const params = useParams<{ caseId: string }>();
  const router = useRouter();
  const { t, locale } = useI18n();
  const [record, setRecord] = useState<DemoCaseRecord | null | undefined>(undefined);
  const [checked, setChecked] = useState<string[]>([]);
  const [status, setStatus] = useState<CaseStatus>("not_started");
  const [claimantName, setClaimantName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    const found = getCaseById(params.caseId) ?? null;
    setRecord(found);
    if (found) {
      setChecked(found.checked_doc_ids);
      setStatus(found.status);
    }
  }, [params.caseId]);

  const plan = useMemo(() => (record ? evaluateClaim(record.input) : null), [record]);
  const readiness = useMemo(() => (plan ? computeReadiness(plan, checked) : null), [plan, checked]);

  if (record === undefined) {
    // Tall placeholder keeps the footer below the fold while the plan loads from this browser (no layout jump).
    return <div className="min-h-[110svh] animate-pulse rounded-2xl bg-nb-forest" aria-busy="true" />;
  }
  if (record === null || !plan || !readiness) {
    return (
      <div className="card mx-auto max-w-md space-y-4 p-8 text-center">
        <h1 className="font-display text-2xl text-nb-ivory">Plan not found</h1>
        <p className="text-sm text-nb-sand">
          Plans are stored only in the browser where they were made. It may have been deleted, or made on another device.
        </p>
        <Link href="/start" className="btn-primary">
          Start a new plan
        </Link>
      </div>
    );
  }

  const isDemo = DEMO_CASES.some((d) => d.id === record.id);
  const explanation = PLAIN_LANGUAGE[plan.rule_id]?.[locale];
  // Fixed safety notices (same for every family) go in one calm "Stay safe" box lower down;
  // only warnings specific to this family stay at the top.
  const caseWarnings = plan.risk_flags.filter((f) => f.id === "dormancy-date-unknown");
  const safety = plan.risk_flags.filter((f) => f.id !== "dormancy-date-unknown");
  // The first note restates the plain-words explanation, so skip it when that box is shown.
  const extraNotes = explanation ? plan.notes.slice(1) : plan.notes;
  const steps = plan.routed_to_ufaa ? UFAA_STEPS : SAFARICOM_STEPS;
  const band = plan.effective_balance_band;
  const tierLabel = plan.path_name.split("·")[1]?.trim();

  const toggle = (docId: string) => setChecked(toggleCheckedDocument(record.id, docId));
  const changeStatus = (s: CaseStatus) => {
    setStatus(s);
    updateCaseStatus(record.id, s);
  };

  const download = async (template: DraftTemplate, authority?: Authority) => {
    setPdfError(null);
    if (claimantName.trim().length < 2) {
      setPdfError("Type your name first — it goes on the letter only and is not saved.");
      return;
    }
    const key = `${template}-${authority ?? ""}`;
    setBusy(key);
    try {
      // pdf-lib is loaded only when a family actually asks for a letter.
      const { generateDraftPdf } = await import("@/lib/pdf/templates");
      const bytes = await generateDraftPdf({
        template,
        authority,
        claimant_name: claimantName.trim(),
        relationship: record.claimant_relationship,
        account_nickname: record.account_nickname.replace(/\s*\(Demo\)$/, ""),
        county: record.input.county,
        tier_label: tierLabel,
        date_of_death_ym: record.input.date_of_death?.slice(0, 7),
      });
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `urithi-draft-${template.replace("_", "-")}${authority ? `-${authority}` : ""}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setPdfError("Couldn't create the PDF. Please try a shorter name.");
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = () => {
    deleteCaseById(record.id);
    router.push("/");
  };

  const paperwork: { template: DraftTemplate; authority?: Authority; label: string; note: string }[] = plan.routed_to_ufaa
    ? []
    : [
        { template: "cover_letter", label: "Cover letter to Safaricom", note: "Hand this in with your documents." },
        ...(band === "le_30k"
          ? [
              { template: "affidavit" as const, label: "Affidavit (draft)", note: "Swear it before a Commissioner for Oaths." },
              { template: "authority_request" as const, authority: "chief" as const, label: "Request letter to the Chief", note: "Asks for the introduction letter." },
            ]
          : []),
        ...(band === "le_30k" || band === "30k_to_200k"
          ? [
              { template: "authority_request" as const, authority: "dcc" as const, label: "Request letter to the DCC", note: "Asks the Deputy County Commissioner for a letter." },
              { template: "authority_request" as const, authority: "public_trustee" as const, label: "Request letter to the Public Trustee", note: "Alternative to the DCC letter." },
            ]
          : []),
      ];

  return (
    <div className="space-y-6">
      {/* Title */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-nb-sand">
          <Link href="/" className="hover:underline">
            Home
          </Link>
          <span>/</span>
          <span>{record.account_nickname}</span>
          {isDemo && (
            <span className="rounded-md bg-nb-brass-bg px-1.5 py-0.5 font-semibold text-nb-brass-text">Example family</span>
          )}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">
              {record.claimant_relationship} · {record.input.county} County
            </p>
            <h1 className="mt-2 font-display text-3xl leading-tight text-nb-ivory sm:text-4xl">{plan.path_name}</h1>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            <Link href={`/plan/${record.id}/pack`} className="btn-primary">
              <Printer className="h-4 w-4" aria-hidden="true" />
              {t.plan.visitPack}
            </Link>
            <Link href="/check" className="btn-secondary">
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              {t.plan.checkScan}
            </Link>
          </div>
        </div>
      </section>

      {caseWarnings.map((f) => (
        <div key={f.id} role="note" className="flex gap-3 rounded-xl border border-nb-brass/50 bg-nb-brass-bg p-4 text-nb-ivory">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-nb-brass-text" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">{f.title}</p>
            <p className="mt-0.5 text-sm leading-relaxed">{f.message}</p>
          </div>
        </div>
      ))}

      {/* Clock + readiness */}
      <div className="grid gap-4 md:grid-cols-2">
        <DeadlineMeter status={plan.deadline_status} />
        <ReadinessCard readiness={readiness} title={t.plan.readiness} />
      </div>

      {/* Plain words */}
      {explanation && (
        <section className="card border-l-4 border-l-nb-brass p-6">
          <p className="eyebrow">{t.plan.plainWords}</p>
          <p className="mt-2 text-base leading-relaxed text-nb-ivory">{explanation}</p>
          {plan.unknown_balance_explanation && (
            <p className="mt-3 text-sm leading-relaxed text-nb-sand">{plan.unknown_balance_explanation}</p>
          )}
        </section>
      )}

      {/* Checklist */}
      <section className="card space-y-5 p-6">
        <div>
          <h2 className="font-display text-2xl text-nb-ivory">{t.plan.checklist}</h2>
          <p className="mt-1 text-sm text-nb-sand">Tick each document when it&apos;s in your hands. Your ticks are saved on this device.</p>
        </div>

        <div>
          <p className="eyebrow">Always needed</p>
          <ul className="mt-3 space-y-3">
            {plan.required_documents.map((doc) => (
              <DocRow key={doc.id} doc={doc} checked={checked.includes(doc.id)} onToggle={() => toggle(doc.id)} />
            ))}
          </ul>
        </div>

        {plan.alternative_document_groups.map((group) => (
          <div key={group.group_title}>
            <p className="eyebrow">{group.group_title}</p>
            <div className="mt-3 space-y-4">
              {group.choose_one_of.map((opt) => {
                const done = opt.documents.every((d) => checked.includes(d.id));
                const isBest = readiness.best_option?.option_id === opt.option_id && !readiness.ready_to_visit;
                return (
                  <div
                    key={opt.option_id}
                    className={`rounded-2xl border p-4 ${done ? "border-nb-sage-line bg-nb-sage-bg/40" : isBest ? "border-nb-edge bg-nb-brass-bg/60" : "border-nb-line bg-nb-ink"}`}
                  >
                    <p className="flex items-center gap-2 text-sm font-semibold text-nb-ivory">
                      {done && <CheckCircle2 className="h-4 w-4 text-nb-sage" aria-hidden="true" />}
                      {opt.label}
                      {isBest && !done && (
                        <span className="rounded-md bg-nb-brass px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-nb-night">
                          Fewest missing
                        </span>
                      )}
                    </p>
                    <ul className="mt-3 space-y-3">
                      {opt.documents.map((doc) => (
                        <DocRow key={doc.id} doc={doc} checked={checked.includes(doc.id)} onToggle={() => toggle(doc.id)} />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {extraNotes.length > 0 && (
          <div className="space-y-1.5 border-t border-nb-line pt-4 text-sm leading-relaxed text-nb-mist">
            {extraNotes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        )}
      </section>

      {/* Stay safe: the fixed safety notices, together and calm */}
      <section aria-label="Stay safe" className="card space-y-3 p-6">
        <h2 className="font-display text-2xl text-nb-ivory">Stay safe</h2>
        <ul className="space-y-3">
          {safety.map((f) => (
            <li key={f.id} className="flex gap-3">
              <AlertTriangle
                className={`mt-0.5 h-4 w-4 shrink-0 ${f.severity === "critical" ? "text-nb-clay-text" : "text-nb-brass-text"}`}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-nb-ivory">{f.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-nb-sand">{f.message}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Where to go */}
      <section className="card p-6">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-nb-sand" aria-hidden="true" />
          <h2 className="font-display text-2xl text-nb-ivory">Where to go: {plan.next_office_to_visit.name}</h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-nb-mist">{plan.next_office_to_visit.action}</p>
        <p className="mt-1 text-sm text-nb-sand">{plan.next_office_to_visit.county_note}</p>
        {plan.next_office_to_visit.payout_note && (
          <p className="mt-3 rounded-xl bg-nb-forest p-3 text-sm font-medium text-nb-ivory">
            {plan.next_office_to_visit.payout_note}
          </p>
        )}
        {plan.routed_to_ufaa && (
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="https://www.ufaa.go.ke/find-claim/" target="_blank" rel="noopener noreferrer" className="btn-secondary">
              Search UFAA <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href="https://www.ufaa.go.ke/claiming-instructions/" target="_blank" rel="noopener noreferrer" className="btn-secondary">
              UFAA forms <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        )}
      </section>

      {/* Paperwork */}
      {paperwork.length > 0 && (
        <section className="card space-y-4 p-6 no-print">
          <div>
            <h2 className="font-display text-2xl text-nb-ivory">{t.plan.paperwork}</h2>
            <p className="mt-1 text-sm text-nb-sand">
              Drafts are created on your phone — your name is never sent or saved. Every page is watermarked as a draft.
            </p>
          </div>
          <div className="max-w-sm">
            <label htmlFor="claimantName" className="text-sm font-medium text-nb-ivory">
              Your full name (for the letters)
            </label>
            <input
              id="claimantName"
              type="text"
              autoComplete="off"
              maxLength={120}
              value={claimantName}
              onChange={(e) => setClaimantName(e.target.value)}
              className="mt-2 w-full rounded-xl border border-nb-edge px-4 py-3"
            />
            {pdfError && (
              <p role="alert" className="mt-2 text-sm font-medium text-nb-clay-text">
                {pdfError}
              </p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {paperwork.map((p) => {
              const key = `${p.template}-${p.authority ?? ""}`;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => download(p.template, p.authority)}
                  className="flex items-start gap-3 rounded-xl border border-nb-line bg-nb-ink p-4 text-left transition hover:border-nb-edge disabled:opacity-60"
                >
                  <Download className="mt-0.5 h-5 w-5 shrink-0 text-nb-sand" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-semibold text-nb-ivory">
                      {busy === key ? "Preparing…" : p.label}
                    </span>
                    <span className="block text-xs text-nb-sand">{p.note}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Progress */}
      <section className="card p-6 no-print">
        <h2 className="font-display text-2xl text-nb-ivory">{t.plan.progress}</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {steps.map((st) => {
            const active = status === st.value;
            return (
              <button
                key={st.value}
                type="button"
                onClick={() => changeStatus(st.value)}
                aria-pressed={active}
                className={
                  active
                    ? "inline-flex items-center gap-1.5 rounded-full bg-nb-brass px-4 py-2 text-sm font-semibold text-nb-night"
                    : "inline-flex items-center gap-1.5 rounded-full border border-nb-edge bg-nb-ink px-4 py-2 text-sm text-nb-mist hover:bg-nb-ink"
                }
              >
                {active && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                {st.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Sources + delete */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-t border-nb-line pt-5 text-xs text-nb-sand no-print">
        <div className="space-y-1">
          <p>
            Rules v{plan.rules_version} · last checked against official sources on {plan.rules_last_verified}
          </p>
          <div className="flex flex-wrap gap-3">
            {plan.source_urls.map((url) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
                {new URL(url).hostname.replace("www.", "")}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={handleDelete}
          className="inline-flex items-center gap-1.5 rounded-lg border border-nb-clay/40 px-3 py-2 font-semibold text-nb-clay-text hover:bg-nb-clay-bg"
        >
          {isDemo ? <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
          {isDemo ? "Reset example" : "Delete this plan"}
        </button>
      </section>
    </div>
  );
}
