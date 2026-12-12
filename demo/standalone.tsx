import { createRoot } from "react-dom/client";
import VerifyApp from "@/components/verify/VerifyApp";

document.body.style.background = "#0E0C0A";

// Served as engine.html next to the Urithi site (index.html): the full rules-engine demo on its own.
createRoot(document.getElementById("root")!).render(
  <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
    <a href="index.html" className="mb-4 inline-flex min-h-[44px] items-center text-[14px] font-medium text-[#A79F92] hover:text-[#F2EDE4]">
      ‹ Back to Urithi
    </a>
    <VerifyApp />
    <footer className="mt-10 border-t border-white/10 pt-4 text-xs text-[#A79F92]/80">
      Full engine demo of Urithi, an independent concept prototype by Sandeep Madhavarapu. Not affiliated with Safaricom. All names, numbers and
      balances are invented; no registry, ID or payment system is contacted.
    </footer>
  </main>,
);
