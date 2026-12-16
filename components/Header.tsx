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
          <Link href="/" className="rounded-lg px-3 py-2 text-nb-mist hover:bg-nb-forest">
            {t.nav.home}
          </Link>
          <Link href="/verify" className="rounded-lg px-3 py-2 text-nb-mist hover:bg-nb-forest">
            Verify (concept)
          </Link>
          <Link href="/privacy" className="rounded-lg px-3 py-2 text-nb-mist hover:bg-nb-forest">
            {t.nav.privacy}
          </Link>
          <button
            type="button"
            onClick={() => setLocale(locale === "en" ? "sw" : "en")}
            aria-label="Toggle language between English and Kiswahili"
            className="inline-flex items-center gap-1.5 rounded-lg border border-nb-edge px-3 py-2 text-xs font-semibold text-nb-ivory hover:bg-nb-brass-bg"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === "en" ? "Kiswahili" : "English"}
          </button>
          <Link href="/start" className="btn-primary !px-4 !py-2 !min-h-[38px] hidden sm:inline-flex">
            {t.nav.start}
          </Link>
        </nav>
      </div>
    </header>
  );
}
