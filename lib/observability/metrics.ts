/**
 * Metrics in the Prometheus text format, so any monitoring system (Prometheus, Grafana, Datadog,
 * VictoriaMetrics, or a partner's own) can watch Urithi without an outside service of ours.
 * Counts only: no names, phone numbers, keys or amounts per person.
 */
import { timingSafeEqual } from "node:crypto";

export type MetricsSample = {
  uptimeSeconds: number;
  memoryBytes: number;
  databaseUp: boolean;
  jobs?: { ready: number; scheduled: number; running: number; failed: number; oldestReadySeconds: number };
  payoutsByState?: Record<string, number>;
  auditChainIntact?: boolean;
  integrityProblems?: number;
  rateLimitBuckets?: number;
};

/** Constant-time check of "Authorization: Bearer <token>". A token shorter than 32 characters is never accepted. */
export function metricsAuthorized(header: string | null, token: string | undefined): boolean {
  if (!token || token.length < 32 || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");

export function renderMetrics(s: MetricsSample): string {
  const out: string[] = [];
  const gauge = (name: string, help: string, rows: [Record<string, string> | null, number][]) => {
    out.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`);
    for (const [labels, v] of rows) {
      const l = labels ? `{${Object.entries(labels).map(([k, x]) => `${k}="${esc(x)}"`).join(",")}}` : "";
      out.push(`${name}${l} ${Number.isFinite(v) ? v : 0}`);
    }
  };
  gauge("urithi_up", "1 while this server answers.", [[null, 1]]);
  gauge("urithi_process_uptime_seconds", "Seconds since this server process started.", [[null, s.uptimeSeconds]]);
  gauge("urithi_process_memory_bytes", "Resident memory of this server process.", [[null, s.memoryBytes]]);
  gauge("urithi_database_up", "1 if the database answered, 0 if not.", [[null, s.databaseUp ? 1 : 0]]);
  if (s.jobs) {
    gauge("urithi_jobs", "Background jobs by state.", [
      [{ state: "ready" }, s.jobs.ready],
      [{ state: "scheduled" }, s.jobs.scheduled],
      [{ state: "running" }, s.jobs.running],
    ]);
    gauge("urithi_jobs_failed", "Jobs that used all their attempts and need a person. Alert if above 0.", [[null, s.jobs.failed]]);
    gauge("urithi_jobs_oldest_ready_seconds", "Age of the oldest job waiting to run. Alert if it keeps rising (no worker running).", [
      [null, s.jobs.oldestReadySeconds],
    ]);
  }
  if (s.payoutsByState) {
    gauge("urithi_payouts", "Payouts by state.", Object.entries(s.payoutsByState).sort().map(([state, n]) => [{ state }, n]));
  }
  if (s.auditChainIntact !== undefined) {
    gauge("urithi_audit_chain_intact", "1 if the payout audit hash chain verifies. Alert on 0.", [[null, s.auditChainIntact ? 1 : 0]]);
  }
  if (s.integrityProblems !== undefined) {
    gauge("urithi_integrity_problems", "Payouts breaking a ledger or audit rule. Alert if above 0.", [[null, s.integrityProblems]]);
  }
  if (s.rateLimitBuckets !== undefined) {
    gauge("urithi_rate_limit_buckets", "Rate-limit buckets stored in the database.", [[null, s.rateLimitBuckets]]);
  }
  return `${out.join("\n")}\n`;
}
