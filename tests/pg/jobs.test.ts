/**
 * Urithi's own job queue against a real Postgres. Runs when TEST_DATABASE_URL is set.
 */
import { Client, Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PgJobQueue } from "@/lib/jobs/queue";
import { SCHEDULES, urithiTasks } from "@/lib/jobs/tasks";
import { startWorker, workOnce } from "@/lib/jobs/worker";

const URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL)("Postgres job queue", () => {
  const pool = new Pool({ connectionString: URL, max: 20 });
  const q = new PgJobQueue(pool);
  const sql = async (text: string, params: unknown[] = []) => (await pool.query(text, params)).rows;

  beforeEach(async () => {
    await sql("truncate public.jobs; delete from public.job_schedules");
  });
  afterAll(async () => {
    await sql("truncate public.jobs; delete from public.job_schedules");
    await pool.end();
  });

  it("adds jobs, and a waiting job key is only added once", async () => {
    const a = await q.add("t.one", { n: 1 }, { key: "k1" });
    const b = await q.add("t.one", { n: 2 }, { key: "k1" });
    const c = await q.add("t.one");
    expect(a).toBe(b);
    expect(c).not.toBe(a);
    expect(await sql("select payload from public.jobs where id = $1", [a])).toEqual([{ payload: { n: 1 } }]);
    await expect(q.add("Bad Task!")).rejects.toThrow(/check constraint/);
  });

  it("20 workers racing for 200 jobs: every job is claimed exactly once", async () => {
    await sql("insert into public.jobs (task) select 'race' from generate_series(1, 200)");
    const seen: number[] = [];
    await Promise.all(
      Array.from({ length: 20 }, async (_, w) => {
        for (;;) {
          const got = await q.claim(`w${w}`, ["race"], 7, 60);
          if (!got.length) return;
          seen.push(...got.map((j) => j.id));
        }
      }),
    );
    expect(seen.length).toBe(200);
    expect(new Set(seen).size).toBe(200);
  });

  it("only claims ready jobs for the tasks asked, and a running job is not claimed twice", async () => {
    await q.add("a");
    await q.add("a", {}, { runAt: new Date(Date.now() + 3_600_000) });
    await q.add("b");
    const first = await q.claim("w1", ["a"], 10, 60);
    expect(first.map((j) => j.task)).toEqual(["a"]);
    expect(first[0]).toMatchObject({ attempts: 1, maxAttempts: 10 });
    expect(await q.claim("w2", ["a"], 10, 60)).toEqual([]);
  });

  it("a crashed worker's job is picked up again once its lease runs out", async () => {
    const id = await q.add("lease");
    await q.claim("dead", ["lease"], 1, 60);
    await sql("update public.jobs set locked_until = clock_timestamp() - interval '1 second' where id = $1", [id]);
    const again = await q.claim("alive", ["lease"], 1, 60);
    expect(again.map((j) => [j.id, j.attempts])).toEqual([[id, 2]]);
    expect(await q.complete(id, "dead")).toBe(false); // the dead worker can't finish it any more
    expect(await q.complete(id, "alive")).toBe(true);
    expect(await sql("select 1 from public.jobs where id = $1", [id])).toEqual([]);
  });

  it("failures back off, then stay as failed after the last attempt", async () => {
    const id = await q.add("flaky", {}, { maxAttempts: 2 });
    await q.claim("w", ["flaky"], 1, 60);
    expect(await q.fail(id, "other", "x")).toBe(false);
    expect(await q.fail(id, "w", "boom")).toBe(true);
    let row = (await sql("select run_at > clock_timestamp() as later, failed_at, last_error from public.jobs where id = $1", [id]))[0];
    expect(row).toMatchObject({ later: true, failed_at: null, last_error: "boom" });
    await sql("update public.jobs set run_at = clock_timestamp() where id = $1", [id]);
    await q.claim("w", ["flaky"], 1, 60);
    await q.fail(id, "w", "x".repeat(5000));
    row = (await sql("select failed_at is not null as failed, length(last_error) as len from public.jobs where id = $1", [id]))[0];
    expect(row).toEqual({ failed: true, len: 2000 });
    await sql("update public.jobs set run_at = clock_timestamp() where id = $1", [id]);
    expect(await q.claim("w", ["flaky"], 1, 60)).toEqual([]); // a failed job is never claimed again
    expect((await q.stats()).failed).toBe(1);
  });

  it("refuses bad claim arguments", async () => {
    await expect(q.claim("", ["a"], 1, 60)).rejects.toThrow(/bad claim/);
    await expect(q.claim("w", ["a"], 0, 60)).rejects.toThrow(/bad claim/);
    await expect(q.claim("w", ["a"], 1, 1)).rejects.toThrow(/bad claim/);
  });

  it("10 workers ticking a due schedule at once enqueue it exactly once", async () => {
    await q.setSchedule("every.min", "tick.task", 60);
    await q.setSchedule("every.min", "tick.task", 120); // changing it keeps one row
    const counts = await Promise.all(Array.from({ length: 10 }, () => q.tick()));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1);
    expect(await sql("select task, job_key from public.jobs")).toEqual([{ task: "tick.task", job_key: "schedule:every.min" }]);
    const s = (await sql("select every_seconds, next_run_at > clock_timestamp() as later from public.job_schedules"))[0];
    expect(s).toEqual({ every_seconds: 120, later: true });
    expect(await q.tick()).toBe(0);
    await expect(q.setSchedule("x", "y", 1)).rejects.toThrow(/check constraint/);
  });

  it("reports stats", async () => {
    await q.add("s1");
    await q.add("s2", {}, { runAt: new Date(Date.now() + 60_000) });
    await q.add("s3");
    await q.claim("w", ["s3"], 1, 60);
    await sql("update public.jobs set run_at = clock_timestamp() - interval '30 seconds' where task = 's1'");
    const st = await q.stats();
    expect(st).toMatchObject({ ready: 1, scheduled: 1, running: 1, failed: 0 });
    expect(st.oldestReadySeconds).toBeGreaterThanOrEqual(29);
  });

  it("wakes listeners with NOTIFY when a job is added", async () => {
    const c = new Client({ connectionString: URL });
    await c.connect();
    await c.query("listen urithi_jobs");
    const got = new Promise<string>((r) => c.on("notification", (n) => r(n.payload!)));
    await q.add("notify.me");
    expect(await got).toBe("notify.me");
    await c.end();
  });

  it("is closed to the public roles", async () => {
    const c = await pool.connect();
    try {
      await c.query("begin; set local role anon");
      await expect(c.query("select public.job_add('x')")).rejects.toThrow(/permission denied/);
    } finally {
      await c.query("rollback");
      c.release();
    }
    const grants = await sql("select count(*)::int n from information_schema.role_table_grants where table_name in ('jobs','job_schedules') and grantee in ('anon','authenticated')");
    expect(grants[0].n).toBe(0);
  });

  it("the real tasks run end to end on the real database", async () => {
    const logs: Record<string, unknown>[] = [];
    const tasks = urithiTasks({ pool, reconcile: () => null, log: (l) => logs.push(l) });
    const opts = { queue: q, tasks, workerId: "e2e", log: (l: Record<string, unknown>) => logs.push(l) };
    for (const s of SCHEDULES) await q.setSchedule(s.name, s.task, s.everySeconds);
    expect(await workOnce({ ...opts, concurrency: 10 })).toBe(3);
    expect(logs.filter((l) => l.event === "job").map((l) => l.outcome)).toEqual(["done", "done", "done"]);
    expect(await sql("select count(*)::int n from public.jobs")).toEqual([{ n: 0 }]);
  });

  it("a started worker registers schedules and runs them, then stops cleanly", async () => {
    const ran: string[] = [];
    const w = startWorker({
      queue: q,
      tasks: { "w.task": async () => void ran.push("w.task") },
      schedules: [{ name: "w.sched", task: "w.task", everySeconds: 3600 }],
      workerId: "loop",
      pollMs: 20,
      log: () => undefined,
    });
    for (let i = 0; i < 100 && !ran.length; i++) await new Promise((r) => setTimeout(r, 20));
    await w.stop();
    expect(ran).toEqual(["w.task"]);
  });
});
