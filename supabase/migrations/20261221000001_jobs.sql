-- Urithi's own background job queue and scheduler, inside Postgres (no Redis, no outside cron service).
--
-- Design taken from the proven Postgres queues (Graphile Worker, River, pg-boss):
--  * Workers claim jobs with FOR UPDATE SKIP LOCKED, so many workers never take the same job.
--  * A claimed job carries a lease (locked_until). If a worker crashes, the lease runs out and another
--    worker picks the job up. Work must therefore be safe to run twice; every Urithi task is.
--  * Failures retry with exponential backoff (2^attempt seconds, at most 1 hour) up to max_attempts,
--    then stay in the table as failed for a person to look at. Nothing is silently dropped.
--  * job_key makes a job unique while it is waiting: adding the same key again does nothing.
--  * Schedules ("run this every N seconds") live in a table; any worker may enqueue a due schedule,
--    and the schedule row lock plus job_key mean it is enqueued once, however many workers run.
--  * New jobs send NOTIFY urithi_jobs so idle workers wake at once instead of waiting for the next poll.
--  * All times come from the database clock, so servers with wrong clocks can't run jobs early.
begin;

create table public.jobs (
  id bigint generated always as identity primary key,
  task text not null check (task ~ '^[a-z][a-z0-9_.]{0,63}$'),
  payload jsonb not null default '{}'::jsonb,
  job_key text unique check (job_key is null or length(job_key) <= 200),
  run_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 10 check (max_attempts between 1 and 100),
  locked_by text,
  locked_until timestamptz,
  last_error text,
  failed_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index jobs_ready on public.jobs (run_at) where failed_at is null;

create table public.job_schedules (
  name text primary key check (name ~ '^[a-z][a-z0-9_.]{0,63}$'),
  task text not null check (task ~ '^[a-z][a-z0-9_.]{0,63}$'),
  every_seconds integer not null check (every_seconds between 10 and 604800),
  next_run_at timestamptz not null default clock_timestamp(),
  enabled boolean not null default true
);

alter table public.jobs enable row level security;
alter table public.job_schedules enable row level security;
revoke all on public.jobs, public.job_schedules from public, anon, authenticated;

create function public.job_notify() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  perform pg_notify('urithi_jobs', new.task);
  return null;
end $$;
create trigger jobs_notify after insert on public.jobs for each row execute function public.job_notify();

-- Add a job. With a key, a job that is still waiting under that key is kept and its id returned.
create function public.job_add(p_task text, p_payload jsonb default '{}'::jsonb, p_key text default null,
  p_run_at timestamptz default null, p_max_attempts integer default 10)
returns bigint language plpgsql security definer set search_path = pg_catalog as $$
declare v_id bigint;
begin
  insert into public.jobs (task, payload, job_key, run_at, max_attempts)
  values (p_task, coalesce(p_payload, '{}'::jsonb), p_key, coalesce(p_run_at, clock_timestamp()), p_max_attempts)
  on conflict (job_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.jobs where job_key = p_key;
  end if;
  return v_id;
end $$;

-- Claim up to p_limit ready jobs for p_tasks, leasing each for p_lease_seconds.
create function public.job_claim(p_worker text, p_tasks text[], p_limit integer default 1, p_lease_seconds integer default 300)
returns table (id bigint, task text, payload jsonb, attempts integer, max_attempts integer)
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if p_limit < 1 or p_limit > 100 or p_lease_seconds < 5 or p_lease_seconds > 86400 or length(coalesce(p_worker, '')) = 0 then
    raise exception 'bad claim arguments' using errcode = '22023';
  end if;
  return query
  with ready as (
    select j.id from public.jobs j
    where j.failed_at is null and j.run_at <= clock_timestamp() and j.task = any(p_tasks)
      and (j.locked_until is null or j.locked_until < clock_timestamp())
    order by j.run_at, j.id
    limit p_limit
    for update skip locked
  )
  update public.jobs j
     set locked_by = p_worker,
         locked_until = clock_timestamp() + make_interval(secs => p_lease_seconds),
         attempts = j.attempts + 1
    from ready where j.id = ready.id
  returning j.id, j.task, j.payload, j.attempts, j.max_attempts;
end $$;

-- Finish a job. Only the worker that last claimed it can finish it. Returns false if another worker took it over.
create function public.job_complete(p_id bigint, p_worker text) returns boolean
language sql security definer set search_path = pg_catalog as $$
  with done as (delete from public.jobs where id = p_id and locked_by = p_worker returning 1)
  select exists (select 1 from done)
$$;

-- Record a failure: retry later with backoff, or mark failed after max_attempts.
create function public.job_fail(p_id bigint, p_worker text, p_error text) returns boolean
language sql security definer set search_path = pg_catalog as $$
  with f as (
    update public.jobs
       set locked_by = null, locked_until = null, last_error = left(coalesce(p_error, 'unknown error'), 2000),
           run_at = clock_timestamp() + make_interval(secs => least(power(2, attempts)::integer, 3600)),
           failed_at = case when attempts >= max_attempts then clock_timestamp() end
     where id = p_id and locked_by = p_worker
    returning 1)
  select exists (select 1 from f)
$$;

-- Enqueue every due schedule once and move it forward. Safe to call from many workers at once.
create function public.job_schedule_tick() returns integer
language plpgsql security definer set search_path = pg_catalog as $$
declare s record; n integer := 0;
begin
  for s in
    select * from public.job_schedules
    where enabled and next_run_at <= clock_timestamp()
    for update skip locked
  loop
    perform public.job_add(s.task, '{}'::jsonb, 'schedule:' || s.name);
    update public.job_schedules
       set next_run_at = greatest(s.next_run_at + make_interval(secs => s.every_seconds), clock_timestamp())
     where name = s.name;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Add or change a schedule (used at worker start-up). Changing the interval keeps the next run time.
create function public.job_schedule_set(p_name text, p_task text, p_every_seconds integer) returns void
language sql security definer set search_path = pg_catalog as $$
  insert into public.job_schedules (name, task, every_seconds) values (p_name, p_task, p_every_seconds)
  on conflict (name) do update set task = excluded.task, every_seconds = excluded.every_seconds
$$;

-- Numbers for the metrics endpoint and the health page.
create function public.job_stats()
returns table (ready bigint, scheduled bigint, running bigint, failed bigint, oldest_ready_seconds double precision)
language sql stable security definer set search_path = pg_catalog as $$
  select
    count(*) filter (where failed_at is null and run_at <= clock_timestamp() and (locked_until is null or locked_until < clock_timestamp())),
    count(*) filter (where failed_at is null and run_at > clock_timestamp() and locked_until is null),
    count(*) filter (where failed_at is null and locked_until >= clock_timestamp()),
    count(*) filter (where failed_at is not null),
    coalesce(extract(epoch from clock_timestamp() - min(run_at) filter (
      where failed_at is null and run_at <= clock_timestamp() and (locked_until is null or locked_until < clock_timestamp()))), 0)::double precision
  from public.jobs
$$;

revoke all on function public.job_add(text, jsonb, text, timestamptz, integer), public.job_claim(text, text[], integer, integer),
  public.job_complete(bigint, text), public.job_fail(bigint, text, text), public.job_schedule_tick(),
  public.job_schedule_set(text, text, integer), public.job_stats(), public.job_notify()
  from public, anon, authenticated;
grant execute on function public.job_add(text, jsonb, text, timestamptz, integer), public.job_claim(text, text[], integer, integer),
  public.job_complete(bigint, text), public.job_fail(bigint, text, text), public.job_schedule_tick(),
  public.job_schedule_set(text, text, integer), public.job_stats()
  to service_role;

commit;
