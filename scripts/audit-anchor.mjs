#!/usr/bin/env node
/**
 * Anchors the payout audit chain outside the database, and checks old anchors against it.
 *
 *   node scripts/audit-anchor.mjs anchor --file anchors/audit-anchors.jsonl
 *     Verifies the whole chain, then appends {seq, hash, at} of the current head to the file.
 *     Refuses to anchor a broken chain.
 *
 *   node scripts/audit-anchor.mjs check --file anchors/audit-anchors.jsonl
 *     Verifies the chain, then checks that every saved anchor still matches it. A chain rebuilt by someone
 *     with admin rights verifies on its own, but no longer matches the anchors saved before the rebuild.
 *
 * Needs AUDIT_DATABASE_URL: a connection that can only run the audit functions (role urithi_auditor).
 * Exit code 0 = intact, 1 = tampering or mismatch found, 2 = usage or connection error.
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const [mode] = process.argv.slice(2);
const fileArg = process.argv.indexOf("--file");
const file = fileArg > 0 ? process.argv[fileArg + 1] : "anchors/audit-anchors.jsonl";
const url = process.env.AUDIT_DATABASE_URL;

if (!["anchor", "check"].includes(mode) || !url) {
  console.error("Usage: AUDIT_DATABASE_URL=... node scripts/audit-anchor.mjs anchor|check [--file path]");
  process.exit(2);
}

const client = new pg.Client({ connectionString: url, statement_timeout: 60_000 });
const fail = (msg) => {
  console.log(JSON.stringify({ ok: false, problem: msg }));
  process.exitCode = 1;
};

try {
  await client.connect();
  const v = (await client.query("select * from public.payout_audit_verify()")).rows[0];
  if (!v.intact) {
    fail(`audit chain broken at seq ${v.first_bad_seq ?? "(head)"}`);
  } else if (mode === "anchor") {
    const head = (await client.query("select * from public.payout_audit_anchor()")).rows[0];
    const line = { seq: Number(head.seq), hash: head.hash, at: new Date(Number(head.at_us) / 1000 || Date.now()).toISOString(), anchoredAt: new Date().toISOString() };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${JSON.stringify(line)}\n`);
    console.log(JSON.stringify({ ok: true, anchored: line, rowsVerified: Number(v.rows_checked) }));
  } else {
    const anchors = fs.existsSync(file)
      ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
      : [];
    const mismatched = [];
    for (const a of anchors) {
      const h = (await client.query("select public.payout_audit_hash_at($1) h", [a.seq])).rows[0].h;
      if (h !== a.hash) mismatched.push({ seq: a.seq, saved: a.hash, now: h });
    }
    if (mismatched.length) fail(`${mismatched.length} of ${anchors.length} anchors no longer match: ${JSON.stringify(mismatched.slice(0, 3))}`);
    else console.log(JSON.stringify({ ok: true, anchorsChecked: anchors.length, rowsVerified: Number(v.rows_checked) }));
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 2;
} finally {
  await client.end().catch(() => undefined);
}
