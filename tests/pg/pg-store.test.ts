/**
 * The payout engine on a real Postgres, using the real migration.
 *
 * Runs when TEST_DATABASE_URL is set (CI starts a postgres:16 service; locally any throwaway database works).
 * The database must already have supabase/migrations/20261212000001_payouts.sql applied.
 *
 *  1. Store contract: the Postgres store behaves like the in-memory one the unit tests use.
 *  2. Schema guards: the database itself refuses bad money rows, even if application code is wrong.
 *  3. Concurrency: many workers on separate connections race on the same payout. The provider is asked to
 *     send exactly once, and the ledger gets exactly one balanced pair.
 */
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PayoutInstruction, SubmitOutcome } from "@/lib/integrations/daraja";
import { parseResultCallback } from "@/lib/integrations/daraja";
import { PgPayoutStore } from "@/lib/payouts/pg-store";
import {
  type Payout,
  PayoutConflictError,
  preparePayout,
  reconcilePayouts,
  recordProviderReport,
  recordStatusRequested,
  recordStatusResult,
  sendPayout,
} from "@/lib/payouts/service";
import { b2cResult } from "../integrations/fakes";

const URL = process.env.TEST_DATABASE_URL;
const T0 = Date.UTC(2026, 11, 14, 9);
const ins = (n: number): PayoutInstruction => ({ key: `payout-UR-${8400 + n}-a`, amountCents: 13_950_00, msisdn: `2547123454${String(n).padStart(2, "0")}`, remarks: "Estate payout" });

describe.skipIf(!URL)("payout store on Postgres", () => {
  let pool: Pool;
  let store: PgPayoutStore;

  beforeAll(() => {
    pool = new Pool({ connectionString: URL, max: 40 });
    store = new PgPayoutStore(pool);
  });
  afterAll(() => pool.end());
  // The ledger refuses UPDATE/DELETE/TRUNCATE even for its owner. Only an administrator deliberately
  // skipping triggers (replica mode, superuser only) can reset or damage it, which is what these helpers do.
  const asAdmin = async (sql: string, params: unknown[] = []) => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query(sql, params);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  };
  beforeEach(() => asAdmin("truncate public.payout_postings, public.payouts"));

  const ledger = async () => (await pool.query<{ n: string; sum: string | null }>("select count(*) n, sum(delta_cents) sum from public.payout_postings")).rows[0]!;

  describe("store contract", () => {
    it("creates once, reads back exactly, and finds by status query", async () => {
      expect(await store.get("payout-none-1")).toBeUndefined();
      expect(await store.getByStatusQuery("q-none")).toBeUndefined();
      const p = await preparePayout(store, "UR-8401", ins(1), T0);
      expect(await store.create(p)).toBe(false);
      expect(await store.get(p.key)).toEqual(p);

      const sent = await sendPayout(store, p.key, async (i) => ({ kind: "accepted", conversationId: "AG_1", originatorConversationId: i.key }), T0);
      const asked = await recordStatusRequested(store, p.key, "q-1", T0 + 1);
      expect(sent.conversationId).toBe("AG_1");
      expect(await store.getByStatusQuery("q-1")).toEqual(asked);
      expect((await store.list(["submitted"])).map((x) => x.key)).toEqual([p.key]);
      expect(await store.list(["confirmed"])).toEqual([]);
    });

    it("compare-and-set refuses a stale version", async () => {
      const p = await preparePayout(store, "UR-8402", ins(2), T0);
      const next: Payout = { ...p, state: "sending", version: 2 };
      expect(await store.update(p.key, 1, next)).toEqual(next);
      expect(await store.update(p.key, 1, { ...next, version: 2 })).toBeUndefined(); // someone else already moved it
      expect(await store.update(p.key, 2, { ...next, version: 9 })).toBeUndefined(); // versions only go up by one
    });

    it("settles atomically: both entries and the confirmed state, or nothing", async () => {
      const i3 = ins(3);
      await preparePayout(store, "UR-8403", i3, T0);
      await sendPayout(store, i3.key, async () => ({ kind: "accepted", conversationId: "AG_3", originatorConversationId: i3.key }), T0);
      const asked = await recordStatusRequested(store, i3.key, "q-3", T0 + 1);
      // Stale version, wrong query and missing receipt are refused before anything is written.
      await expect(store.settle({ ...asked, version: asked.version - 1 }, "SBXPG0003", T0 + 2)).rejects.toBeInstanceOf(PayoutConflictError);
      await expect(store.settle({ ...asked, statusQueryId: "q-wrong" }, "SBXPG0003", T0 + 2)).rejects.toBeInstanceOf(PayoutConflictError);
      await expect(store.settle(asked, "  ", T0 + 2)).rejects.toBeInstanceOf(PayoutConflictError);
      await expect(store.settle({ ...asked, statusQueryId: undefined }, "SBXPG0003", T0 + 2)).rejects.toBeInstanceOf(PayoutConflictError); // never asked
      expect(await ledger()).toEqual({ n: "0", sum: null });
      const done = await store.settle(asked, "SBXPG0003", T0 + 2);
      expect(done).toMatchObject({ state: "confirmed", receipt: "SBXPG0003", version: asked.version + 1 });
      expect(await store.postings(i3.key)).toEqual([
        { key: i3.key, account: `beneficiary:${i3.key}`, deltaCents: 1_395_000 },
        { key: i3.key, account: "estate:UR-8403", deltaCents: -1_395_000 },
      ]);
      // Exact replay: no new rows. Another receipt: refused.
      expect((await store.settle(done, "SBXPG0003", T0 + 3)).version).toBe(done.version);
      await expect(store.settle(done, "SBXOTHER9", T0 + 3)).rejects.toBeInstanceOf(PayoutConflictError);
      expect(await ledger()).toEqual({ n: "2", sum: "0" });
    });

    it("restores a pair lost after confirmation, but refuses to build on partial entries", async () => {
      const i7 = ins(7);
      await preparePayout(store, "UR-8407", i7, T0);
      await sendPayout(store, i7.key, async () => ({ kind: "accepted", conversationId: "AG_7", originatorConversationId: i7.key }), T0);
      const done = await store.settle(await recordStatusRequested(store, i7.key, "q-7", T0 + 1), "SBXPG0007", T0 + 2);
      await asAdmin("delete from public.payout_postings where key = $1", [i7.key]);
      const repaired = await store.settle(done, "SBXPG0007", T0 + 3);
      expect(repaired.events.at(-1)!.action).toBe("ledger_repaired");
      expect(await ledger()).toEqual({ n: "2", sum: "0" });
      await asAdmin("delete from public.payout_postings where key = $1 and account like 'estate:%'", [i7.key]);
      await expect(store.settle(repaired, "SBXPG0007", T0 + 4)).rejects.toThrow(/existing entries require reconciliation/);
    });

    it("runs the whole flow to a confirmed, balanced payout", async () => {
      const i = ins(4);
      await preparePayout(store, "UR-8404", i, T0);
      await sendPayout(store, i.key, async () => ({ kind: "accepted", conversationId: "AG_4", originatorConversationId: i.key }), T0);
      const r = await recordProviderReport(store, parseResultCallback(b2cResult(i.key, 0, { TransactionReceipt: "SBXPG0004", TransactionAmount: 13950 }))!, "result", T0 + 1_000);
      expect(r.needsStatusQuery).toBe(true);
      await recordStatusRequested(store, i.key, "q-4", T0 + 2_000);
      const done = await recordStatusResult(store, parseResultCallback(b2cResult("q-4", 0, { TransactionStatus: "Completed", Amount: "13950", ReceiptNo: "SBXPG0004" }))!, T0 + 3_000);
      expect(done).toMatchObject({ state: "confirmed", receipt: "SBXPG0004", reported: { resultCode: 0, receipt: "SBXPG0004", amountCents: 1_395_000, via: "result" } });
      expect(await ledger()).toEqual({ n: "2", sum: "0" });
    });
  });

  describe("schema guards", () => {
    it("refuses fractional shillings, zero amounts and a second open payout to the same person", async () => {
      const bad = (amount: number, key: string) =>
        pool.query("insert into public.payouts (key, claim_id, amount_cents, msisdn, state, version) values ($1, 'UR-8405', $2, '254712345405', 'prepared', 1)", [key, amount]);
      await expect(bad(1_395_050, "payout-UR-8405-x")).rejects.toThrow(/check constraint/);
      await expect(bad(0, "payout-UR-8405-y")).rejects.toThrow(/check constraint/);
      await bad(1_395_000, "payout-UR-8405-a");
      await expect(bad(1_395_000, "payout-UR-8405-b")).rejects.toThrow(/payouts_one_open_per_claim_payee/);
    });

    it("refuses ledger rows for unknown payouts and zero-value rows", async () => {
      const post = (key: string, delta: number) => pool.query("insert into public.payout_postings (key, account, delta_cents) values ($1, 'estate:x', $2)", [key, delta]);
      await expect(post("payout-ghost-1", -100)).rejects.toThrow(/foreign key/);
      await preparePayout(store, "UR-8406", ins(6), T0);
      await expect(post(ins(6).key, 0)).rejects.toThrow(/check constraint/);
    });

    it("refuses a ledger account name that contains a phone number, in any common spelling", async () => {
      await preparePayout(store, "UR-8411", ins(11), T0);
      const post = (account: string) => pool.query("insert into public.payout_postings (key, account, delta_cents) values ($1, $2, 100)", [ins(11).key, account]);
      for (const n of ["beneficiary:254712345411", "beneficiary:0712345411", "beneficiary:0112345411", "beneficiary:x-254112345411"]) {
        await expect(post(n)).rejects.toThrow(/payout_postings_no_phone_numbers/);
      }
      await expect(post(`beneficiary:${ins(11).key}`)).rejects.toThrow(/one balanced pair/); // allowed name, but a lone entry
    });

    it("only prepared instructions can be inserted, and compare-and-set can never confirm", async () => {
      const p = await preparePayout(store, "UR-8408", ins(8), T0);
      await expect(store.create({ ...ins(8), key: "payout-UR-8408-b", claimId: "UR-8408b", msisdn: "254712345499", state: "submitted", version: 1, events: [] } as unknown as Payout)).rejects.toThrow(/must be prepared/);
      await expect(store.update(p.key, 1, { ...p, state: "confirmed", version: 2 })).rejects.toBeInstanceOf(PayoutConflictError);
      await expect(store.update(p.key, 1, { ...p, state: "sending", version: 2, receipt: "FAKE" })).rejects.toBeInstanceOf(PayoutConflictError);
      expect((await store.get(p.key))!.state).toBe("prepared");
    });
  });

  describe("append-only ledger, enforced by the database", () => {
    const settled = async (n: number) => {
      const i = ins(n);
      await preparePayout(store, `UR-84${n}`, i, T0);
      await sendPayout(store, i.key, async () => ({ kind: "accepted", conversationId: `AG_${n}`, originatorConversationId: i.key }), T0);
      return store.settle(await recordStatusRequested(store, i.key, `q-${n}`, T0 + 1), `SBXPG00${n}`, T0 + 2);
    };

    it("refuses UPDATE, DELETE and TRUNCATE on ledger rows, and DELETE/TRUNCATE on payouts, even for the owner", async () => {
      const p = await settled(50);
      await expect(pool.query("update public.payout_postings set delta_cents = 1 where key = $1", [p.key])).rejects.toThrow(/append-only/);
      await expect(pool.query("delete from public.payout_postings where key = $1", [p.key])).rejects.toThrow(/append-only/);
      await expect(pool.query("truncate public.payout_postings")).rejects.toThrow(/append-only/);
      await expect(pool.query("delete from public.payouts where key = $1", [p.key])).rejects.toThrow(/append-only/);
      await expect(pool.query("truncate public.payouts cascade")).rejects.toThrow(/append-only/);
      expect(await ledger()).toEqual({ n: "2", sum: "0" });
    });

    it("refuses to commit an unbalanced or partial pair, whoever writes it", async () => {
      await preparePayout(store, "UR-8451", ins(51), T0);
      const key = ins(51).key;
      const insert = (rows: [string, number][]) =>
        pool.query(
          `insert into public.payout_postings (key, account, delta_cents) values ${rows.map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3})`).join(", ")}`,
          [key, ...rows.flat()],
        );
      await expect(insert([["estate:UR-8451", -1_395_000], [`beneficiary:${key}`, 1_395_100]])).rejects.toThrow(/one balanced pair/);
      await expect(insert([["estate:UR-8451", -1_395_000]])).rejects.toThrow(/one balanced pair/);
      expect(await ledger()).toEqual({ n: "0", sum: null });
    });

    it("the integrity view is empty for healthy data and names each kind of damage", async () => {
      await settled(52);
      await preparePayout(store, "UR-8453", ins(53), T0);
      const problems = async () =>
        (await pool.query<{ key: string; problem: string }>("select key, problem from public.payout_integrity order by key")).rows;
      expect(await problems()).toEqual([]);
      await asAdmin("delete from public.payout_postings where key = $1 and account like 'estate:%'", [ins(52).key]);
      await asAdmin("insert into public.payout_postings (key, account, delta_cents) values ($1, 'estate:UR-8453', -100), ($1, $2, 100)", [ins(53).key, `beneficiary:${ins(53).key}`]);
      expect(await problems()).toEqual([
        { key: ins(52).key, problem: "unbalanced ledger" },
        { key: ins(53).key, problem: "ledger pair without confirmation" },
      ]);
      await asAdmin("delete from public.payout_postings where key = $1", [ins(52).key]);
      expect((await problems())[0]).toEqual({ key: ins(52).key, problem: "confirmed without ledger pair" });
    });
  });

  describe("payout integrity, enforced by the database (round 2)", () => {
    const settled = async (n: number) => {
      const i = ins(n);
      await preparePayout(store, `UR-86${n}`, i, T0);
      await sendPayout(store, i.key, async () => ({ kind: "accepted", conversationId: `AG_${n}`, originatorConversationId: i.key }), T0);
      return store.settle(await recordStatusRequested(store, i.key, `q-${n}`, T0 + 1), `SBXPG06${n}`, T0 + 2);
    };
    // Tampering is done inside a transaction that is always rolled back, so the real audit trail stays intact.
    const tamper = async <T>(fn: (q: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>) => Promise<T>) => {
      const c = await pool.connect();
      try {
        await c.query("begin");
        await c.query("set local session_replication_role = replica");
        return await fn((sql, params = []) => c.query(sql, params));
      } finally {
        await c.query("rollback");
        c.release();
      }
    };
    const verify = async (q: (sql: string) => Promise<{ rows: any[] }> = (sql) => pool.query(sql)) => {
      await q("set local session_replication_role = origin").catch(() => undefined);
      return (await q("select * from public.payout_audit_verify()")).rows[0];
    };

    it("refuses any payout above M-PESA's KSh 250,000 per-transaction limit", async () => {
      await expect(preparePayout(store, "UR-8660", { ...ins(60), amountCents: 250_001_00 }, T0)).rejects.toThrow();
      await expect(
        pool.query("insert into public.payouts (key, claim_id, amount_cents, msisdn, state, version) values ('payout-UR-8661-a', 'UR-8661', 2500000100, '254712345461', 'prepared', 1)"),
      ).rejects.toThrow(/payouts_amount_within_mpesa_limit/);
      expect((await preparePayout(store, "UR-8662", { ...ins(62), amountCents: 250_000_00 }, T0)).amountCents).toBe(250_000_00);
    });

    it("only allows the engine's real state changes, and never back to 'prepared'", async () => {
      const i = ins(63);
      await preparePayout(store, "UR-8663", i, T0);
      const move = (from: number, to: string) =>
        pool.query("update public.payouts set state = $2, version = version + 1 where key = $1 and version = $3", [i.key, to, from]);
      await expect(move(1, "result_reported")).rejects.toThrow(/prepared -> result_reported is not allowed/);
      await expect(move(1, "confirmed")).rejects.toThrow(/needs a receipt|not allowed/);
      await expect(move(1, "failed")).rejects.toThrow(/prepared -> failed is not allowed/);
      await move(1, "sending");
      await expect(move(2, "prepared")).rejects.toThrow(/sending -> prepared is not allowed/);
      await move(2, "refused");
      for (const to of ["sending", "submitted", "review", "confirmed"]) await expect(move(3, to)).rejects.toThrow(/refused -> .* is not allowed|needs a receipt/);
    });

    it("freezes amount, phone number and claim; receipt is write-once; history only grows", async () => {
      const p = await settled(64);
      const upd = (set: string, params: unknown[] = []) =>
        pool.query(`update public.payouts set ${set}, version = version + 1 where key = $1`, [p.key, ...params]);
      await expect(upd("amount_cents = 100")).rejects.toThrow(/frozen/);
      await expect(upd("msisdn = '254700000001'")).rejects.toThrow(/frozen/);
      await expect(upd("claim_id = 'UR-other'")).rejects.toThrow(/frozen/);
      await expect(upd("receipt = 'FAKE123'")).rejects.toThrow(/write-once/);
      await expect(upd("events = '[]'::jsonb")).rejects.toThrow(/append-only/);
      await expect(upd("events = jsonb_set(events, '{0,detail}', '\"edited\"')")).rejects.toThrow(/append-only/);
      await expect(pool.query("update public.payouts set state = 'review', version = version + 2 where key = $1", [p.key])).rejects.toThrow(/exactly one/);
      // The one allowed exit from confirmed: a person reviews it.
      await upd("state = 'review', events = events || '[{\"action\":\"review\"}]'::jsonb");
    });

    it("seals every payout write and ledger entry into a hash chain that verifies", async () => {
      const before = Number((await pool.query("select count(*) n from public.payout_audit")).rows[0].n);
      const p = await settled(65);
      const rows = (await pool.query("select kind, payout_key from public.payout_audit where seq > $1 order by seq", [before])).rows;
      expect(rows.filter((r) => r.payout_key === p.key).map((r) => r.kind)).toEqual([
        "payout_insert", "payout_update", "payout_update", "payout_update", "posting_insert", "posting_insert", "payout_update",
      ]);
      expect(await verify()).toMatchObject({ intact: true, first_bad_seq: null, head_matches: true });
      // The audit trail itself can't be edited or removed.
      await expect(pool.query("update public.payout_audit set row_data = '{}' where payout_key = $1", [p.key])).rejects.toThrow(/append-only/);
      await expect(pool.query("delete from public.payout_audit where payout_key = $1", [p.key])).rejects.toThrow(/append-only/);
      await expect(pool.query("truncate public.payout_audit")).rejects.toThrow(/append-only/);
    });

    it("detects tampering even by an administrator who switches the safety checks off", async () => {
      const p = await settled(66);
      const seq = Number((await pool.query("select max(seq) s from public.payout_audit where payout_key = $1", [p.key])).rows[0].s);
      // Edit an old audit row.
      await tamper(async (q) => {
        await q("update public.payout_audit set row_data = jsonb_set(row_data, '{amount_cents}', '1') where seq = $1", [seq]);
        expect(await verify(q)).toMatchObject({ intact: false, first_bad_seq: String(seq) });
      });
      // Delete an audit row and re-link nothing: the gap is found.
      await tamper(async (q) => {
        await q("delete from public.payout_audit where seq = $1", [seq - 1]);
        expect((await verify(q)).intact).toBe(false);
      });
      // Change a payout directly, bypassing the triggers: the integrity view names it.
      await tamper(async (q) => {
        await q("update public.payouts set receipt = 'FORGED1' where key = $1", [p.key]);
        await q("set local session_replication_role = origin");
        const found = (await q("select key, problem from public.payout_integrity where key = $1", [p.key])).rows;
        expect(found).toContainEqual({ key: p.key, problem: "changed outside the audit trail" });
      });
      expect(await verify()).toMatchObject({ intact: true });
    });

    it("the auditor role can read the chain fingerprint and nothing else", async () => {
      await settled(67);
      const c = await pool.connect();
      try {
        await c.query("begin");
        await c.query("set local role urithi_auditor");
        const head = (await c.query("select * from public.payout_audit_anchor()")).rows[0];
        expect((await c.query("select public.payout_audit_hash_at($1) h", [head.seq])).rows[0].h).toBe(head.hash);
        expect((await c.query("select intact from public.payout_audit_verify()")).rows[0].intact).toBe(true);
        await expect(c.query("select * from public.payouts limit 1")).rejects.toThrow(/permission denied/);
      } finally {
        await c.query("rollback");
        c.release();
      }
      const c2 = await pool.connect();
      try {
        await c2.query("begin");
        await c2.query("set local role urithi_auditor");
        await expect(c2.query("select * from public.payout_audit limit 1")).rejects.toThrow(/permission denied/);
      } finally {
        await c2.query("rollback");
        c2.release();
      }
    });

    it("locks browser roles out of every money table and function, now and for tables added later", async () => {
      const exposed = await pool.query(`
        select c.relname, r.rolname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        cross join (values ('anon'), ('authenticated')) r(rolname)
        where n.nspname = 'public' and c.relkind in ('r', 'v') and c.relname like 'payout%'
          and (has_table_privilege(r.rolname, c.oid, 'select') or has_table_privilege(r.rolname, c.oid, 'insert')
            or has_table_privilege(r.rolname, c.oid, 'update') or has_table_privilege(r.rolname, c.oid, 'delete'))`);
      expect(exposed.rows).toEqual([]);
      const definers = await pool.query(`
        select p.proname, r.rolname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        cross join (values ('anon'), ('authenticated'), ('public')) r(rolname)
        where n.nspname = 'public' and p.prosecdef
          and has_function_privilege(case when r.rolname = 'public' then 'anon' else r.rolname end, p.oid, 'execute')`);
      expect(definers.rows).toEqual([]);
      const noRls = await pool.query(`
        select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'payout%' and not c.relrowsecurity`);
      expect(noRls.rows).toEqual([]);
      // A table or function created later gets no browser access by default.
      const c = await pool.connect();
      try {
        await c.query("begin");
        await c.query("create table public.future_table (id int)");
        await c.query("create function public.future_fn() returns int language sql as 'select 1'");
        const r = await c.query(`select has_table_privilege('anon', 'public.future_table', 'select') t1,
          has_table_privilege('authenticated', 'public.future_table', 'insert') t2,
          has_function_privilege('anon', 'public.future_fn()', 'execute') f1`);
        expect(r.rows[0]).toEqual({ t1: false, t2: false, f1: false });
      } finally {
        await c.query("rollback");
        c.release();
      }
    });
  });

  it("an outage is an error, not a conflict: the caller must not treat it as 'someone else won'", async () => {
    const down = new PgPayoutStore({ query: () => Promise.reject(new Error("connection terminated unexpectedly")) } as unknown as Pool);
    const p = { ...(await preparePayout(store, "UR-8409", ins(9), T0)), statusQueryId: "q-9" };
    const outage = down.settle(p, "SBXPG0009", T0);
    await expect(outage).rejects.toThrow("connection terminated");
    await expect(outage).rejects.not.toBeInstanceOf(PayoutConflictError);
    const odd = new PgPayoutStore({ query: () => Promise.reject("not an Error") } as unknown as Pool);
    await expect(odd.update(p.key, 1, p)).rejects.toBe("not an Error");
  });

  describe("concurrency on separate connections", () => {
    const WORKERS = 32;

    it(`${WORKERS} workers prepare the same instruction: one row`, async () => {
      const results = await Promise.all(Array.from({ length: WORKERS }, () => preparePayout(store, "UR-8410", ins(10), T0)));
      expect(new Set(results.map((p) => p.key)).size).toBe(1);
      expect((await pool.query("select count(*)::int n from public.payouts")).rows[0].n).toBe(1);
    });

    it(`${WORKERS} workers try to send the same payout: the provider is asked once`, async () => {
      await preparePayout(store, "UR-8411", ins(11), T0);
      let sends = 0;
      const send = async (i: PayoutInstruction): Promise<SubmitOutcome> => {
        sends++;
        await new Promise((r) => setTimeout(r, 20)); // widen the race window
        return { kind: "accepted", conversationId: "AG_11", originatorConversationId: i.key };
      };
      const settled = await Promise.allSettled(Array.from({ length: WORKERS }, () => sendPayout(store, ins(11).key, send, T0)));
      expect(sends).toBe(1);
      for (const s of settled) if (s.status === "rejected") expect(s.reason).toBeInstanceOf(PayoutConflictError);
      expect((await store.get(ins(11).key))!.state).toBe("submitted");
    });

    it(`${WORKERS} copies of the status answer arrive at once: one ledger pair, confirmed once`, async () => {
      const i = ins(12);
      await preparePayout(store, "UR-8412", i, T0);
      await sendPayout(store, i.key, async (): Promise<SubmitOutcome> => ({ kind: "unknown", reason: "timeout" }), T0);
      await recordStatusRequested(store, i.key, "q-12", T0 + 1_000);
      const answer = parseResultCallback(b2cResult("q-12", 0, { TransactionStatus: "Completed", Amount: "13950", ReceiptNo: "SBXPG0012" }))!;
      const settled = await Promise.allSettled(Array.from({ length: WORKERS }, () => recordStatusResult(store, answer, T0 + 2_000)));
      for (const s of settled) if (s.status === "rejected") expect(s.reason).toBeInstanceOf(PayoutConflictError);
      // Losers of the race retry once, as the callback route does after a conflict.
      await recordStatusResult(store, answer, T0 + 3_000);
      const p = (await store.get(i.key))!;
      expect(p.state).toBe("confirmed");
      expect(p.events.filter((e) => e.action === "confirmed")).toHaveLength(1);
      expect(await ledger()).toEqual({ n: "2", sum: "0" });
    });

    it("parallel reconcilers on 20 payouts: each sent once, each checked, nothing double-paid", async () => {
      const sends = new Map<string, number>();
      for (let n = 20; n < 40; n++) await preparePayout(store, `UR-84${n}`, ins(n), T0);
      let q = 0;
      const deps = {
        send: async (i: PayoutInstruction): Promise<SubmitOutcome> => {
          sends.set(i.key, (sends.get(i.key) ?? 0) + 1);
          return { kind: "accepted", conversationId: `AG_${i.key}`, originatorConversationId: i.key };
        },
        requestStatus: async () => ({ kind: "requested" as const, queryId: `q-par-${++q}` }),
      };
      const run = (now: number) => Promise.allSettled(Array.from({ length: 8 }, () => reconcilePayouts(store, deps, now)));
      await run(T0 + 2 * 60_000); // dispatch the stranded prepared payouts
      await run(T0 + 8 * 60_000); // ask for their status
      expect([...sends.values()]).toEqual(Array(20).fill(1));
      const open = await store.list(["submitted"]);
      expect(open).toHaveLength(20);
      expect(open.every((p) => p.statusQueryId)).toBe(true);
      expect(await ledger()).toEqual({ n: "0", sum: null });
    });
  });
});
