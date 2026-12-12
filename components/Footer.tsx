"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export function Footer() {
  const { t } = useI18n();

  return (
    <footer className="mt-16 border-t border-sand-200 bg-sand-100/60">
      <div className="mx-auto max-w-5xl px-4 py-10 grid gap-6 sm:grid-cols-[2fr_1fr] text-xs text-urithi-600">
        <div className="space-y-2">
          <p className="font-serif text-lg text-urithi-950">{t.appName}</p>
          <p className="font-medium text-urithi-800">{t.disclaimers.independence}</p>
          <p>{t.disclaimers.notLegalAdvice}</p>
          <p>{t.disclaimers.demo}</p>
        </div>
        <div className="space-y-2">
          <p className="eyebrow">{t.footer.sources}</p>
          <a
            className="block underline hover:text-urithi-950"
            href="https://www.safaricom.co.ke/personal/m-pesa/m-pesa-legal/m-pesa-next-of-kin-claim"
            target="_blank"
            rel="noopener noreferrer"
          >
            Safaricom — M-PESA next-of-kin claim
          </a>
          <a
            className="block underline hover:text-urithi-950"
            href="https://www.ufaa.go.ke/claiming-instructions/"
            target="_blank"
            rel="noopener noreferrer"
          >
            UFAA — claiming instructions
          </a>
          <a
            className="block underline hover:text-urithi-950"
            href="https://ufaa.go.ke/faqs/"
            target="_blank"
            rel="noopener noreferrer"
          >
            UFAA — FAQs
          </a>
          <Link href="/privacy" className="block underline hover:text-urithi-950">
            {t.nav.privacy}
          </Link>
        </div>
      </div>
    </footer>
  );
}
