/**
 * The migration runner (scripts/migrate.mjs) against fresh real databases. Runs when TEST_DATABASE_URL is set.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { Client } from "pg";
import { afterAll, describe, expect, it } from "vitest";

const run = promisify(execFile);
const URL = process.env.TEST_DATABASE_URL;
const REPO = path.resolve(__dirname, "../..");
const SKIP_SUPABASE_ONLY = ["--skip", "20261210000001_initial_schema.sql"];
const created: string[] = [];
const N = fs.readdirSync(path.join(REPO, "supabase/migrations")).filter((f) => f.endsWith(".sql")).length - 1; // minus the Supabase-only file

async function admin<T>(fn: (c: Client) => Promise<T>) {
  const c = new Client({ connectionString: URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}
async function freshDb() {
  const name = `urithi_mig_${Math.random().toString(36).slice(2, 10)}`;
  await admin((c) => c.query(`create database ${name}`));
  created.push(name);
  const u = new globalThis.URL(URL!);
  u.pathname = `/${name}`;
  return u.toString();
}
async function migrate(dbUrl: string, args: string[]) {
  try {
    const { stdout } = await run("node", ["scripts/migrate.mjs", ...args], { cwd: REPO, env: { ...process.env, DATABASE_URL: dbUrl } });
    return { code: 0, lines: stdout.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) };
  } catch (e: any) {
    return { code: e.code as number, lines: String(e.stdout).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)), stderr: String(e.stderr) };
  }
}
async function q(dbUrl: string, sql: string) {
  const c = new Client({ connectionString: dbUrl });
  await c.connect();
  try {
    return (await c.query(sql)).rows;
  } finally {
    await c.end();
  }
}
function copyMigrations() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "urithi-mig-"));
  for (const f of fs.readdirSync(path.join(REPO, "supabase/migrations"))) fs.copyFileSync(path.join(REPO, "supabase/migrations", f), path.join(dir, f));
  return dir;
}

describe.skipIf(!URL)("migration runner", () => {
  afterAll(async () => {
    for (const name of created) await admin((c) => c.query(`drop database if exists ${name} with (force)`)).catch(() => undefined);
  });

  it("builds a working database from nothing, then does nothing on a second run", async () => {
    const db = await freshDb();
    const first = await migrate(db, ["up", "--create-supabase-roles", ...SKIP_SUPABASE_ONLY]);
    expect(first.code).toBe(0);
    expect(first.lines.at(-1)).toMatchObject({ ok: true, applied: N, alreadyApplied: 0 });
    expect((await q(db, "select intact from public.payout_audit_verify()"))[0].intact).toBe(true);
    expect((await q(db, "select count(*)::int n from public.schema_migrations"))[0].n).toBe(N);
    const second = await migrate(db, ["up", ...SKIP_SUPABASE_ONLY]);
    expect(second.lines.at(-1)).toMatchObject({ ok: true, applied: 0, alreadyApplied: N });
  }, 60_000);

  it("two servers starting at once apply each migration exactly once", async () => {
    const db = await freshDb();
    const [a, b] = await Promise.all([
      migrate(db, ["up", "--create-supabase-roles", ...SKIP_SUPABASE_ONLY]),
      migrate(db, ["up", "--create-supabase-roles", ...SKIP_SUPABASE_ONLY]),
    ]);
    expect([a.code, b.code]).toEqual([0, 0]);
    expect([a.lines.at(-1).applied, b.lines.at(-1).applied].sort()).toEqual([0, N]);
    expect((await q(db, "select count(*)::int n from public.schema_migrations"))[0].n).toBe(N);
  }, 60_000);

  it("refuses to run when an applied migration was edited, and changes nothing", async () => {
    const db = await freshDb();
    const dir = copyMigrations();
    await migrate(db, ["up", "--dir", dir, "--create-supabase-roles", ...SKIP_SUPABASE_ONLY]);
    fs.appendFileSync(path.join(dir, "20261212000001_payouts.sql"), "\n-- quietly edited\n");
    fs.writeFileSync(path.join(dir, "20261231000001_new.sql"), "create table public.should_not_exist (id int);\n");
    const r = await migrate(db, ["up", "--dir", dir, ...SKIP_SUPABASE_ONLY]);
    expect(r.code).toBe(1);
    expect(r.lines.some((l) => /20261212000001_payouts\.sql was edited/.test(l.problem ?? ""))).toBe(true);
    expect(await q(db, "select to_regclass('public.should_not_exist') t")).toEqual([{ t: null }]);
    const status = await migrate(db, ["status", "--dir", dir, ...SKIP_SUPABASE_ONLY]);
    expect(status.code).toBe(1);
  }, 60_000);

  it("refuses when the database has a migration the folder doesn't, or a file was skipped in the past", async () => {
    const db = await freshDb();
    const dir = copyMigrations();
    await migrate(db, ["up", "--dir", dir, "--create-supabase-roles", ...SKIP_SUPABASE_ONLY]);
    fs.renameSync(path.join(dir, "20261220000001_rate_limits.sql"), path.join(dir, "20261220000001_renamed.sql"));
    const r = await migrate(db, ["validate", "--dir", dir, ...SKIP_SUPABASE_ONLY]);
    expect(r.code).toBe(1);
    expect(r.lines.map((l) => l.problem).filter(Boolean).join(" ")).toMatch(/20261220000001_rate_limits\.sql is applied in the database but missing/);
    const gap = await migrate(db, ["validate"]); // initial schema not skipped now: it's older than applied ones
    expect(gap.lines.map((l) => l.problem).filter(Boolean).join(" ")).toMatch(/initial_schema\.sql is older than migrations already applied/);
  }, 60_000);

  it("a failing migration is rolled back completely and not recorded", async () => {
    const db = await freshDb();
    const dir = copyMigrations();
    fs.writeFileSync(path.join(dir, "20261231000001_broken.sql"), "begin;\ncreate table public.half_done (id int);\nselect 1/0;\ncommit;\n");
    fs.writeFileSync(path.join(dir, "20261231000002_after.sql"), "create table public.after_broken (id int);\n");
    const r = await migrate(db, ["up", "--dir", dir, "--create-supabase-roles", ...SKIP_SUPABASE_ONLY]);
    expect(r.code).toBe(1);
    expect(r.lines.find((l) => l.file === "20261231000001_broken.sql")).toMatchObject({ failed: expect.stringMatching(/division by zero/) });
    expect(await q(db, "select to_regclass('public.half_done') t")).toEqual([{ t: null }]);
    expect(await q(db, "select to_regclass('public.after_broken') t")).toEqual([{ t: null }]); // stops at the first failure
    expect((await q(db, "select count(*)::int n from public.schema_migrations"))[0].n).toBe(N);
  }, 60_000);

  it("baselines a database that was set up by hand, without running anything", async () => {
    const db = await freshDb();
    const r = await migrate(db, ["up", "--baseline", ...SKIP_SUPABASE_ONLY]);
    expect(r.lines.at(-1)).toMatchObject({ ok: true, applied: N });
    expect(await q(db, "select to_regclass('public.payouts') t")).toEqual([{ t: null }]);
    expect((await q(db, "select bool_and(baseline) b from public.schema_migrations"))[0].b).toBe(true);
  }, 60_000);

  it("rejects unknown arguments and a missing database address", async () => {
    const bad = await run("node", ["scripts/migrate.mjs", "--nope"], { cwd: REPO }).catch((e) => e);
    expect(bad.code).toBe(2);
    const noUrl = await run("node", ["scripts/migrate.mjs"], { cwd: REPO, env: { ...process.env, DATABASE_URL: "" } }).catch((e) => e);
    expect(noUrl.code).toBe(2);
  });
});
