"use client";

import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { LEGAL_GLOSSARY } from "@/lib/rules/glossary";
import { useI18n } from "@/lib/i18n";

export function LegalTermTooltip({ termKey }: { termKey: keyof typeof LEGAL_GLOSSARY }) {
  const [open, setOpen] = useState(false);
  const { locale } = useI18n();
  const entry = LEGAL_GLOSSARY[termKey];
  if (!entry) return null;

  return (
    <span className="relative inline-block align-middle">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`Explain ${entry.term}`}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-urithi-700 bg-urithi-50 hover:bg-urithi-100 border border-urithi-200 ml-1"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>What is this?</span>
      </button>
      {open && (
        <span
          role="dialog"
          aria-label={entry.term}
          className="mt-1.5 block rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-sm max-w-md"
        >
          <strong className="block text-slate-900 mb-1">{entry.term}</strong>
          {locale === "sw" ? entry.sw : entry.en}
        </span>
      )}
    </span>
  );
}
