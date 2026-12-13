/**
 * PayoutStore on plain Postgres (node-postgres), using the same schema as
 * supabase/migrations/20261212000001_payouts.sql. Works with a Supabase direct connection string or any
 * Postgres 14+. Server-only.
 *
 * Every method is a single SQL statement, so each one is atomic on its own:
 *  - create:  INSERT ... ON CONFLICT DO NOTHING      (the key is the primary key)
 *  - update:  payout_cas(): locked compare-and-set on version; cannot confirm or change a receipt
 *  - settle:  settle_payout_v2(): one transaction writes both ledger entries and the confirmed state,
 *             or nothing (supabase/migrations/20261213000001_atomic.sql)
 */
import type { Pool, QueryResultRow } from "pg";
import { type Payout, PayoutConflictError, type PayoutState, type PayoutStore, type Posting } from "./service";

/** Database refusals that mean "someone else got there first, or the evidence does not fit": a conflict, not an outage. */
const REFUSALS = /invalid transition|settlement evidence mismatch|stale settlement|conflicting receipt|existing entries require reconciliation|duplicate key value|query returned no rows/;
const asConflict = (e: unknown): never => {
  if (e instanceof Error && REFUSALS.test(e.message)) throw new PayoutConflictError(`Database refused: ${e.message}`);
  throw e;
};

type Row = QueryResultRow & {
  key: string;
  claim_id: string;
  amount_cents: string | number;
  msisdn: string;
  remarks: string;
  state: PayoutState;
  version: number;
  conversation_id: string | null;
  status_query_id: string | null;
  reported: Payout["reported"] | null;
  receipt: string | null;
  events: Payout["events"];
};

/** Postgres row -> Payout. bigint arrives as a string; nulls become absent fields. */
export function fromRow(r: Row): Payout {
  const p: Payout = {
    key: r.key,
    claimId: r.claim_id,
    amountCents: Number(r.amount_cents),
    msisdn: r.msisdn,
    remarks: r.remarks,
    state: r.state,
    version: r.version,
    events: r.events,
  };
  if (r.conversation_id !== null) p.conversationId = r.conversation_id;
  if (r.status_query_id !== null) p.statusQueryId = r.status_query_id;
  if (r.reported !== null) p.reported = r.reported;
  if (r.receipt !== null) p.receipt = r.receipt;
  return p;
}

export class PgPayoutStore implements PayoutStore {
  constructor(private pool: Pool) {}

  async get(key: string) {
    const { rows } = await this.pool.query<Row>("select * from public.payouts where key = $1", [key]);
    return rows[0] ? fromRow(rows[0]) : undefined;
  }

  async getByStatusQuery(queryId: string) {
    const { rows } = await this.pool.query<Row>("select * from public.payouts where status_query_id = $1", [queryId]);
    return rows[0] ? fromRow(rows[0]) : undefined;
  }

  async create(p: Payout) {
    const res = await this.pool.query(
      `insert into public.payouts (key, claim_id, amount_cents, msisdn, remarks, state, version, events)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb) on conflict (key) do nothing`,
      [p.key, p.claimId, p.amountCents, p.msisdn, p.remarks, p.state, p.version, JSON.stringify(p.events)],
    );
    return res.rowCount === 1;
  }

  async update(key: string, expectedVersion: number, next: Payout) {
    const { rows } = await this.pool.query<Row>("select * from public.payout_cas($1, $2, $3::jsonb)", [key, expectedVersion, JSON.stringify(next)]).catch(asConflict);
    return rows[0] ? fromRow(rows[0]) : undefined;
  }

  async settle(p: Payout, receipt: string, at: number) {
    const { rows } = await this.pool
      .query<Row>("select * from public.settle_payout_v2($1, $2, $3, $4, $5, $6)", [p.key, p.version, p.statusQueryId ?? null, p.amountCents, receipt, at])
      .catch(asConflict);
    return fromRow(rows[0]!);
  }

  async list(states: PayoutState[]) {
    const { rows } = await this.pool.query<Row>("select * from public.payouts where state = any($1::text[]) order by created_at", [states]);
    return rows.map(fromRow);
  }

  /** Ledger entries for one payout (used by tests and the reconciliation report). */
  async postings(key: string): Promise<Posting[]> {
    const { rows } = await this.pool.query<{ key: string; account: string; delta_cents: string }>(
      "select key, account, delta_cents from public.payout_postings where key = $1 order by account",
      [key],
    );
    return rows.map((r) => ({ key: r.key, account: r.account, deltaCents: Number(r.delta_cents) }));
  }
}
