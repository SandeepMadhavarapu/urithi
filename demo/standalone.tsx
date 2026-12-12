import { createRoot } from "react-dom/client";
import VerifyApp from "@/components/verify/VerifyApp";

document.body.style.background = "#07061A";

createRoot(document.getElementById("root")!).render(
  <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
    <VerifyApp />
    <footer className="mt-10 border-t border-white/10 pt-4 text-xs text-[#A9A3D6]/70">
      Urithi Verify is an independent concept prototype by Sandeep Madhavarapu. Not affiliated with Safaricom or any mobile operator. All
      names, numbers and balances are invented demo data; no registry, ID or payment system is contacted.
    </footer>
  </main>,
);
