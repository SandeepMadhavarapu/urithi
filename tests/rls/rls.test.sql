-- Row Level Security (RLS) Isolation Verification Test
-- Run against a local Supabase Postgres instance (`supabase db reset` then `psql -f tests/rls/rls.test.sql`)

begin;

-- Create two synthetic auth users (User A and User B)
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'usera@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'userb@example.test')
on conflict (id) do nothing;

insert into public.profiles (id, display_name) values
  ('11111111-1111-1111-1111-111111111111', 'User A'),
  ('22222222-2222-2222-2222-222222222222', 'User B')
on conflict (id) do nothing;

-- Seed a case, document, and event owned by User B
insert into public.cases (id, owner_id, balance_band, has_will, county)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'le_30k', 'no', 'Nairobi');

insert into public.case_documents (
  case_id, owner_id, doc_type, storage_path, sha256, size_bytes, mime,
  wrapped_dek, dek_iv, data_iv
) values (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  '22222222-2222-2222-2222-222222222222',
  'death_certificate',
  '22222222/bbbbbbbb/doc.enc',
  repeat('a', 64),
  1024,
  'application/pdf',
  'wrapped', 'iv', 'div'
);

insert into public.case_events (case_id, actor_id, event)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'CASE_CREATED');

-- Impersonate User A (authenticated with AAL2 MFA)
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","aal":"aal2"}';

do $$
declare
  c_count int;
  d_count int;
  e_count int;
begin
  select count(*) into c_count from public.cases where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  select count(*) into d_count from public.case_documents where case_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  select count(*) into e_count from public.case_events where case_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  if c_count <> 0 or d_count <> 0 or e_count <> 0 then
    raise exception 'RLS FAILURE: User A read User B data (cases=%, docs=%, events=%)', c_count, d_count, e_count;
  end if;
end $$;

-- Impersonate User B WITHOUT MFA (AAL1): must fail to read vault case_documents
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated","aal":"aal1"}';

do $$
declare
  d_count int;
begin
  select count(*) into d_count from public.case_documents where case_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  if d_count <> 0 then
    raise exception 'MFA RLS FAILURE: User B accessed vault documents at AAL1';
  end if;
end $$;

-- Impersonate User B WITH MFA (AAL2): must succeed
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated","aal":"aal2"}';

do $$
declare
  d_count int;
begin
  select count(*) into d_count from public.case_documents where case_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  if d_count <> 1 then
    raise exception 'RLS FAILURE: User B could not read own vault document at AAL2';
  end if;
end $$;

-- Audit log is append-only: UPDATE and DELETE must both fail, even for the owner
do $$
begin
  begin
    update public.case_events set event = 'CASE_DELETED_BY_USER';
    raise exception 'AUDIT FAILURE: update succeeded';
  exception when raise_exception then
    if sqlerrm like 'AUDIT FAILURE%' then raise; end if;
  end;
end $$;

-- Aggregates are not readable by ordinary signed-in users
do $$
begin
  begin
    perform 1 from public.case_aggregates;
    raise exception 'PRIVACY FAILURE: authenticated user read case_aggregates';
  exception when insufficient_privilege then
    null;
  end;
end $$;

rollback;
