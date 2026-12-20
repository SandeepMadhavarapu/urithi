/**
 * Urithi's scheduled work. Each task is safe to run twice.
 *  - payouts.reconcile  every minute: hands over payouts saved but never sent, and asks Daraja about any
 *                       payout whose outcome is unknown. Never resends an uncertain payout.
 *                       Does nothing unless payouts are switched on (DARAJA_* set).
 *  - rate_limits.sweep  every 5 minutes: removes finished rate-limit buckets.
 *  - audit.check        every 15 minutes: re-checks the audit hash chain and the payout/ledger rules.
 *                       Any problem is logged as {"event":"audit_alert"} and fails the job, so it shows
 *                       up in /api/metrics (urithi_jobs_failed) and in the logs for whoever is on call.
 */
import type { Pool } from "pg";
import type { Schedule, Task } from "./worker";

export type TaskDeps = {
  pool: Pool;
  reconcile: (now: number) => Promise<{ key: string; outcome: string }[]> | null;
  log?: (line: Record<string, unknown>) => void;
};

export const SCHEDULES: Schedule[] = [
  { name: "payouts.reconcile", task: "payouts.reconcile", everySeconds: 60 },
  { name: "rate_limits.sweep", task: "rate_limits.sweep", everySeconds: 300 },
  { name: "audit.check", task: "audit.check", everySeconds: 900 },
];

export type UrithiTasks = Record<"payouts.reconcile" | "rate_limits.sweep" | "audit.check", Task>;

export function urithiTasks(deps: TaskDeps): UrithiTasks {
  const log = deps.log ?? ((line) => console.log(JSON.stringify(line)));
  return {
    "payouts.reconcile": async () => {
      const pass = deps.reconcile(Date.now());
      if (!pass) return; // payouts are off
      const done = await pass;
      if (done.length) log({ event: "reconciled", actions: done.map((d) => d.outcome) });
    },
    "rate_limits.sweep": async () => {
      await deps.pool.query("select public.rate_limit_sweep()");
    },
    "audit.check": async () => {
      const chain = (await deps.pool.query("select intact, first_bad_seq, head_matches from public.payout_audit_verify()")).rows[0];
      const problems = (await deps.pool.query("select problem, count(*)::int as n from public.payout_integrity group by problem")).rows as {
        problem: string;
        n: number;
      }[];
      if (!chain.intact || !chain.head_matches || problems.length) {
        log({ event: "audit_alert", chainIntact: chain.intact, headMatches: chain.head_matches, firstBadSeq: chain.first_bad_seq, problems });
        throw new Error("audit check found problems");
      }
    },
  };
}
