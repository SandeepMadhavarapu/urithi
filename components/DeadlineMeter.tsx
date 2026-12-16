import { Hourglass } from "lucide-react";
import { DeadlineStatus } from "@/lib/rules/types";

const STYLES = {
  green: { ring: "border-nb-sage-line", fill: "bg-nb-sage", chip: "bg-nb-sage-bg text-nb-sage" },
  amber: { ring: "border-nb-brass/50", fill: "bg-nb-brass", chip: "bg-nb-brass-bg text-nb-brass-text" },
  red: { ring: "border-nb-clay/60", fill: "bg-nb-clay", chip: "bg-nb-clay-bg text-nb-clay-text" },
  unknown: { ring: "border-nb-edge", fill: "bg-nb-sand", chip: "bg-nb-forest text-nb-mist" },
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

      <p className="mt-4 font-display text-4xl text-nb-ivory">
        {status.level === "unknown"
          ? "Unknown"
          : days !== null && days >= 0
            ? `${days} days`
            : "Passed"}
      </p>
      <p className="text-sm text-nb-sand">
        {status.level === "red"
          ? `since ${formatDate(status.ufaa_risk_date!)}`
          : status.ufaa_risk_date
            ? `until about ${formatDate(status.ufaa_risk_date)}`
            : "add a date to start the clock"}
      </p>

      {status.level !== "unknown" && (
        <div className="mt-5">
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-nb-line"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="Share of the 2-year window already used"
          >
            <div className={`h-full rounded-full ${s.fill}`} style={{ width: `${Math.max(pct, 3)}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-nb-sand">
            <span>{status.reference_date ? formatDate(status.reference_date) : ""}</span>
            <span>{status.ufaa_risk_date ? formatDate(status.ufaa_risk_date) : ""}</span>
          </div>
        </div>
      )}

      <p className="mt-4 text-sm leading-relaxed text-nb-mist">{status.guidance}</p>
    </section>
  );
}
