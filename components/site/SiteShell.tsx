"use client";

import VerifyApp from "@/components/verify/VerifyApp";
import { Site, SiteFooter } from "./Site";

function openApp(view: "story" | "family" | "staff") {
  window.location.hash = view;
  requestAnimationFrame(() => document.getElementById("app")?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

/** Marketing site, then the working prototype, then the footer. Used by /verify and the single-file demo. */
export default function SiteShell() {
  return (
    <div className="bg-[#0E0C0A]">
      <Site onWatch={() => openApp("story")} onTry={() => openApp("family")} onStaff={() => openApp("staff")} />
      <main id="app" className="mx-auto w-full max-w-6xl scroll-mt-16 px-4 pb-16 pt-4 sm:pt-8">
        <VerifyApp />
      </main>
      <SiteFooter />
    </div>
  );
}
