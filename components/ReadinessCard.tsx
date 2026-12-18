import { CheckCircle2, CircleDashed } from "lucide-react";
import { ClaimReadiness } from "@/lib/rules/types";

export function ReadinessCard({ readiness, title }: { readiness: ClaimReadiness; title: string }) {
  const r = 42;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - readiness.percent / 100);
  const missing = [...readiness.missing_required, ...readiness.best_option_missing];

  return (
    <section aria-label={title} className="card p-6">
      <p className="eyebrow">{title}</p>
      <div className="mt-4 flex items-center gap-5">
        <svg viewBox="0 0 100 100" className="h-24 w-24 shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r={r} fill="none" stroke="#262b28" strokeWidth="9" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={readiness.ready_to_visit ? "#93b59a" : "#b8925a"}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 400ms ease" }}
          />
        </svg>
        <div>
          <p className="font-display text-4xl text-nb-ivory">{readiness.percent}%</p>
          <p className="text-sm font-medium text-nb-mist">{readiness.headline}</p>
        </div>
      </div>
      {missing.length > 0 ? (
        <ul className="mt-4 space-y-1.5 text-sm text-nb-mist">
          {missing.slice(0, 4).map((d) => (
            <li key={d.id} className="flex items-start gap-2">
              <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-nb-sand" aria-hidden="true" />
              {d.name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 flex items-center gap-2 text-sm font-medium text-nb-sage">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Everything on the list is ticked.
        </p>
      )}
    </section>
  );
}
