#!/usr/bin/env node
/**
 * Urithi's own database migration runner. Works on any Postgres 16 (Supabase, a managed cloud database,
 * or a server in a partner's data centre).
 *
 *   DATABASE_URL=... node scripts/migrate.mjs [up|status|validate] [--dir supabase/migrations]
 *       [--skip <file>]... [--baseline] [--create-supabase-roles]
 *
 *   up        apply every migration not yet applied, in filename order (default)
 *   status    list each file as applied, pending or skipped; exit 1 if anything is wrong
 *   validate  check applied migrations against the files without changing anything
 *
 * Safety rules (from Flyway, pgmigrate and postgres-migrations):
 *  - One runner at a time: a Postgres advisory lock is held for the whole run, so two servers starting at
 *    once can't both apply a migration.
 *  - Each migration runs in one transaction together with its history row: it is either fully applied and
 *    recorded, or not at all.
 *  - Every applied file is fingerprinted (SHA-256). If an applied file is later edited, or a migration the
 *    database has is missing from the folder, the runner refuses to continue. Fix forward with a new file.
 *  - Forward only: no "down" migrations.
 *  - --baseline records the current files as applied without running them, for a database that was set up
 *    by hand before this runner existed.
 *  - --skip leaves a file out (for example the Supabase-only initial schema on plain Postgres).
 *  - --create-supabase-roles creates anon, authenticated and service_role if missing, as Supabase does.
 *
 * Exit codes: 0 ok, 1 refused (validation problem or failed migration), 2 usage or connection error.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const LOCK_ID = 7_316_642_001; // fixed advisory lock id for Urithi migrations

export function parseArgs(argv) {
  const opts = { command: "up", dir: "supabase/migrations", skip: [], baseline: false, createRoles: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (["up", "status", "validate"].includes(a)) opts.command = a;
    else if (a === "--dir") opts.dir = argv[++i];
    else if (a === "--skip") opts.skip.push(argv[++i]);
    else if (a === "--baseline") opts.baseline = true;
    else if (a === "--create-supabase-roles") opts.createRoles = true;
    else throw new Error(`Unknown argument "${a}"`);
  }
  return opts;
}

/** Reads migration files in order. A file's own top-level begin;/commit; lines are removed: the runner wraps it. */
export function loadMigrations(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((name) => {
      const raw = fs.readFileSync(path.join(dir, name), "utf8");
      const sha256 = crypto.createHash("sha256").update(raw).digest("hex");
      const body = raw.replace(/^\s*begin\s*;\s*$/im, "").replace(/^\s*commit\s*;\s*$(?![\s\S]*^\s*commit\s*;)/im, "");
      return { name, sha256, body };
    });
}

/** Compares files with the history table. Returns a list of problems (empty = consistent). */
export function validate(files, applied, skip) {
  const problems = [];
  const byName = new Map(files.map((f) => [f.name, f]));
  for (const a of applied) {
    const f = byName.get(a.name);
    if (!f) problems.push(`${a.name} is applied in the database but missing from the folder`);
    else if (f.sha256 !== a.sha256) problems.push(`${a.name} was edited after it was applied (fix forward with a new migration)`);
  }
  const appliedNames = new Set(applied.map((a) => a.name));
  const lastApplied = applied.map((a) => a.name).sort().at(-1);
  for (const f of files) {
    if (!appliedNames.has(f.name) && !skip.includes(f.name) && lastApplied && f.name < lastApplied) {
      problems.push(`${f.name} is older than migrations already applied but was never applied itself`);
    }
  }
  return problems;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  if (!process.env.DATABASE_URL) {
    console.error("Set DATABASE_URL.");
    process.exit(2);
  }
  const files = loadMigrations(opts.dir);
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, application_name: "urithi-migrate" });
  const log = (o) => console.log(JSON.stringify(o));
  try {
    await client.connect();
  } catch (e) {
    console.error(`Could not connect: ${e.message}`);
    process.exit(2);
  }
  let code = 0;
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(`create table if not exists public.schema_migrations (
      name text primary key, sha256 text not null, applied_at timestamptz not null default now(),
      duration_ms integer not null, applied_by text not null default current_user, baseline boolean not null default false)`);
    await client.query("alter table public.schema_migrations enable row level security");
    await client.query("revoke all on public.schema_migrations from public");
    for (const r of ["anon", "authenticated"]) {
      const exists = (await client.query("select 1 from pg_roles where rolname = $1", [r])).rowCount;
      if (exists) await client.query(`revoke all on public.schema_migrations from ${r}`);
    }
    const applied = (await client.query("select name, sha256 from public.schema_migrations order by name")).rows;
    const problems = validate(files, applied, opts.skip);
    const appliedNames = new Set(applied.map((a) => a.name));
    const pending = files.filter((f) => !appliedNames.has(f.name) && !opts.skip.includes(f.name));

    if (opts.command !== "up") {
      for (const f of files) {
        log({ file: f.name, state: appliedNames.has(f.name) ? "applied" : opts.skip.includes(f.name) ? "skipped" : "pending" });
      }
      for (const p of problems) log({ problem: p });
      code = problems.length ? 1 : 0;
    } else if (problems.length) {
      for (const p of problems) log({ problem: p });
      log({ ok: false, refused: "the database and the migration files disagree; nothing was changed" });
      code = 1;
    } else {
      if (opts.createRoles) {
        for (const r of ["anon", "authenticated", "service_role"]) {
          const exists = (await client.query("select 1 from pg_roles where rolname = $1", [r])).rowCount;
          if (!exists) await client.query(`create role ${r} nologin`);
        }
      }
      for (const f of pending) {
        const started = Date.now();
        try {
          await client.query("begin");
          if (!opts.baseline) await client.query(f.body);
          await client.query(
            "insert into public.schema_migrations (name, sha256, duration_ms, baseline) values ($1, $2, $3, $4)",
            [f.name, f.sha256, Date.now() - started, opts.baseline],
          );
          await client.query("commit");
          log({ file: f.name, [opts.baseline ? "baselined" : "applied"]: true, ms: Date.now() - started });
        } catch (e) {
          await client.query("rollback").catch(() => undefined);
          log({ file: f.name, failed: e.message, note: "rolled back: this migration made no change" });
          code = 1;
          break;
        }
      }
      if (code === 0) log({ ok: true, applied: pending.length, alreadyApplied: applied.length });
    }
  } catch (e) {
    console.error(e.message);
    code = 2;
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    await client.end().catch(() => undefined);
  }
  process.exit(code);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
