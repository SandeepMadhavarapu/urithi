#!/usr/bin/env node
/**
 * Load test for the Daraja callback route against a real Postgres, with duplicate deliveries.
 *
 * What it does:
 *  1. Seeds N payouts straight into Postgres, each already sent and waiting for its status answer.
 *  2. Fires the status-result callback for every payout K times (Daraja retries callbacks), spread over
 *     C concurrent connections, at the running production server (`next start`).
 *  3. Fires wrong-secret callbacks to measure how cheaply forged traffic is turned away.
 *  4. Checks the database afterwards: every payout confirmed exactly once, exactly one ledger pair each,
 *     ledger sums to zero. The numbers are only reported if the money checks pass.
 *
 * No request reaches Safaricom: status-result callbacks never call out, and the config points at a
 * placeholder HTTPS host. All data is synthetic.
 *
 * Usage (server must be started with the same env, see docs/LOAD-TEST.md):
 *   node scripts/load-test.mjs --url http://localhost:3100 --payouts 2000 --dupes 5 --connections 50
 */
import autocannon from "autocannon";
import fs from "node:fs";
import os from "node:os";
import pg from "pg";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const URL_BASE = arg("url", "http://localhost:3100");
const N = Number(arg("payouts", 2000));
const K = Number(arg("dupes", 5));
const C = Number(arg("connections", 50));
const OUT = arg("out", "docs/load-test-results.json");
// spread: a payout's K copies are N requests apart. burst: all K copies are sent back to back, so they race.
const ORDER = arg("order", "burst");
const SECRET = process.env.DARAJA_CALLBACK_SECRET;
const DB = process.env.DATABASE_URL;
if (!SECRET || !DB) throw new Error("Set DARAJA_CALLBACK_SECRET and DATABASE_URL (the same values the server runs with)");

const pool = new pg.Pool({ connectionString: DB });
const key = (i) => `payout-LOAD-${String(i).padStart(6, "0")}`;
const qid = (i) => `q-load-${String(i).padStart(6, "0")}`;
const AMOUNT = 1_395_000;

async function seed() {
  // The ledger is append-only even for its owner; clearing an earlier test run needs an administrator
  // session with triggers skipped (replica mode, superuser only). Test data only: payout-LOAD-* keys.
  const admin = await pool.connect();
  try {
    await admin.query("begin");
    await admin.query("set local session_replication_role = replica");
    await admin.query("delete from public.payout_postings where key like 'payout-LOAD-%'");
    await admin.query("delete from public.payouts where key like 'payout-LOAD-%'");
    await admin.query("commit");
  } finally {
    admin.release();
  }
  const at = Date.now() - 60_000;
  const events = (i) => JSON.stringify([
    { at, action: "prepared", detail: "load test" },
  ]);
  for (let start = 0; start < N; start += 500) {
    const rows = [];
    const vals = [];
    for (let i = start; i < Math.min(N, start + 500); i++) {
      const b = vals.length;
      rows.push(`($${b + 1}, $${b + 2}, ${AMOUNT}, $${b + 3}, 'Estate payout', 'prepared', 1, $${b + 4}::jsonb)`);
      vals.push(key(i), `LOAD-${i}`, `2547${String(10_000_000 + i).slice(-8)}`, events(i));
    }
    // The database only accepts new instructions as "prepared"; then move them to "sent, awaiting status" as the
    // admin role (the application role has no direct UPDATE on payouts).
    await pool.query(`insert into public.payouts (key, claim_id, amount_cents, msisdn, remarks, state, version, events) values ${rows.join(",")}`, vals);
  }
  // Walk each payout through the same steps the engine takes, one version at a time: the database only
  // accepts real state changes and an event history that grows (migration 20261219000001).
  const ev = (action) => `events = events || jsonb_build_array(jsonb_build_object('at', ${at}::bigint, 'action', '${action}', 'detail', 'load test'))`;
  await pool.query(`update public.payouts set state = 'sending', version = 2, ${ev("sending")} where key like 'payout-LOAD-%'`);
  await pool.query(`update public.payouts set state = 'submitted', version = 3, ${ev("accepted")} where key like 'payout-LOAD-%'`);
  await pool.query(`update public.payouts set version = 4, status_query_id = 'q-load-' || substr(key, 13), ${ev("status_requested")}
                    where key like 'payout-LOAD-%'`);
}

const body = (i) =>
  JSON.stringify({
    Result: {
      ResultType: 0,
      ResultCode: 0,
      ResultDesc: "The service request is processed successfully.",
      OriginatorConversationID: qid(i),
      ConversationID: `AG_LOAD_${i}`,
      TransactionID: `SBXL${String(i).padStart(6, "0")}`,
      ResultParameters: { ResultParameter: [
        { Key: "TransactionStatus", Value: "Completed" },
        { Key: "Amount", Value: AMOUNT / 100 },
        { Key: "ReceiptNo", Value: `SBXL${String(i).padStart(6, "0")}` },
      ] },
    },
  });

function run(opts) {
  return new Promise((resolve, reject) => {
    const inst = autocannon(opts, (err, res) => (err ? reject(err) : resolve(res)));
    autocannon.track(inst, { renderProgressBar: false, renderResultsTable: false, renderLatencyTable: false });
  });
}

const summary = (r) => ({
  requests: r.requests.total,
  durationSec: Number((r.duration).toFixed(2)),
  reqPerSecAvg: Math.round(r.requests.average),
  latencyMs: { p50: r.latency.p50, p90: r.latency.p90, p99: r.latency.p99, max: r.latency.max },
  status: { "2xx": r["2xx"], "4xx": r["4xx"], "5xx": r["5xx"], errors: r.errors, timeouts: r.timeouts },
});

await seed();
console.log(`Seeded ${N} payouts awaiting status. Firing ${N * K} callbacks (${K} per payout) on ${C} connections...`);

let n = 0;
const callbacks = await run({
  url: URL_BASE,
  connections: C,
  amount: N * K,
  timeout: 30,
  requests: [{
    method: "POST",
    path: `/api/payouts/daraja/status-result/${SECRET}`,
    headers: { "content-type": "application/json" },
    // Every payout gets exactly K deliveries, either spread out or racing each other.
    setupRequest: (req) => ({ ...req, body: body(ORDER === "burst" ? Math.floor(n++ / K) % N : n++ % N) }),
  }],
});

const forged = await run({
  url: URL_BASE,
  connections: C,
  amount: 5_000,
  timeout: 30,
  requests: [{ method: "POST", path: "/api/payouts/daraja/status-result/not-the-secret-0000000000000", headers: { "content-type": "application/json" }, body: body(0) }],
});

// Money checks. A conflict between two simultaneous duplicates is answered and left for the next
// delivery; with K deliveries per payout every payout must still end up confirmed exactly once.
const { rows: [db] } = await pool.query(`
  select
    count(*) filter (where state = 'confirmed')::int as confirmed,
    count(*) filter (where state <> 'confirmed')::int as not_confirmed,
    coalesce(sum((select count(*) from jsonb_array_elements(events) e where e->>'action' = 'confirmed')), 0)::int as confirm_events,
    (select count(*)::int from public.payout_postings where key like 'payout-LOAD-%') as postings,
    (select coalesce(sum(delta_cents), 0)::bigint from public.payout_postings where key like 'payout-LOAD-%') as ledger_sum
  from public.payouts where key like 'payout-LOAD-%'`);
await pool.end();

const checks = {
  everyPayoutConfirmed: db.confirmed === N && db.not_confirmed === 0,
  confirmedExactlyOnceEach: db.confirm_events === N,
  onePairPerPayout: db.postings === 2 * N,
  ledgerBalanced: Number(db.ledger_sum) === 0,
  noServerErrors: callbacks["5xx"] === 0 && callbacks.errors === 0 && forged["5xx"] === 0,
  forgedAllRejected: forged["2xx"] === 0,
};
const result = {
  ranAt: new Date().toISOString(),
  machine: `${os.cpus().length} CPU cores (${os.cpus()[0]?.model.trim()}), ${Math.round(os.totalmem() / 2 ** 30)} GB RAM, server + Postgres + load generator on the same machine`,
  setup: { payouts: N, deliveriesPerPayout: K, duplicateOrder: ORDER, connections: C, store: "Postgres (node-postgres), real migration" },
  callbacks: summary(callbacks),
  forgedCallbacks: summary(forged),
  database: db,
  checks,
  passed: Object.values(checks).every(Boolean),
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.passed) process.exit(1);
