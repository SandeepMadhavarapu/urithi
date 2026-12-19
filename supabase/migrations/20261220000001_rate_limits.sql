-- Shared rate limiting in the database (20 Dec 2026), so limits hold on any host and across any number of
-- server instances. GCRA: one row per key holding the theoretical arrival time (TAT) of the next request,
-- in milliseconds of the database clock. A refused request changes nothing.

begin;

create table public.rate_limits (
  key        text   primary key check (length(key) between 1 and 200),
  tat_ms     bigint not null,
  expires_at timestamptz not null
);
create index rate_limits_expires_at on public.rate_limits (expires_at);

create function public.rate_limit_hit(p_key text, p_limit integer, p_window_ms bigint)
returns table (allowed boolean, remaining integer, retry_after_ms bigint, reset_ms bigint)
language plpgsql security definer set search_path = pg_catalog as $$
declare
  now_ms   bigint  := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  interval_ms numeric;
  cur      bigint;
  tat      numeric;
  next_tat numeric;
begin
  if p_limit is null or p_limit < 1 or p_window_ms is null or p_window_ms < 1000 then
    raise exception 'rate limit needs limit >= 1 and window >= 1000 ms' using errcode = '22023';
  end if;
  interval_ms := p_window_ms::numeric / p_limit;
  insert into public.rate_limits (key, tat_ms, expires_at) values (p_key, now_ms, clock_timestamp())
    on conflict (key) do nothing;
  select r.tat_ms into cur from public.rate_limits r where r.key = p_key for update;
  tat := greatest(cur, now_ms);
  next_tat := tat + interval_ms;
  if next_tat - p_window_ms > now_ms then
    return query select false, 0, ceil(next_tat - p_window_ms - now_ms)::bigint, ceil(tat - now_ms)::bigint;
    return;
  end if;
  update public.rate_limits
     set tat_ms = ceil(next_tat)::bigint, expires_at = to_timestamp(ceil(next_tat) / 1000.0)
   where key = p_key;
  return query select true, greatest(0, floor((p_window_ms - (next_tat - now_ms)) / interval_ms))::integer, 0::bigint,
                      ceil(next_tat - now_ms)::bigint;
end $$;

-- Removes buckets that are completely full again (nothing to remember). Safe to run any time.
create function public.rate_limit_sweep() returns integer
language sql security definer set search_path = pg_catalog as $$
  with gone as (delete from public.rate_limits where expires_at < clock_timestamp() - interval '1 minute' returning 1)
  select count(*)::integer from gone
$$;

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from public, anon, authenticated, service_role;
revoke all on function public.rate_limit_hit(text, integer, bigint), public.rate_limit_sweep() from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, bigint), public.rate_limit_sweep() to service_role;

commit;
