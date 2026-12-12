import { BABA_PHOTO } from "./photos";

const DOTS = ["Record", "ID", "Family", "Review"];

/**
 * The signature element: a compact card of the person whose money this is.
 * It stays under the step bar for the whole claim and fills its dots as Grace goes.
 */
export function BabaCard({ name, amount, done, current }: { name: string; amount: string; done: boolean[]; current: number }) {
  const isBaba = name.startsWith("Josephat");
  const initials = name.startsWith("Your") ? "?" : name.split(" ").map((w) => w[0]).slice(0, 2).join("");
  return (
    <div className="mx-5 mt-3 flex items-center gap-3 rounded-[16px] border border-white/10 bg-white/[.05] p-2.5 pr-3.5 backdrop-blur-md">
      <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full ring-1 ring-ug-turmeric/60">
        {isBaba ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={BABA_PHOTO} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="grid h-full w-full place-items-center bg-ug-violet/30 text-[14px] font-semibold">{initials}</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[14px] font-semibold">{name}</span>
          <span className="shrink-0 text-[14px] font-semibold tabular-nums text-ug-gold">{amount}</span>
        </span>
        <span className="mt-1 flex gap-3 text-[11px] text-ug-muted" aria-label={`Progress: ${DOTS.filter((_, i) => done[i]).join(", ") || "just started"}`}>
          {DOTS.map((d, i) => (
            <span key={d} className="flex items-center gap-1">
              <span
                className={`h-1.5 w-1.5 rounded-full transition-all duration-500 ${
                  done[i] ? "bg-ug-turmeric shadow-[0_0_8px_#B8925A]" : i === current ? "bg-ug-violet animate-pulse" : "bg-white/20"
                }`}
              />
              <span className={done[i] ? "text-ug-ink/90" : ""}>{d}</span>
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}
