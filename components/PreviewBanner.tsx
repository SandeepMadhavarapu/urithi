"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

/** Shown on the online-claim preview so no family mistakes it for a working service. */
export function PreviewBanner() {
  const { t } = useI18n();
  return (
    <div role="note" className="sticky top-0 z-50 border-b border-nb-brass/50 bg-nb-brass-bg px-4 py-2.5 text-center text-sm text-nb-brass-text">
      {t.preview.banner}{" "}
      <Link href="/start" className="font-semibold text-nb-ivory underline">
        {t.preview.cta}
      </Link>
    </div>
  );
}
