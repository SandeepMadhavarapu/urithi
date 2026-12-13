begin;
-- Retire split writes. Keep the existing compare-and-set endpoint for nonfinancial transitions.
alter function public.payout_cas(text,integer,jsonb) rename to payout_cas_before_atomic;
revoke all on function public.payout_cas_before_atomic(text,integer,jsonb) from public,anon,authenticated,service_role;
create function public.payout_cas(p_key text,p_expected integer,p_next jsonb)
returns setof public.payouts language plpgsql security definer set search_path = pg_catalog as $$
declare oldrow public.payouts;
begin
 select * into oldrow from public.payouts where key=p_key and version=p_expected for update;
 if not found then return; end if;
 if p_next->>'state'='confirmed' or oldrow.receipt is distinct from (p_next->>'receipt')
    or (oldrow.state='confirmed' and p_next->>'state' is distinct from 'review')
    or oldrow.state in ('review','failed','refused') then
   raise exception 'invalid transition';
 end if;
 return query select * from public.payout_cas_before_atomic(p_key,p_expected,p_next);
end $$;

create function public.settle_payout_v2(k text,expected integer,query_ref text,cents bigint,proof text,event_ms bigint)
returns setof public.payouts language plpgsql security definer set search_path = pg_catalog as $$
declare r public.payouts; n integer; matched integer;
begin
 select * into strict r from public.payouts where key=k for update;
 if query_ref is null or r.status_query_id is distinct from query_ref or r.amount_cents is distinct from cents
    or coalesce(btrim(proof),'')='' or event_ms is null or cents>9007199254740991
    or (r.reported->>'receipt' is not null and r.reported->>'receipt'<>proof)
    or (r.reported->>'via'='result' and (r.reported->>'resultCode')::integer<>0) then
   raise exception 'settlement evidence mismatch';
 end if;
 if r.state='confirmed' then
   if r.receipt is distinct from proof then raise exception 'conflicting receipt'; end if;
 elsif r.version is distinct from expected or r.state not in ('sending','submitted','uncertain','result_reported') then
   raise exception 'stale settlement';
 end if;
 select count(*),count(*) filter(where (account='estate:'||r.claim_id and delta_cents=-r.amount_cents)
 or (account='beneficiary:'||r.msisdn and delta_cents=r.amount_cents)) into n,matched
 from public.payout_postings where key=k;
 if n=0 then
   insert into public.payout_postings(key,account,delta_cents) values
    (k,'estate:'||r.claim_id,-r.amount_cents),(k,'beneficiary:'||r.msisdn,r.amount_cents);
 elsif n<>2 or matched<>2 or r.state<>'confirmed' then
   raise exception 'existing entries require reconciliation';
 else
   return next r; return;
 end if;
 update public.payouts set state='confirmed',receipt=proof,version=version+1,updated_at=clock_timestamp(),
 events=events||jsonb_build_array(jsonb_build_object('at',event_ms,'action',
 case when r.state='confirmed' then 'ledger_repaired' else 'confirmed' end,'detail','Receipt '||proof))
 where key=k returning * into r;
 return next r;
end $$;
revoke all on function public.payout_cas(text,integer,jsonb), public.settle_payout_v2(text,integer,text,bigint,text,bigint) from public,anon,authenticated;
grant execute on function public.payout_cas(text,integer,jsonb), public.settle_payout_v2(text,integer,text,bigint,text,bigint) to service_role;
revoke insert,update,delete,truncate on public.payout_postings from public,service_role;
revoke update,delete,truncate on public.payouts from public,service_role;
create function public.require_prepared_v2() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if new.state<>'prepared' or new.version<>1 or new.receipt is not null or new.status_query_id is not null then
 raise exception 'new instructions must be prepared'; end if;
 return new;
end $$;
create trigger require_prepared_v2 before insert on public.payouts for each row execute function public.require_prepared_v2();
commit;
