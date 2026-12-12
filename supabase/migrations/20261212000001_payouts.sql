-- Urithi payouts: durable store behind lib/payouts/service.ts (PayoutStore).
-- NOT deployed in the demo. Server-only: no browser role may read or write these tables.
-- Money is integer cents. One row per payout key; the key is sent to the provider as
-- OriginatorConversationID, so a key can never be sent twice.

create table if not exists public.payouts (
  key text primary key check (key ~ '^[A-Za-z0-9-]{8,64}$'),
  claim_id text not null,
  amount_cents bigint not null check (amount_cents > 0 and amount_cents % 100 = 0),
  msisdn text not null check (msisdn ~ '^(?:254|0)?[17][0-9]{8}$'),
  remarks text not null default '' check (char_length(remarks) <= 100),
  state text not null check (state in (
    'prepared', 'sending', 'submitted', 'uncertain', 'refused',
    'result_reported', 'confirmed', 'failed', 'review'
  )),
  version integer not null check (version >= 1),
  conversation_id text,
  status_query_id text unique,
  reported jsonb,
  receipt text unique,
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One live payout per claim and beneficiary number: a second instruction for the same
-- person needs the first to be closed (refused, failed or reviewed) by a human.
create unique index if not exists payouts_one_open_per_claim_payee
  on public.payouts (claim_id, msisdn)
  where state not in ('refused', 'failed', 'review');

-- Ledger: two opposing entries per confirmed payout, written once.
create table if not exists public.payout_postings (
  key text not null references public.payouts(key),
  account text not null,
  delta_cents bigint not null check (delta_cents <> 0),
  created_at timestamptz not null default now(),
  primary key (key, account)
);

-- Compare-and-set update used by PayoutStore.update: succeeds only if the version is unchanged.
create or replace function public.payout_cas(p_key text, p_expected integer, p_next jsonb)
returns setof public.payouts
language sql
security definer
set search_path = public
as $$
  update public.payouts set
    state = p_next->>'state',
    version = (p_next->>'version')::integer,
    conversation_id = p_next->>'conversationId',
    status_query_id = p_next->>'statusQueryId',
    reported = p_next->'reported',
    receipt = p_next->>'receipt',
    events = p_next->'events',
    updated_at = now()
  where key = p_key and version = p_expected and (p_next->>'version')::integer = p_expected + 1
  returning *;
$$;

alter table public.payouts enable row level security;
alter table public.payout_postings enable row level security;
-- No policies: only the service role (server) can touch these tables.
revoke all on public.payouts, public.payout_postings from anon, authenticated;
revoke execute on function public.payout_cas(text, integer, jsonb) from anon, authenticated, public;
