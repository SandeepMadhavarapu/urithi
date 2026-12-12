-- Urithi — Phase 2 backend schema (NOT deployed in the demo; the demo runs fully in the browser).
-- Scope: deceased M-PESA customers only.
-- Data minimisation: never stores national IDs, KRA PINs, the deceased's phone number,
-- exact balances, PINs or OTPs. Balance is a band; date of death is month + year only.

create extension if not exists "pgcrypto";

-- 1. Profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  locale text not null default 'en' check (locale in ('en', 'sw')),
  consent_accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Cases — one per deceased account holder
create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_nickname text not null default 'Family account' check (char_length(account_nickname) <= 80),
  balance_band text not null check (balance_band in ('unknown', 'le_30k', '30k_to_200k', 'gt_200k')),
  has_will text not null check (has_will in ('yes', 'no', 'unknown')),
  date_of_death_ym text check (date_of_death_ym is null or date_of_death_ym ~ '^\d{4}-\d{2}$'),
  last_activity_date date,
  already_has_grant text not null default 'no' check (already_has_grant in ('yes', 'no')),
  county text not null check (char_length(county) <= 80),
  status text not null default 'not_started' check (
    status in ('not_started', 'documents_gathering', 'submitted_retail_centre', 'paid', 'routed_to_ufaa')
  ),
  checked_doc_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  purge_after timestamptz generated always as (
    case when closed_at is not null then closed_at + interval '90 days' else null end
  ) stored
);
create index if not exists cases_owner_idx on public.cases(owner_id);
create index if not exists cases_purge_idx on public.cases(purge_after) where purge_after is not null;

-- 3. Case documents (envelope-encrypted blobs in a private Storage bucket)
create table if not exists public.case_documents (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  doc_type text not null,
  storage_path text not null unique,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  encrypted boolean not null default true check (encrypted),
  wrapped_dek text not null,
  dek_iv text not null,
  data_iv text not null,
  uploaded_at timestamptz not null default now()
);

-- 4. Audit log — append-only and tamper-evident.
--    No foreign key cascade: deleting a case must NOT erase its history.
--    Rows hold event types and opaque IDs only — never names or document contents.
create table if not exists public.case_events (
  id bigint generated always as identity primary key,
  case_id uuid not null,
  actor_id uuid,
  event text not null check (
    event in (
      'CASE_CREATED', 'CASE_STATUS_UPDATED', 'CASE_DELETED_BY_USER', 'CASE_PURGED_RETENTION',
      'DOCUMENT_UPLOADED', 'DOCUMENT_SIGNED_URL_ISSUED', 'DOCUMENT_DELETED',
      'PDF_DRAFT_GENERATED', 'MFA_VERIFIED', 'SESSIONS_REVOKED'
    )
  ),
  created_at timestamptz not null default now(),
  prev_hash text,
  row_hash text not null
);

-- Hash chain: each row commits to the previous one, so silent edits are detectable.
create or replace function public.case_events_chain()
returns trigger language plpgsql as $$
declare
  last_hash text;
begin
  select row_hash into last_hash from public.case_events order by id desc limit 1;
  new.prev_hash := last_hash;
  new.row_hash := encode(
    digest(coalesce(last_hash, '') || new.case_id::text || coalesce(new.actor_id::text, '')
           || new.event || new.created_at::text, 'sha256'),
    'hex');
  return new;
end;
$$;

create or replace function public.prevent_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'case_events is append-only: % is forbidden', tg_op;
end;
$$;

drop trigger if exists trg_case_events_chain on public.case_events;
create trigger trg_case_events_chain
  before insert on public.case_events
  for each row execute function public.case_events_chain();

drop trigger if exists trg_case_events_no_update on public.case_events;
create trigger trg_case_events_no_update
  before update or delete on public.case_events
  for each row execute function public.prevent_audit_mutation();

-- 5. Versioned rules archive
create table if not exists public.rules_versions (
  version text primary key,
  json jsonb not null,
  source_urls text[] not null,
  last_verified date not null
);

-- 6. Row Level Security — default deny on every table
alter table public.profiles enable row level security;
alter table public.cases enable row level security;
alter table public.case_documents enable row level security;
alter table public.case_events enable row level security;
alter table public.rules_versions enable row level security;

create policy "profiles_owner_select" on public.profiles for select using (id = auth.uid());
create policy "profiles_owner_insert" on public.profiles for insert with check (id = auth.uid());
create policy "profiles_owner_update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles_owner_delete" on public.profiles for delete using (id = auth.uid());

create policy "cases_owner_all" on public.cases
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Vault access requires a TOTP-verified session (AAL2)
create policy "case_documents_owner_mfa_select" on public.case_documents
  for select using (owner_id = auth.uid() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
create policy "case_documents_owner_mfa_insert" on public.case_documents
  for insert with check (
    owner_id = auth.uid()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and exists (select 1 from public.cases c where c.id = case_id and c.owner_id = auth.uid())
  );
create policy "case_documents_owner_mfa_delete" on public.case_documents
  for delete using (owner_id = auth.uid() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

create policy "case_events_owner_select" on public.case_events
  for select using (exists (select 1 from public.cases c where c.id = case_id and c.owner_id = auth.uid()));
create policy "case_events_owner_insert" on public.case_events
  for insert with check (
    actor_id = auth.uid()
    and exists (select 1 from public.cases c where c.id = case_id and c.owner_id = auth.uid())
  );

create policy "rules_versions_public_read" on public.rules_versions for select using (true);

-- 7. Aggregate statistics — k-anonymous (groups smaller than 5 are suppressed),
--    no IDs, and NOT readable by anonymous or ordinary signed-in users.
create or replace view public.case_aggregates
with (security_invoker = false) as
select
  balance_band,
  county,
  status,
  case
    when last_activity_date is null then 'unknown'
    when (last_activity_date + interval '2 years') < current_date then 'red'
    when (last_activity_date + interval '2 years') <= (current_date + interval '183 days') then 'amber'
    else 'green'
  end as deadline_level,
  count(*)::int as case_count
from public.cases
group by 1, 2, 3, 4
having count(*) >= 5;

revoke all on public.case_aggregates from anon, authenticated;
grant select on public.case_aggregates to service_role;

-- 8. Private Storage bucket for encrypted vault blobs (no public URLs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vault-documents', 'vault-documents', false, 10485760, array['application/octet-stream'])
on conflict (id) do nothing;
