/**
 * Durable PayoutStore over Supabase (PostgREST), using the service-role key on the server.
 * Schema and the compare-and-set function: supabase/migrations/20261212000001_payouts.sql.
 */
import type { HttpClient } from "@/lib/integrations/core";
import type { Payout, PayoutState, PayoutStore } from "./service";

type Row = {
  key: string;
  claim_id: string;
  amount_cents: number;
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

const toPayout = (r: Row): Payout => ({
  key: r.key,
  claimId: r.claim_id,
  amountCents: Number(r.amount_cents),
  msisdn: r.msisdn,
  remarks: r.remarks,
  state: r.state,
  version: r.version,
  conversationId: r.conversation_id ?? undefined,
  statusQueryId: r.status_query_id ?? undefined,
  reported: r.reported ?? undefined,
  receipt: r.receipt ?? undefined,
  events: r.events,
});

const toRow = (p: Payout): Row => ({
  key: p.key,
  claim_id: p.claimId,
  amount_cents: p.amountCents,
  msisdn: p.msisdn,
  remarks: p.remarks,
  state: p.state,
  version: p.version,
  conversation_id: p.conversationId ?? null,
  status_query_id: p.statusQueryId ?? null,
  reported: p.reported ?? null,
  receipt: p.receipt ?? null,
  events: p.events,
});

export class SupabasePayoutStore implements PayoutStore {
  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
    private readonly http: HttpClient,
  ) {}

  private async call(path: string, method: "GET" | "POST", body?: unknown, prefer?: string) {
    const res = await this.http(`${this.url.replace(/\/$/, "")}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: this.serviceKey,
        Authorization: `Bearer ${this.serviceKey}`,
        "Content-Type": "application/json",
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }

  private async one(query: string): Promise<Payout | undefined> {
    const r = await this.call(`payouts?${query}&limit=1`, "GET");
    if (r.status !== 200) throw new Error(`Payout store read failed (${r.status})`);
    const rows = r.json as Row[];
    return rows[0] ? toPayout(rows[0]) : undefined;
  }

  get(key: string) {
    return this.one(`key=eq.${encodeURIComponent(key)}`);
  }

  getByStatusQuery(queryId: string) {
    return this.one(`status_query_id=eq.${encodeURIComponent(queryId)}`);
  }

  async create(p: Payout) {
    const r = await this.call("payouts", "POST", toRow(p), "return=minimal");
    if (r.status === 201) return true;
    if (r.status === 409) return false;
    throw new Error(`Payout store insert failed (${r.status})`);
  }

  async update(key: string, expectedVersion: number, next: Payout) {
    const r = await this.call("rpc/payout_cas", "POST", { p_key: key, p_expected: expectedVersion, p_next: next });
    if (r.status !== 200) throw new Error(`Payout store update failed (${r.status})`);
    const rows = r.json as Row[];
    return rows[0] ? toPayout(rows[0]) : undefined;
  }

  async settle(p: Payout, receipt: string, at: number): Promise<Payout> {
    const r = await this.call("rpc/settle_payout_v2", "POST", {
      k: p.key, expected: p.version, query_ref: p.statusQueryId,
      cents: p.amountCents, proof: receipt, event_ms: at
    });
    const row = (r.json as Row[])?.[0];
    if (r.status !== 200 || !row || row.state !== "confirmed" || row.key !== p.key ||
        row.receipt !== receipt || Number(row.amount_cents) !== p.amountCents ||
        row.status_query_id !== p.statusQueryId || row.claim_id !== p.claimId || row.msisdn !== p.msisdn)
      throw new Error("Atomic settlement failed");
    return toPayout(row);
  }

  async list(states: PayoutState[]) {
    const r = await this.call(`payouts?state=in.(${states.join(",")})&order=created_at.asc&limit=500`, "GET");
    if (r.status !== 200) throw new Error(`Payout store list failed (${r.status})`);
    return (r.json as Row[]).map(toPayout);
  }
}
