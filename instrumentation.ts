/**
 * Runs once when the server starts. With URITHI_WORKER=1 (and DATABASE_URL), this server also runs
 * Urithi's background jobs from our own Postgres queue: payout reconciliation, rate-limit clean-up and
 * audit checks. Off by default, so serverless hosts are unaffected.
 */
export async function register() {
  // Written exactly like this so the Edge bundle leaves the Node-only worker out.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
