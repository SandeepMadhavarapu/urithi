-- Pseudonymous ledger accounts (Kenya DPA 2019, General Regulations reg. 33(d)).
-- The beneficiary's ledger account is named by the payout key, not the phone number. The number stays only
-- in public.payouts, which can be redacted when the retention period ends; the append-only ledger then
-- holds nothing that identifies a person directly.
begin;
create or replace function public.settle_payout_v2(k text,expected integer,query_ref text,cents bigint,proof text,event_ms bigint)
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
 or (account='beneficiary:'||r.key and delta_cents=r.amount_cents)) into n,matched
 from public.payout_postings where key=k;
 if n=0 then
   insert into public.payout_postings(key,account,delta_cents) values
    (k,'estate:'||r.claim_id,-r.amount_cents),(k,'beneficiary:'||r.key,r.amount_cents);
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

-- Refuse any new ledger account name that contains a Kenyan mobile number (07.., 01.., 2547.., 2541..).
-- NOT VALID: applies to new rows; rows written before this migration are left for reconcile.sql to flag.
alter table public.payout_postings
  add constraint payout_postings_no_phone_numbers
  check (account !~ '(^|[^0-9])(254|0)?[17][0-9]{8}($|[^0-9])') not valid;
commit;
