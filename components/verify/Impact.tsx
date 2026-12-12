import { STATUS_LABEL } from "@/lib/verify/engine";
import { Claim, ClaimStatus } from "@/lib/verify/types";
import { ksh } from "./ui";

export function Impact({ claims }: { claims: Claim[] }) {
  const submitted = claims.filter((c) => c.submittedAt);
  const paid = claims.filter((c) => c.status === "paid");
  const paidCents = paid.reduce((n, c) => n + (c.payout?.amountCents ?? 0), 0);
  const blocked = claims.filter((c) => c.signals.some((s) => s.code === "FACE_REUSED" || (s.code === "SIM_SWAP_RECENT" && s.status === "triggered")));
  const objections = claims.filter((c) => c.kin.some((k) => k.response === "object")).length;
  const days = paid.map((c) => ((c.payout?.settledAt ?? 0) - (c.submittedAt ?? 0)) / 86_400_000);
  const avgDays = days.length ? days.reduce((a, b) => a + b, 0) / days.length : 0;

  const tiles = [
    { label: "Claims submitted", value: String(submitted.length) },
    { label: "Paid to families", value: ksh(paidCents), sub: `${paid.length} claim${paid.length === 1 ? "" : "s"}` },
    { label: "Days to payout (avg)", value: days.length ? avgDays.toFixed(1) : "—", sub: "includes 7-day notice" },
    { label: "Suspicious claims held", value: String(blocked.length), sub: "reused face or new SIM" },
    { label: "Family objections", value: String(objections) },
  ];
  const byStatus = (Object.keys(STATUS_LABEL) as ClaimStatus[])
    .map((s) => ({ s, n: claims.filter((c) => c.status === s).length }))
    .filter((x) => x.n > 0);
  const max = Math.max(1, ...byStatus.map((x) => x.n));

  return (
    <div className="space-y-4">
      <p className="text-sm text-ug-muted">
        Computed live from the demo claims in this browser. Act in the other tabs and these numbers change. <strong>Demo data only.</strong>
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-[16px] border border-white/10 bg-white/[.045] p-4">
            <p className="text-xs text-ug-muted">{t.label}</p>
            <p className="mt-1 text-2xl font-bold text-ug-ink">{t.value}</p>
            {t.sub && <p className="text-xs text-ug-muted">{t.sub}</p>}
          </div>
        ))}
      </div>
      <div className="rounded-[16px] border border-white/10 bg-white/[.045] p-5">
        <h4 className="mb-3 font-bold">Claims by stage</h4>
        <ul className="space-y-2">
          {byStatus.map(({ s, n }) => (
            <li key={s} className="grid grid-cols-[130px_1fr_32px] items-center gap-3 text-sm">
              <span>{STATUS_LABEL[s]}</span>
              <span className="h-3 rounded-full bg-white/[.06]">
                <span className="block h-3 rounded-full bg-ug-turmeric" style={{ width: `${(n / max) * 100}%` }} />
              </span>
              <span className="text-right font-semibold">{n}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
