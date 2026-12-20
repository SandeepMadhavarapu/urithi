import { metricsAuthorized, type MetricsSample, renderMetrics } from "@/lib/observability/metrics";
import { databasePool } from "@/lib/payouts/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/**
 * Prometheus metrics for our own monitoring. Hidden (404) unless METRICS_TOKEN is set (32+ characters);
 * then it needs "Authorization: Bearer <METRICS_TOKEN>".
 */
export async function GET(req: Request) {
  const token = process.env.METRICS_TOKEN;
  if (!token || token.length < 32) return new Response("Not found", { status: 404, headers });
  if (!metricsAuthorized(req.headers.get("authorization"), token)) {
    return new Response("Unauthorized", { status: 401, headers: { ...headers, "WWW-Authenticate": "Bearer" } });
  }
  const s: MetricsSample = { uptimeSeconds: Math.round(process.uptime()), memoryBytes: process.memoryUsage().rss, databaseUp: false };
  const pool = databasePool();
  if (pool) {
    const q = async (sql: string) => (await pool.query(sql)).rows;
    try {
      await q("select 1");
      s.databaseUp = true;
    } catch {
      /* database down: report it, skip the rest */
    }
    if (s.databaseUp) {
      const each = [
        async () => {
          const j = (await q("select * from public.job_stats()"))[0];
          s.jobs = { ready: +j.ready, scheduled: +j.scheduled, running: +j.running, failed: +j.failed, oldestReadySeconds: +j.oldest_ready_seconds };
        },
        async () => {
          s.payoutsByState = Object.fromEntries((await q("select state, count(*)::int n from public.payouts group by state")).map((r) => [r.state, r.n]));
        },
        async () => {
          s.auditChainIntact = Boolean((await q("select intact and head_matches as ok from public.payout_audit_verify()"))[0].ok);
        },
        async () => {
          s.integrityProblems = (await q("select count(*)::int n from public.payout_integrity"))[0].n;
        },
        async () => {
          s.rateLimitBuckets = (await q("select count(*)::int n from public.rate_limits"))[0].n;
        },
      ];
      // One missing piece (e.g. an older database) must not hide the others.
      await Promise.allSettled(each.map((f) => f()));
    }
  }
  return new Response(renderMetrics(s), { headers: { ...headers, "Content-Type": "text/plain; version=0.0.4; charset=utf-8" } });
}
