import { Hourglass } from "lucide-react";
import { DeadlineStatus } from "@/lib/rules/types";

const STYLES = {
  green: { ring: "border-emerald-200", fill: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-800" },
  amber: { ring: "border-amber-300", fill: "bg-amber-500", chip: "bg-amber-50 text-amber-900" },
  red: { ring: "border-red-300", fill: "bg-red-500", chip: "bg-red-50 text-red-800" },
  unknown: { ring: "border-sand-300", fill: "bg-slate-400", chip: "bg-slate-100 text-slate-700" },
} as const;

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function DeadlineMeter({ status }: { status: DeadlineStatus }) {
  const s = STYLES[status.level];
  const pct = Math.round((status.elapsed_fraction ?? 0.5) * 100);
  const days = status.days_remaining;

  return (
    <section aria-label="Time left before the money may go to UFAA" className={`card border-2 ${s.ring} p-6`}>
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow flex items-center gap-1.5">
          <Hourglass className="h-3.5 w-3.5" aria-hidden="true" /> 2-year UFAA clock
        </p>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${s.chip}`}>{status.label}</span>
      </div>

      <p className="mt-4 font-serif text-4xl text-urithi-950">
        {status.level === "unknown"
          ? "Unknown"
          : days !== null && days >= 0
            ? `${days} days`
            : "Passed"}
      </p>
      <p className="text-sm text-urithi-600">
        {status.level === "red"
          ? `since ${formatDate(status.ufaa_risk_date!)}`
          : status.ufaa_risk_date
            ? `until about ${formatDate(status.ufaa_risk_date)}`
            : "add a date to start the clock"}
      </p>

      {status.level !== "unknown" && (
        <div className="mt-5">
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-sand-200"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="Share of the 2-year window already used"
          >
            <div className={`h-full rounded-full ${s.fill}`} style={{ width: `${Math.max(pct, 3)}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-urithi-500">
            <span>{status.reference_date ? formatDate(status.reference_date) : ""}</span>
            <span>{status.ufaa_risk_date ? formatDate(status.ufaa_risk_date) : ""}</span>
          </div>
        </div>
      )}

      <p className="mt-4 text-sm leading-relaxed text-urithi-700">{status.guidance}</p>
    </section>
  );
}
