/**
 * PayoutStore on plain Postgres (node-postgres), using the same schema as
 * supabase/migrations/20261212000001_payouts.sql. Works with a Supabase direct connection string or any
 * Postgres 14+. Server-only.
 *
 * Every method is a single SQL statement, so each one is atomic on its own:
 *  - create:  INSERT ... ON CONFLICT DO NOTHING      (the key is the primary key)
 *  - update:  payout_cas(): UPDATE ... WHERE version = expected   (compare-and-set)
 *  - post:    one INSERT of both entries, ON CONFLICT DO NOTHING (both land, or neither)
 */
import type { Pool, QueryResultRow } from "pg";
import type { Payout, PayoutState, PayoutStore, Posting } from "./service";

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
    const { rows } = await this.pool.query<Row>("select * from public.payout_cas($1, $2, $3::jsonb)", [key, expectedVersion, JSON.stringify(next)]);
    return rows[0] ? fromRow(rows[0]) : undefined;
  }

  async post(entries: Posting[]) {
    const values = entries.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`).join(", ");
    const res = await this.pool.query(
      `insert into public.payout_postings (key, account, delta_cents) values ${values} on conflict (key, account) do nothing`,
      entries.flatMap((e) => [e.key, e.account, e.deltaCents]),
    );
    return res.rowCount === entries.length;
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
