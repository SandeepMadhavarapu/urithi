-- Disposable clean PostgreSQL only. Execute with psql -X -v ON_ERROR_STOP=1 -f postgres-check.sql
\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
\ir ../../supabase/migrations/20261212000001_payouts.sql
\ir ../../supabase/migrations/20261213000001_atomic.sql
\ir ../../supabase/migrations/20261213000002_pseudonymous_ledger.sql
\ir ../../supabase/migrations/20261218000001_ledger_hardening.sql
insert into public.payouts(key,claim_id,msisdn,amount_cents,state,version)
values ('payout-100','demo','254712345412',1845000,'prepared',1);
update public.payouts set state='submitted',status_query_id='q-1',version=2 where key='payout-100';
create function public.interrupt_test() returns trigger language plpgsql as $$
begin raise exception 'synthetic interruption' using errcode='P1234'; end $$;
create trigger fault before update on public.payouts for each row execute function public.interrupt_test();
do $$
begin
 begin
 perform public.settle_payout_v2('payout-100',2,'q-1',1845000,'TEST123',100);
 raise exception 'missing test interruption';
 exception when sqlstate 'P1234' then null;
 end;
 if exists(select from public.payout_postings) or exists(select from public.payouts where state='confirmed') then raise exception 'partial write'; end if;
end $$;
drop trigger fault on public.payouts;
set role service_role;
select * from public.settle_payout_v2('payout-100',2,'q-1',1845000,'TEST123',100);
select * from public.settle_payout_v2('payout-100',2,'q-1',1845000,'TEST123',101);
reset role;
do $$
begin
 if (select count(*) from public.payout_postings)<>2 or (select sum(delta_cents) from public.payout_postings)<>0
 or not exists(select from public.payouts where state='confirmed' and version=3 and receipt='TEST123') then raise exception 'failed replay'; end if;
end $$;
