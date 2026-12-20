import { describe, expect, it, vi } from "vitest";
import type { ClaimedJob, JobQueue } from "@/lib/jobs/queue";
import { SCHEDULES, urithiTasks } from "@/lib/jobs/tasks";
import { runJob, startWorker, workOnce } from "@/lib/jobs/worker";
import { metricsAuthorized, renderMetrics } from "@/lib/observability/metrics";

const job = (over: Partial<ClaimedJob> = {}): ClaimedJob => ({ id: 1, task: "t", payload: {}, attempts: 1, maxAttempts: 3, ...over });

function fakeQueue(over: Partial<JobQueue> = {}): JobQueue {
  return {
    add: vi.fn(async () => 1),
    claim: vi.fn(async () => []),
    complete: vi.fn(async () => true),
    fail: vi.fn(async () => true),
    setSchedule: vi.fn(async () => undefined),
    tick: vi.fn(async () => 0),
    stats: vi.fn(async () => ({ ready: 0, scheduled: 0, running: 0, failed: 0, oldestReadySeconds: 0 })),
    ...over,
  };
}

describe("runJob", () => {
  it("completes a job that succeeds", async () => {
    const queue = fakeQueue();
    const logs: Record<string, unknown>[] = [];
    expect(await runJob({ queue, tasks: { t: async () => undefined }, workerId: "w", log: (l) => logs.push(l) }, job())).toBe("done");
    expect(queue.complete).toHaveBeenCalledWith(1, "w");
    expect(logs[0]).toMatchObject({ event: "job", outcome: "done" });
  });

  it("reports a lost lease", async () => {
    const queue = fakeQueue({ complete: vi.fn(async () => false) });
    expect(await runJob({ queue, tasks: { t: async () => undefined }, workerId: "w", log: () => undefined }, job())).toBe("lost");
  });

  it("fails a job that throws, with retry or for good, and never throws itself", async () => {
    const logs: Record<string, unknown>[] = [];
    const queue = fakeQueue({ fail: vi.fn(async () => Promise.reject(new Error("db down"))) });
    const tasks = { t: async () => Promise.reject(new Error("boom")), s: async () => Promise.reject("plain") };
    const opts = { queue, tasks, workerId: "w", log: (l: Record<string, unknown>) => logs.push(l) };
    expect(await runJob(opts, job())).toBe("failed");
    expect(await runJob(opts, job({ task: "s", attempts: 3 }))).toBe("failed");
    expect(await runJob(opts, job({ task: "missing" }))).toBe("failed");
    expect(logs.map((l) => [l.outcome, l.error])).toEqual([
      ["will_retry", "boom"],
      ["failed_for_good", "plain"],
      ["will_retry", "no handler for task missing"],
    ]);
  });

  it("fails a task that runs past half its lease", async () => {
    vi.useFakeTimers();
    const queue = fakeQueue();
    const p = runJob({ queue, tasks: { t: () => new Promise(() => undefined) }, workerId: "w", leaseSeconds: 10, log: () => undefined }, job());
    await vi.advanceTimersByTimeAsync(5_001);
    expect(await p).toBe("failed");
    expect(queue.fail).toHaveBeenCalledWith(1, "w", "timed out after 5000 ms");
    vi.useRealTimers();
  });

  it("uses console logging and a 300 s lease by default", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await runJob({ queue: fakeQueue(), tasks: { t: async () => undefined }, workerId: "w" }, job());
    expect(JSON.parse(spy.mock.calls[0]![0])).toMatchObject({ event: "job", outcome: "done" });
    spy.mockRestore();
  });
});

describe("workOnce and startWorker", () => {
  it("ticks schedules, claims for its own tasks and runs them", async () => {
    const queue = fakeQueue({ claim: vi.fn(async () => [job(), job({ id: 2 })]) });
    const ran: number[] = [];
    const n = await workOnce({ queue, tasks: { t: async (_p, j) => void ran.push(j.id) }, workerId: "w", log: () => undefined });
    expect(n).toBe(2);
    expect(queue.tick).toHaveBeenCalled();
    expect(queue.claim).toHaveBeenCalledWith("w", ["t"], 2, 300);
    expect(ran).toEqual([1, 2]);
  });

  it("registers schedules once, backs off on errors up to a minute, and stops", async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const queue = fakeQueue({
      tick: vi.fn(async () => {
        calls++;
        if (calls <= 7) throw new Error("database down");
        if (calls === 8) return 0;
        throw "not an Error";
      }),
    });
    let stop!: () => Promise<void>;
    let finished!: () => void;
    const stopped = new Promise<void>((r) => (finished = r));
    const logs: Record<string, unknown>[] = [];
    const w = startWorker({
      queue,
      tasks: { t: async () => undefined },
      schedules: [{ name: "a", task: "t", everySeconds: 60 }],
      workerId: "w",
      pollMs: 1_000,
      log: (l) => logs.push(l),
      sleep: async (ms) => {
        sleeps.push(ms);
        if (sleeps.length === 9) void stop().then(finished);
      },
    });
    stop = w.stop;
    await stopped;
    expect(queue.setSchedule).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 1_000, 1_000]);
    expect(logs.at(-2)).toMatchObject({ event: "worker_error", error: "not an Error" });
    expect(logs.at(-1)).toEqual({ event: "worker_stopped", worker: "w" });
  });

  it("keeps working without sleeping while there are jobs, and uses real timers and console by default", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    let n = 0;
    const queue = fakeQueue({ claim: vi.fn(async () => (n++ < 2 ? [job({ id: n })] : [])) });
    const w = startWorker({ queue, tasks: { t: async () => undefined }, workerId: "w", pollMs: 5 });
    await new Promise((r) => setTimeout(r, 30));
    await w.stop();
    expect(n).toBeGreaterThanOrEqual(3);
    expect(spy.mock.calls.map((c) => JSON.parse(c[0]).event)).toContain("worker_started");
    spy.mockRestore();
  });

  it("re-registers schedules every 10 minutes so a wiped schedule table heals", async () => {
    let t = 0;
    const queue = fakeQueue();
    const logs: Record<string, unknown>[] = [];
    let w!: { stop: () => Promise<void> };
    let ticks = 0;
    let stopping!: Promise<void>;
    const sleep = async () => {
      t += 300_000; // five minutes per idle loop
      if (++ticks === 4) stopping = w.stop();
    };
    w = startWorker({ queue, tasks: {}, schedules: [{ name: "a", task: "t", everySeconds: 60 }], workerId: "w", log: (l) => logs.push(l), sleep, now: () => t });
    await new Promise((r) => setTimeout(r, 10));
    await stopping;
    expect(queue.setSchedule).toHaveBeenCalledTimes(2); // at 0 and at 10 minutes
    expect(logs.filter((l) => l.event === "worker_started")).toHaveLength(1);
  });

  it("does not sleep after an error if it was told to stop meanwhile", async () => {
    let w!: { stop: () => Promise<void> };
    let stopping!: Promise<void>;
    const sleep = vi.fn(async () => undefined);
    const queue = fakeQueue({
      tick: vi.fn(async () => {
        await Promise.resolve();
        stopping = w.stop();
        throw new Error("down");
      }),
    });
    w = startWorker({ queue, tasks: {}, workerId: "w", log: () => undefined, sleep });
    await new Promise((r) => setTimeout(r, 0));
    await stopping;
    expect(sleep).not.toHaveBeenCalled();
  });

  it("uses a 5 s poll by default", async () => {
    vi.useFakeTimers();
    const queue = fakeQueue();
    const w = startWorker({ queue, tasks: {}, workerId: "w", log: () => undefined });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(queue.tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2);
    expect(queue.tick).toHaveBeenCalledTimes(2);
    const stopped = w.stop();
    await vi.advanceTimersByTimeAsync(5_001);
    await stopped;
    vi.useRealTimers();
  });
});

describe("Urithi tasks", () => {
  const pool = (rows: Record<string, unknown[]>) =>
    ({
      query: vi.fn(async (sql: string) => ({ rows: Object.entries(rows).find(([k]) => sql.includes(k))?.[1] ?? [] })),
    }) as never;

  it("has the three schedules", () => {
    expect(SCHEDULES.map((s) => [s.task, s.everySeconds])).toEqual([
      ["payouts.reconcile", 60],
      ["rate_limits.sweep", 300],
      ["audit.check", 900],
    ]);
  });

  it("reconcile does nothing when payouts are off, and logs only real actions", async () => {
    const logs: Record<string, unknown>[] = [];
    const off = urithiTasks({ pool: pool({}), reconcile: () => null, log: (l) => logs.push(l) });
    await off["payouts.reconcile"]({}, job());
    const quiet = urithiTasks({ pool: pool({}), reconcile: async () => [], log: (l) => logs.push(l) });
    await quiet["payouts.reconcile"]({}, job());
    const busy = urithiTasks({ pool: pool({}), reconcile: async () => [{ key: "k", outcome: "status_requested" }], log: (l) => logs.push(l) });
    await busy["payouts.reconcile"]({}, job());
    expect(logs).toEqual([{ event: "reconciled", actions: ["status_requested"] }]);
  });

  it("sweeps rate limits", async () => {
    const p = pool({});
    await urithiTasks({ pool: p, reconcile: () => null })["rate_limits.sweep"]({}, job());
    expect((p as unknown as { query: ReturnType<typeof vi.fn> }).query).toHaveBeenCalledWith("select public.rate_limit_sweep()");
  });

  it("audit check passes on a clean database and alerts on any problem", async () => {
    const clean = pool({ payout_audit_verify: [{ intact: true, head_matches: true, first_bad_seq: null }], payout_integrity: [] });
    await urithiTasks({ pool: clean, reconcile: () => null })["audit.check"]({}, job());
    const cases: Record<string, unknown[]>[] = [
      { payout_audit_verify: [{ intact: false, head_matches: true, first_bad_seq: 4 }], payout_integrity: [] },
      { payout_audit_verify: [{ intact: true, head_matches: false, first_bad_seq: null }], payout_integrity: [] },
      { payout_audit_verify: [{ intact: true, head_matches: true, first_bad_seq: null }], payout_integrity: [{ problem: "unbalanced ledger", n: 1 }] },
    ];
    for (const c of cases) {
      const logs: Record<string, unknown>[] = [];
      await expect(urithiTasks({ pool: pool(c), reconcile: () => null, log: (l) => logs.push(l) })["audit.check"]({}, job())).rejects.toThrow(/audit check/);
      expect(logs[0]?.event).toBe("audit_alert");
    }
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await expect(urithiTasks({ pool: pool(cases[0]!), reconcile: () => null })["audit.check"]({}, job())).rejects.toThrow();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("metrics", () => {
  const token = "t".repeat(32);
  it("accepts only the exact bearer token, and never a short one", () => {
    expect(metricsAuthorized(`Bearer ${token}`, token)).toBe(true);
    expect(metricsAuthorized(`Bearer ${token}x`, token)).toBe(false);
    expect(metricsAuthorized(`Bearer ${"u".repeat(32)}`, token)).toBe(false);
    expect(metricsAuthorized(token, token)).toBe(false);
    expect(metricsAuthorized(null, token)).toBe(false);
    expect(metricsAuthorized("Bearer short", "short")).toBe(false);
    expect(metricsAuthorized("Bearer x", undefined)).toBe(false);
  });

  it("renders Prometheus text with only what was measured", () => {
    const minimal = renderMetrics({ uptimeSeconds: 5, memoryBytes: 100, databaseUp: false });
    expect(minimal).toContain("urithi_up 1\n");
    expect(minimal).toContain("urithi_database_up 0\n");
    expect(minimal).not.toContain("urithi_jobs");
    const full = renderMetrics({
      uptimeSeconds: Number.NaN,
      memoryBytes: 1,
      databaseUp: true,
      jobs: { ready: 1, scheduled: 2, running: 3, failed: 4, oldestReadySeconds: 5.5 },
      payoutsByState: { review: 1, confirmed: 2, 'we"ird\\\n': 3 },
      auditChainIntact: false,
      integrityProblems: 0,
      rateLimitBuckets: 9,
    });
    expect(full).toContain("urithi_process_uptime_seconds 0\n");
    expect(full).toContain('urithi_jobs{state="running"} 3\n');
    expect(full).toContain("urithi_jobs_failed 4\n");
    expect(full).toContain("urithi_jobs_oldest_ready_seconds 5.5\n");
    expect(full).toContain('urithi_payouts{state="confirmed"} 2\nurithi_payouts{state="review"} 1\nurithi_payouts{state="we\\"ird\\\\\\n"} 3\n');
    expect(full).toContain("urithi_audit_chain_intact 0\n");
    expect(full).toContain("urithi_integrity_problems 0\n");
    expect(full).toContain("urithi_rate_limit_buckets 9\n");
    expect(renderMetrics({ uptimeSeconds: 1, memoryBytes: 1, databaseUp: true, auditChainIntact: true })).toContain("urithi_audit_chain_intact 1\n");
    expect(full.match(/# TYPE \S+ gauge/g)?.length).toBe(11);
  });
});
