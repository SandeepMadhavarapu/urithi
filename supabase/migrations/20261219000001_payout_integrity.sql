-- Payout integrity, round 2 (19 Dec 2026). Every rule below is enforced by the database itself, so it holds
-- even if the application has a bug or its key is stolen.
--
-- 1. Per-transaction cap: M-PESA's maximum is KSh 250,000 per transaction (Safaricom tariffs page), so
--    no payout above it can be stored.
-- 2. Payout state machine: only the transitions the payout engine uses are accepted, for example
--    prepared -> sending -> submitted -> result_reported -> confirmed. Nothing can go back to "prepared",
--    skip the send, or leave a final state (except confirmed -> review when a later answer disagrees).
-- 3. Frozen facts: after a payout is created, its key, claim, amount, phone number and remarks never change;
--    the receipt, provider conversation id and provider report are write-once; the version moves up by
--    exactly one; and the event history can only grow (earlier entries can't be edited or removed).
-- 4. Tamper-evident audit trail: every payout write and every ledger entry is copied into payout_audit,
--    each row sealed with SHA-256 over the previous row's hash. Editing, deleting or reordering any audit
--    row breaks the chain, and payout_audit_verify() names the first broken row. payout_integrity also
--    reports any payout whose current row differs from its last audited copy (a change made by someone
--    who switched the triggers off).
-- 5. Least privilege by default: objects created in public from now on get no grants to anon or
--    authenticated, and new functions are not executable by PUBLIC. Grants must be written explicitly.
--    (Supabase documents that new public objects are otherwise granted to anon and authenticated.)

begin;

-- 1 ----------------------------------------------------------------------------------------------
alter table public.payouts
  add constraint payouts_amount_within_mpesa_limit check (amount_cents <= 25000000) not valid;
alter table public.payouts validate constraint payouts_amount_within_mpesa_limit;

-- 2 + 3 ------------------------------------------------------------------------------------------
create function public.payout_guard_update() returns trigger
language plpgsql set search_path = pg_catalog as $$
declare
  open_states constant text[] := array['sending', 'submitted', 'uncertain', 'result_reported'];
  old_len integer := jsonb_array_length(old.events);
begin
  if new.key is distinct from old.key or new.claim_id is distinct from old.claim_id
     or new.amount_cents is distinct from old.amount_cents or new.msisdn is distinct from old.msisdn
     or new.remarks is distinct from old.remarks or new.created_at is distinct from old.created_at then
    raise exception 'payout facts are frozen once created' using errcode = 'P0001';
  end if;
  if new.version is distinct from old.version + 1 then
    raise exception 'payout version must advance by exactly one' using errcode = 'P0001';
  end if;
  if (old.receipt is not null and new.receipt is distinct from old.receipt)
     or (old.conversation_id is not null and new.conversation_id is distinct from old.conversation_id)
     or (old.reported is not null and new.reported is distinct from old.reported) then
    raise exception 'receipt, conversation id and provider report are write-once' using errcode = 'P0001';
  end if;
  if new.state = 'confirmed' and coalesce(btrim(new.receipt), '') = '' then
    raise exception 'a confirmed payout needs a receipt' using errcode = 'P0001';
  end if;
  if jsonb_typeof(new.events) is distinct from 'array' or jsonb_array_length(new.events) < old_len
     or (old_len > 0 and (
           select jsonb_agg(e order by i) from jsonb_array_elements(new.events) with ordinality as t(e, i) where i <= old_len
         ) is distinct from old.events) then
    raise exception 'payout history is append-only' using errcode = 'P0001';
  end if;
  if not (
       (new.state = old.state and old.state = any (open_states))                       -- e.g. status re-requested
    or (old.state = 'prepared' and new.state = 'sending')
    or (old.state = 'sending' and new.state in ('submitted', 'refused', 'uncertain'))
    or (old.state in ('sending', 'submitted', 'uncertain') and new.state = 'result_reported')
    or (old.state = any (open_states) and new.state in ('failed', 'review', 'confirmed'))
    or (old.state = 'confirmed' and new.state = 'confirmed' and new.receipt = old.receipt) -- ledger repair
    or (old.state = 'confirmed' and new.state = 'review')
  ) then
    raise exception 'payout state % -> % is not allowed', old.state, new.state using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger payouts_guard_update before update on public.payouts
  for each row execute function public.payout_guard_update();

-- 4 ----------------------------------------------------------------------------------------------
create table public.payout_audit (
  seq        bigint primary key,
  at_us      bigint not null,
  txid       bigint not null,
  db_user    text   not null,
  kind       text   not null check (kind in ('baseline', 'payout_insert', 'payout_update', 'posting_insert')),
  payout_key text   not null,
  row_data   jsonb  not null,
  prev_hash  text   not null check (prev_hash ~ '^[0-9a-f]{64}$'),
  hash       text   not null unique check (hash ~ '^[0-9a-f]{64}$')
);

-- One-row chain head. Locking it serialises audit writes so the chain never forks.
create table public.payout_audit_head (
  only_row boolean primary key default true check (only_row),
  seq      bigint  not null,
  hash     text    not null
);
insert into public.payout_audit_head values (true, 0, repeat('0', 64));

create function public.payout_audit_seal(p_prev text, p_seq bigint, p_at bigint, p_kind text, p_key text, p_row jsonb)
returns text language sql immutable set search_path = pg_catalog as $$
  select encode(sha256(convert_to(
    p_prev || '|' || p_seq::text || '|' || p_at::text || '|' || p_kind || '|' || p_key || '|' || p_row::text, 'UTF8')), 'hex')
$$;

create function public.payout_audit_write(p_kind text, p_key text, p_row jsonb) returns void
language plpgsql security definer set search_path = pg_catalog as $$
declare
  h public.payout_audit_head;
  now_us bigint := (extract(epoch from clock_timestamp()) * 1000000)::bigint;
  next_seq bigint;
  seal text;
begin
  select * into strict h from public.payout_audit_head for update;
  next_seq := h.seq + 1;
  seal := public.payout_audit_seal(h.hash, next_seq, now_us, p_kind, p_key, p_row);
  insert into public.payout_audit (seq, at_us, txid, db_user, kind, payout_key, row_data, prev_hash, hash)
  values (next_seq, now_us, txid_current(), session_user, p_kind, p_key, p_row, h.hash, seal);
  update public.payout_audit_head set seq = next_seq, hash = seal;
end $$;

create function public.payout_audit_append() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform public.payout_audit_write(
    case when tg_table_name = 'payout_postings' then 'posting_insert'
         when tg_op = 'INSERT' then 'payout_insert' else 'payout_update' end,
    new.key, to_jsonb(new));
  return null;
end $$;

-- Starting point: one baseline entry for every payout and ledger row that already exists.
do $$
declare r record;
begin
  for r in select key, to_jsonb(p) as j from public.payouts p order by created_at, key loop
    perform public.payout_audit_write('baseline', r.key, r.j);
  end loop;
  for r in select key, to_jsonb(x) as j from public.payout_postings x order by key, account loop
    perform public.payout_audit_write('baseline', r.key, r.j);
  end loop;
end $$;

create trigger payouts_audit after insert or update on public.payouts
  for each row execute function public.payout_audit_append();
create trigger payout_postings_audit after insert on public.payout_postings
  for each row execute function public.payout_audit_append();

-- The audit trail itself can never be edited or removed (same guard as the ledger).
create trigger payout_audit_no_update_delete before update or delete on public.payout_audit
  for each row execute function public.ledger_rows_are_immutable();
create trigger payout_audit_no_truncate before truncate on public.payout_audit
  for each statement execute function public.ledger_rows_are_immutable();

-- Walks the chain from the start and reports the first row whose seal does not match.
create function public.payout_audit_verify()
returns table (intact boolean, rows_checked bigint, first_bad_seq bigint, head_matches boolean)
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  r public.payout_audit;
  expected_prev text := repeat('0', 64);
  expected_seq bigint := 0;
  n bigint := 0;
  h public.payout_audit_head;
begin
  for r in select * from public.payout_audit order by seq loop
    expected_seq := expected_seq + 1;
    if r.seq <> expected_seq or r.prev_hash <> expected_prev
       or r.hash <> public.payout_audit_seal(r.prev_hash, r.seq, r.at_us, r.kind, r.payout_key, r.row_data) then
      return query select false, n, r.seq, null::boolean;
      return;
    end if;
    expected_prev := r.hash;
    n := n + 1;
  end loop;
  select * into h from public.payout_audit_head;
  return query select (h.seq = n and h.hash = expected_prev), n, null::bigint, (h.seq = n and h.hash = expected_prev);
end $$;

-- Extend the integrity view (same columns and rules as before, plus one new check): a payout that no longer
-- matches its last audited copy was changed off the record, by someone who switched the triggers off.
drop view public.payout_integrity;
create view public.payout_integrity with (security_invoker = true) as
  with sums as (
    select key, count(*) as rows, sum(delta_cents) as total from public.payout_postings group by key
  ),
  last_audit as (
    select distinct on (payout_key) payout_key, row_data
      from public.payout_audit where kind in ('baseline', 'payout_insert', 'payout_update') and row_data ? 'state'
     order by payout_key, seq desc
  )
  select p.key, p.state, coalesce(s.rows, 0) as ledger_rows, coalesce(s.total, 0) as ledger_sum,
         case
           when s.rows is not null and (s.rows <> 2 or s.total <> 0) then 'unbalanced ledger'
           when p.state = 'confirmed' and s.rows is null then 'confirmed without ledger pair'
           when p.state not in ('confirmed', 'review') and s.rows is not null then 'ledger pair without confirmation'
           when p.state = 'confirmed' and p.receipt is null then 'confirmed without receipt'
         end as problem
    from public.payouts p left join sums s on s.key = p.key
   where (s.rows is not null and (s.rows <> 2 or s.total <> 0))
      or (p.state = 'confirmed' and (s.rows is null or p.receipt is null))
      or (p.state not in ('confirmed', 'review') and s.rows is not null)
  union all
  select p.key, p.state, coalesce(s.rows, 0), coalesce(s.total, 0), 'changed outside the audit trail'
    from public.payouts p left join sums s on s.key = p.key left join last_audit a on a.payout_key = p.key
   where a.row_data is distinct from to_jsonb(p);

revoke all on public.payout_audit, public.payout_audit_head from public, anon, authenticated, service_role;
grant select on public.payout_audit to service_role;
alter table public.payout_audit enable row level security;
alter table public.payout_audit_head enable row level security;
revoke all on function public.payout_guard_update(), public.payout_audit_append(), public.payout_audit_write(text, text, jsonb),
  public.payout_audit_seal(text, bigint, bigint, text, text, jsonb), public.payout_audit_verify()
  from public, anon, authenticated;
grant execute on function public.payout_audit_verify() to service_role;
revoke all on public.payout_integrity from public, anon, authenticated;
grant select on public.payout_integrity to service_role;

-- 5 ----------------------------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

commit;
