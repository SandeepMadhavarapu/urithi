-- Anchoring the audit chain outside the database (19 Dec 2026).
--
-- The hash chain in payout_audit detects edits to past rows. Someone with full admin rights could still
-- rebuild the entire chain from the start. The defence: regularly copy (seq, hash) of the chain head to a
-- place the database admin can't change (scripts/audit-anchor.mjs writes it to a separate git branch).
-- Later, every saved anchor must still match the chain; a rebuilt chain won't.
--
-- A dedicated login-less role can read just these two answers, nothing else.

begin;

create function public.payout_audit_hash_at(p_seq bigint) returns text
language sql stable security definer set search_path = pg_catalog as $$
  select hash from public.payout_audit where seq = p_seq
$$;

create function public.payout_audit_anchor() returns table (seq bigint, hash text, at_us bigint)
language sql stable security definer set search_path = pg_catalog as $$
  select h.seq, h.hash, coalesce((select a.at_us from public.payout_audit a where a.seq = h.seq), 0)
    from public.payout_audit_head h
$$;

do $$ begin
  if not exists (select from pg_roles where rolname = 'urithi_auditor') then
    create role urithi_auditor nologin;
  end if;
end $$;

revoke all on function public.payout_audit_hash_at(bigint), public.payout_audit_anchor() from public, anon, authenticated;
grant execute on function public.payout_audit_hash_at(bigint), public.payout_audit_anchor(), public.payout_audit_verify()
  to service_role, urithi_auditor;
grant usage on schema public to urithi_auditor;

commit;
