/**
 * Starts Urithi's own job worker inside this server process. Called from instrumentation.ts when
 * URITHI_WORKER=1 and DATABASE_URL is set. Run it on at least one server; running it on several is safe.
 */
import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { databasePool, payoutRuntime, reconcile } from "@/lib/payouts/runtime";
import { PgJobQueue } from "./queue";
import { SCHEDULES, urithiTasks } from "./tasks";
import { startWorker } from "./worker";

export function startUrithiWorker(env: Record<string, string | undefined> = process.env) {
  const pool = databasePool(env);
  if (!pool) {
    console.log(JSON.stringify({ event: "worker_not_started", reason: "URITHI_WORKER=1 needs DATABASE_URL" }));
    return null;
  }
  const rt = payoutRuntime(env);
  const worker = startWorker({
    queue: new PgJobQueue(pool),
    tasks: urithiTasks({ pool, reconcile: (now) => (rt ? reconcile(rt, now) : null) }),
    schedules: SCHEDULES,
    workerId: `${hostname()}:${process.pid}:${randomBytes(3).toString("hex")}`,
  });
  const stop = () => void worker.stop();
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  return worker;
}
