"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export function Footer() {
  const { t } = useI18n();

  return (
    <footer className="mt-16 border-t border-nb-line bg-nb-forest/60 pb-16">
      <div className="mx-auto max-w-5xl px-4 py-10 grid gap-6 sm:grid-cols-[2fr_1fr] text-xs text-nb-sand">
        <div className="space-y-2">
          <p className="font-display text-lg text-nb-ivory">{t.appName}</p>
          <p className="font-medium text-nb-ivory">{t.disclaimers.independence}</p>
          <p>{t.disclaimers.notLegalAdvice}</p>
          <p>{t.disclaimers.demo}</p>
          <p className="pt-2 text-nb-mist">
            {t.footer.contactLead}{" "}
            <a
              className="underline hover:text-nb-ivory"
              href="mailto:madhavarapusandeep@gmail.com?subject=Urithi%20feedback"
            >
              {t.footer.contactCta}
            </a>
          </p>
        </div>
        <div className="space-y-2">
          <p className="eyebrow">{t.footer.sources}</p>
          <a
            className="block underline hover:text-nb-ivory"
            href="https://www.safaricom.co.ke/personal/m-pesa/m-pesa-legal/m-pesa-next-of-kin-claim"
            target="_blank"
            rel="noopener noreferrer"
          >
            Safaricom — M-PESA next-of-kin claim
          </a>
          <a
            className="block underline hover:text-nb-ivory"
            href="https://www.ufaa.go.ke/claiming-instructions/"
            target="_blank"
            rel="noopener noreferrer"
          >
            UFAA — claiming instructions
          </a>
          <a
            className="block underline hover:text-nb-ivory"
            href="https://ufaa.go.ke/faqs/"
            target="_blank"
            rel="noopener noreferrer"
          >
            UFAA — FAQs
          </a>
          <Link href="/privacy" className="block underline hover:text-nb-ivory">
            {t.nav.privacy}
          </Link>
          <Link href="/terms" className="block underline hover:text-nb-ivory">
            {t.footer.terms}
          </Link>
        </div>
      </div>
    </footer>
  );
}
