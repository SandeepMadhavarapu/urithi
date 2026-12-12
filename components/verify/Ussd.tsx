import { useState } from "react";
import { recordKinResponse, STATUS_LABEL } from "@/lib/verify/engine";
import { Claim, TransitionError } from "@/lib/verify/types";

/**
 * Basic-phone simulator. The short code *000*70# is a DEMO code; a real
 * deployment would use an operator-assigned USSD code. USSD cannot take a
 * selfie, so new claims from a basic phone finish at a Help Point or agent.
 */

type Screen = { text: string; expects: "code" | "menu" | "claimId" | "kinClaim" | "kinChoice" | "end" };

const HOME: Screen = { text: "Urithi Family Guide\n1. Start a claim\n2. Check claim status\n3. Reply to a family notice", expects: "menu" };

export function Ussd({ claims, now, onSave }: { claims: Claim[]; now: number; onSave: (c: Claim) => Promise<void> }) {
  const [screen, setScreen] = useState<Screen>({ text: "Dial *000*70# to begin\n(demo code)", expects: "code" });
  const [input, setInput] = useState("");
  const [ctx, setCtx] = useState<{ claim?: Claim }>({});

  async function send() {
    const v = input.trim();
    setInput("");
    if (screen.expects === "code") {
      setScreen(v === "*000*70#" ? HOME : { text: "Unknown code. Dial *000*70#", expects: "code" });
    } else if (screen.expects === "menu") {
      if (v === "1")
        setScreen({
          text: "To keep families safe, new claims need a live photo.\nWe sent you an SMS with the nearest Help Point and what to bring.",
          expects: "end",
        });
      else if (v === "2") setScreen({ text: "Enter claim number\n(e.g. 8419)", expects: "claimId" });
      else if (v === "3") setScreen({ text: "Enter the claim number in your SMS\n(e.g. 8402)", expects: "kinClaim" });
      else setScreen({ ...HOME, text: `Invalid choice.\n${HOME.text}` });
    } else if (screen.expects === "claimId") {
      const c = claims.find((x) => x.id === `UR-${v}`);
      setScreen({
        text: c ? `Claim UR-${v}\nStatus: ${STATUS_LABEL[c.status]}\nApprovals: ${c.approvals.length}/2` : "Claim not found.",
        expects: "end",
      });
    } else if (screen.expects === "kinClaim") {
      const c = claims.find((x) => x.id === `UR-${v}`);
      const pending = c?.kin.find((k) => k.response === "pending");
      if (!c || !pending) {
        setScreen({ text: "No family notice waiting for you on that claim.", expects: "end" });
        return;
      }
      setCtx({ claim: c });
      setScreen({
        text: `${c.claimant.name} is claiming ${c.deathRecord?.deceasedName}'s balance.\n1. This is fine\n2. I object`,
        expects: "kinChoice",
      });
    } else if (screen.expects === "kinChoice" && ctx.claim) {
      const pending = ctx.claim.kin.find((k) => k.response === "pending")!;
      try {
        await onSave(recordKinResponse(ctx.claim, pending.id, v === "2" ? "object" : "ok", v === "2" ? "Objected by USSD" : undefined, now));
        setScreen({ text: v === "2" ? "Recorded. The claim is on hold and someone will call you." : "Asante. Your reply was recorded.", expects: "end" });
      } catch (e) {
        setScreen({ text: e instanceof TransitionError ? e.message : "Error. Try again.", expects: "end" });
      }
    } else {
      setScreen({ text: "Dial *000*70# to begin\n(demo code)", expects: "code" });
    }
  }

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
  return (
    <div className="mx-auto w-full max-w-[300px] rounded-[40px] bg-white/[.06] p-6 shadow-2xl">
      <div className="min-h-[220px] whitespace-pre-line rounded-lg bg-[#c9dbb8] p-4 font-mono text-[15px] leading-snug text-[#14260f]" aria-live="polite">
        {screen.text}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          aria-label="USSD input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="h-11 min-w-0 flex-1 rounded-md bg-[#c9dbb8] px-3 font-mono text-base text-[#14260f]"
        />
        <button type="submit" className="h-11 rounded-md bg-ug-ink px-4 text-sm font-bold text-ug-cotton">
          {screen.expects === "end" ? "OK" : "Send"}
        </button>
      </form>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setInput((s) => s + k)}
            className="h-12 rounded-xl bg-ug-line text-lg font-bold text-white active:bg-ug-turmeric"
          >
            {k}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setInput("")} className="mt-2 h-10 w-full rounded-xl bg-ug-line text-sm text-white/80">
        Clear
      </button>
    </div>
  );
}
