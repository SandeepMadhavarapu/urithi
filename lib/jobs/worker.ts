/**
 * The job worker: claims jobs from Urithi's own queue and runs them. It runs inside our own server
 * (see instrumentation.ts) or as its own process, so scheduled work does not depend on any hosting
 * company's cron.
 *
 * Rules:
 *  - Every task must be safe to run twice (a crashed worker's job is picked up again after its lease).
 *  - A task that throws is retried with backoff by the database; after max_attempts it is kept as failed.
 *  - A task that runs past its time limit counts as failed and is retried later.
 *  - Logs are one JSON line each, with no personal data: task name, job id, attempt, outcome, duration.
 */
import type { ClaimedJob, JobQueue } from "./queue";

export type Task = (payload: Record<string, unknown>, job: ClaimedJob) => Promise<void>;
export type Schedule = { name: string; task: string; everySeconds: number };
export type WorkerOptions = {
  queue: JobQueue;
  tasks: Record<string, Task>;
  schedules?: Schedule[];
  workerId: string;
  concurrency?: number;
  leaseSeconds?: number;
  log?: (line: Record<string, unknown>) => void;
};

const defaultLog = (line: Record<string, unknown>) => console.log(JSON.stringify(line));

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Runs one job and reports the outcome to the queue. Never throws. */
export async function runJob(opts: WorkerOptions, job: ClaimedJob): Promise<"done" | "failed" | "lost"> {
  const log = opts.log ?? defaultLog;
  const started = Date.now();
  const task = opts.tasks[job.task];
  try {
    if (!task) throw new Error(`no handler for task ${job.task}`);
    // Finish well inside the lease so another worker never runs the same job at the same time.
    await withTimeout(task(job.payload, job), ((opts.leaseSeconds ?? 300) * 1000) / 2);
    const ok = await opts.queue.complete(job.id, opts.workerId);
    log({ event: "job", task: job.task, id: job.id, attempt: job.attempts, outcome: ok ? "done" : "lost", ms: Date.now() - started });
    return ok ? "done" : "lost";
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const final = job.attempts >= job.maxAttempts;
    await opts.queue.fail(job.id, opts.workerId, message).catch(() => false);
    log({ event: "job", task: job.task, id: job.id, attempt: job.attempts, outcome: final ? "failed_for_good" : "will_retry", error: message.slice(0, 300), ms: Date.now() - started });
    return "failed";
  }
}

/** One pass: enqueue due schedules, claim what's ready, run it. Returns the number of jobs run. */
export async function workOnce(opts: WorkerOptions): Promise<number> {
  await opts.queue.tick();
  const jobs = await opts.queue.claim(opts.workerId, Object.keys(opts.tasks), opts.concurrency ?? 2, opts.leaseSeconds ?? 300);
  await Promise.all(jobs.map((j) => runJob(opts, j)));
  return jobs.length;
}

/** Registers schedules (again every 10 minutes), then works until stop() is called. Errors (e.g. database down) back off and retry. */
export function startWorker(opts: WorkerOptions & { pollMs?: number; sleep?: (ms: number) => Promise<void>; now?: () => number }) {
  const log = opts.log ?? defaultLog;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pollMs = opts.pollMs ?? 5_000;
  const now = opts.now ?? Date.now;
  let running = true;
  const done = (async () => {
    // Schedules are re-registered every 10 minutes, so a wiped or restored schedules table heals itself.
    let registeredAt = -Infinity;
    let announced = false;
    let backoff = pollMs;
    while (running) {
      try {
        if (now() - registeredAt >= 600_000) {
          for (const s of opts.schedules ?? []) await opts.queue.setSchedule(s.name, s.task, s.everySeconds);
          registeredAt = now();
          if (!announced) log({ event: "worker_started", worker: opts.workerId, tasks: Object.keys(opts.tasks) });
          announced = true;
        }
        const n = await workOnce(opts);
        backoff = pollMs;
        if (n === 0 && running) await sleep(pollMs);
      } catch (e) {
        log({ event: "worker_error", error: (e instanceof Error ? e.message : String(e)).slice(0, 300), retryInMs: backoff });
        if (running) await sleep(backoff);
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
    log({ event: "worker_stopped", worker: opts.workerId });
  })();
  return {
    stop: async () => {
      running = false;
      await done;
    },
  };
}
