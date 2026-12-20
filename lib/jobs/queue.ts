/**
 * Background jobs on Urithi's own Postgres (supabase/migrations/20261221000001_jobs.sql).
 * The SQL functions do the locking, leasing, retries and scheduling; this file only calls them.
 */
import type { Pool } from "pg";

export type ClaimedJob = { id: number; task: string; payload: Record<string, unknown>; attempts: number; maxAttempts: number };
export type JobStats = { ready: number; scheduled: number; running: number; failed: number; oldestReadySeconds: number };

export interface JobQueue {
  add(task: string, payload?: Record<string, unknown>, opts?: { key?: string; runAt?: Date; maxAttempts?: number }): Promise<number>;
  claim(worker: string, tasks: string[], limit: number, leaseSeconds: number): Promise<ClaimedJob[]>;
  complete(id: number, worker: string): Promise<boolean>;
  fail(id: number, worker: string, error: string): Promise<boolean>;
  setSchedule(name: string, task: string, everySeconds: number): Promise<void>;
  tick(): Promise<number>;
  stats(): Promise<JobStats>;
}

export class PgJobQueue implements JobQueue {
  constructor(private readonly pool: Pool) {}

  async add(task: string, payload: Record<string, unknown> = {}, opts: { key?: string; runAt?: Date; maxAttempts?: number } = {}) {
    const r = await this.pool.query<{ id: string }>("select public.job_add($1, $2, $3, $4, $5) as id", [
      task,
      JSON.stringify(payload),
      opts.key ?? null,
      opts.runAt ?? null,
      opts.maxAttempts ?? 10,
    ]);
    return Number(r.rows[0]!.id);
  }

  async claim(worker: string, tasks: string[], limit: number, leaseSeconds: number) {
    const r = await this.pool.query<{ id: string; task: string; payload: Record<string, unknown>; attempts: number; max_attempts: number }>(
      "select id, task, payload, attempts, max_attempts from public.job_claim($1, $2, $3, $4)",
      [worker, tasks, limit, leaseSeconds],
    );
    return r.rows.map((x) => ({ id: Number(x.id), task: x.task, payload: x.payload, attempts: x.attempts, maxAttempts: x.max_attempts }));
  }

  async complete(id: number, worker: string) {
    return (await this.pool.query<{ ok: boolean }>("select public.job_complete($1, $2) as ok", [id, worker])).rows[0]!.ok;
  }

  async fail(id: number, worker: string, error: string) {
    return (await this.pool.query<{ ok: boolean }>("select public.job_fail($1, $2, $3) as ok", [id, worker, error])).rows[0]!.ok;
  }

  async setSchedule(name: string, task: string, everySeconds: number) {
    await this.pool.query("select public.job_schedule_set($1, $2, $3)", [name, task, everySeconds]);
  }

  async tick() {
    return (await this.pool.query<{ n: number }>("select public.job_schedule_tick() as n")).rows[0]!.n;
  }

  async stats(): Promise<JobStats> {
    const x = (await this.pool.query("select * from public.job_stats()")).rows[0]!;
    return {
      ready: Number(x.ready),
      scheduled: Number(x.scheduled),
      running: Number(x.running),
      failed: Number(x.failed),
      oldestReadySeconds: Number(x.oldest_ready_seconds),
    };
  }
}
