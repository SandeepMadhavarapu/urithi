-- Ledger hardening (patterns from pgledger, pg_ledger and the OWASP Database Security Cheat Sheet).
--
-- 1. Immutable in the database itself: ledger rows can never be updated, deleted or truncated, and payout
--    records can never be deleted. Grants already stop the application role; these triggers also stop the
--    table owner. (Only a superuser deliberately disabling triggers can bypass them.)
-- 2. Zero-sum at commit: a deferred constraint trigger refuses to commit any payout whose ledger entries do
--    not sum to zero or are not exactly one pair, whichever code path wrote them.
-- 3. payout_integrity view: lists anything inconsistent, for monitoring and alerts.
begin;

create function public.ledger_rows_are_immutable() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'ledger is append-only: % on % is not allowed', tg_op, tg_table_name
    using errcode = 'insufficient_privilege';
end $$;

create trigger payout_postings_no_update_delete
  before update or delete on public.payout_postings
  for each row execute function public.ledger_rows_are_immutable();
create trigger payout_postings_no_truncate
  before truncate on public.payout_postings
  for each statement execute function public.ledger_rows_are_immutable();
create trigger payouts_no_delete
  before delete on public.payouts
  for each row execute function public.ledger_rows_are_immutable();
create trigger payouts_no_truncate
  before truncate on public.payouts
  for each statement execute function public.ledger_rows_are_immutable();

-- Runs with the owner's rights: the application role writes the ledger only through settle_payout_v2 and
-- cannot read payout_postings itself. search_path is pinned so the function cannot be hijacked.
create function public.ledger_pair_balances() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare n integer; total numeric;
begin
  select count(*), coalesce(sum(delta_cents), 0) into n, total
    from public.payout_postings where key = new.key;
  if n <> 2 or total <> 0 then
    raise exception 'ledger entries for % must be one balanced pair (rows %, sum %)', new.key, n, total
      using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger payout_postings_balanced
  after insert on public.payout_postings
  deferrable initially deferred
  for each row execute function public.ledger_pair_balances();

create view public.payout_integrity with (security_invoker = true) as
  with sums as (
    select key, count(*) as rows, sum(delta_cents) as total from public.payout_postings group by key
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
      or (p.state not in ('confirmed', 'review') and s.rows is not null);

revoke all on public.payout_integrity from public, anon, authenticated;
grant select on public.payout_integrity to service_role;
revoke all on function public.ledger_rows_are_immutable(), public.ledger_pair_balances() from public, anon, authenticated;
commit;
