"use client";

import Link from "next/link";
import { ShieldCheck, Globe } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Orb } from "@/components/verify/ui";

export function Header() {
  const { locale, setLocale, t } = useI18n();

  return (
    <header className="border-b border-nb-line bg-nb-night/90 backdrop-blur">
      <div className="border-b border-nb-line bg-nb-ink px-4 py-2 text-center text-[11px] sm:text-xs text-nb-brass-text flex items-center justify-center gap-2">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-nb-brass" aria-hidden="true" />
        <span>{t.antiPhishingBar}</span>
      </div>
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <Link href="/" className="group flex items-center gap-2.5 rounded">
          <Orb size={26} />
          <span className="font-display text-2xl font-semibold tracking-tight text-nb-ivory">
            {t.appName}
          </span>
          <span className="hidden sm:inline text-xs text-nb-sand">{t.headerTagline}</span>
        </Link>

        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2 text-sm">
          {/* On phones the logo is the way home and Privacy lives in the footer, so the bar stays on one line.
              The online-claim preview (/verify) is not in the menu: families can't claim online yet. */}
          <Link href="/" className="hidden rounded-lg px-3 py-2 text-nb-mist hover:bg-nb-forest md:inline-flex">
            {t.nav.home}
          </Link>
          <Link href="/privacy" className="hidden rounded-lg px-3 py-2 text-nb-mist hover:bg-nb-forest sm:inline-flex">
            {t.nav.privacy}
          </Link>
          <button
            type="button"
            onClick={() => setLocale(locale === "en" ? "sw" : "en")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-nb-edge px-2.5 py-2 text-xs font-semibold text-nb-ivory hover:bg-nb-brass-bg sm:px-3"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sm:hidden">{locale === "en" ? "SW" : "EN"}</span>
            <span className="hidden sm:inline">{locale === "en" ? "Kiswahili" : "English"}</span>
            {/* Phones show "SW"/"EN"; screen readers also hear the full language name. */}
            <span className="sr-only sm:hidden">{locale === "en" ? " (Kiswahili)" : " (English)"}</span>
          </button>
          <Link href="/start" className="btn-primary !min-h-[38px] !px-3 !py-2 sm:!px-4">
            {t.nav.start}
          </Link>
        </nav>
      </div>
    </header>
  );
}
