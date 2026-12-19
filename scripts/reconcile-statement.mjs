#!/usr/bin/env node
/**
 * Daily reconciliation: match the M-PESA organisation statement against the payout ledger.
 *
 *   DATABASE_URL=... node scripts/reconcile-statement.mjs statement.csv [--from 2026-12-01 --to 2026-12-02]
 *
 * Export the statement as CSV from the M-PESA organisation portal (org.ke.m-pesa.com) for the same period.
 * Only payouts whose money moved (confirmed, or later sent to review with a receipt) are compared.
 * Prints a JSON report. Exit 0 = every shilling matches, 1 = discrepancies found, 2 = usage or input error.
 * Needs Node 22.18 or later (it loads the TypeScript matcher directly).
 */
import fs from "node:fs";
import pg from "pg";
import { parseStatementCsv, reconcileStatement } from "../lib/payouts/statement.ts";

const file = process.argv[2];
const opt = (n) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
if (!file || !process.env.DATABASE_URL) {
  console.error("Usage: DATABASE_URL=... node scripts/reconcile-statement.mjs statement.csv [--from YYYY-MM-DD --to YYYY-MM-DD]");
  process.exit(2);
}

let statement;
try {
  statement = parseStatementCsv(fs.readFileSync(file, "utf8"));
} catch (e) {
  console.error(`Could not read the statement: ${e.message}`);
  process.exit(2);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, statement_timeout: 60_000 });
try {
  await client.connect();
  const { rows } = await client.query(
    `select key, receipt, amount_cents from public.payouts
      where receipt is not null and state in ('confirmed', 'review')
        and ($1::date is null or updated_at >= $1::date) and ($2::date is null or updated_at < $2::date + 1)
      order by key`,
    [opt("from") ?? null, opt("to") ?? null],
  );
  const report = reconcileStatement(
    rows.map((r) => ({ key: r.key, receipt: r.receipt, amountCents: Number(r.amount_cents) })),
    statement,
  );
  console.log(JSON.stringify({ statementLines: statement.length, ledgerPayouts: rows.length, ...report }, null, 2));
  process.exitCode = report.clean ? 0 : 1;
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
} finally {
  await client.end().catch(() => undefined);
}
