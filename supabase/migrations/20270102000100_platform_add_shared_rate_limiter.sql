-- G4-009 EP-02 M-02: shared fixed-window rate-limit store.
--
-- The API's abuse controls previously used a per-process in-memory Map, which
-- is bypassable as soon as more than one API instance serves traffic. This
-- migration adds a platform-owned shared bucket table and an atomic
-- security-definer consume function so every API instance observes one
-- consistent fixed-window counter.
--
-- The table has no API/worker/readonly table grants; all access is through
-- platform.consume_rate_limit, which is granted only to hivorr_api. The
-- function uses database clock_timestamp(), locks one bucket row, and returns
-- allowed/retry-after/remaining without exposing other callers' keys.

set local lock_timeout = '5s';

create table platform.rate_limit_buckets (
  limit_key text primary key check (length(limit_key) between 1 and 400),
  count integer not null check (count >= 0),
  reset_at timestamptz not null,
  updated_at timestamptz not null default now()
);

comment on table platform.rate_limit_buckets is
  'Shared fixed-window rate-limit counters (EP-02 M-02). Accessed only through platform.consume_rate_limit; no direct API/worker grants.';
comment on column platform.rate_limit_buckets.limit_key is
  'Stable caller scope key (for example user id, IP, or webhook caller); never exposed back to callers.';
comment on column platform.rate_limit_buckets.reset_at is
  'End of the current fixed window. Rows are deleted opportunistically once older than one hour.';

create index rate_limit_buckets_reset_at_idx
  on platform.rate_limit_buckets (reset_at);

alter table platform.rate_limit_buckets enable row level security;
alter table platform.rate_limit_buckets force row level security;

create policy rate_limit_buckets_definer_all on platform.rate_limit_buckets
  for all to hivorr_migrator, postgres using (true) with check (true);

revoke all on platform.rate_limit_buckets from public, hivorr_api, hivorr_worker, hivorr_readonly;

create function platform.consume_rate_limit(
  p_key text,
  p_window_ms integer,
  p_max integer
)
returns table (
  allowed boolean,
  retry_after_seconds integer,
  remaining integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval;
  v_row platform.rate_limit_buckets%rowtype;
  v_retry integer;
begin
  if p_key is null or length(p_key) < 1 or length(p_key) > 400 then
    raise exception 'rate_limit_key_invalid' using errcode = '22023';
  end if;
  if p_window_ms is null or p_window_ms < 1000 or p_window_ms > 3600000 then
    raise exception 'rate_limit_window_invalid' using errcode = '22023';
  end if;
  if p_max is null or p_max < 1 or p_max > 100000 then
    raise exception 'rate_limit_max_invalid' using errcode = '22023';
  end if;

  v_window := make_interval(secs => p_window_ms::double precision / 1000.0);

  insert into platform.rate_limit_buckets as buckets (limit_key, count, reset_at, updated_at)
  values (p_key, 0, v_now, v_now)
  on conflict (limit_key) do nothing;

  select buckets.* into v_row
    from platform.rate_limit_buckets buckets
   where buckets.limit_key = p_key
   for update;

  if v_row.reset_at <= v_now then
    update platform.rate_limit_buckets buckets
       set count = 1,
           reset_at = v_now + v_window,
           updated_at = v_now
     where buckets.limit_key = p_key
     returning buckets.* into v_row;

    delete from platform.rate_limit_buckets buckets
     where buckets.reset_at <= v_now - interval '1 hour'
       and buckets.limit_key <> p_key;

    return query select true, 0, greatest(0, p_max - 1);
  elsif v_row.count >= p_max then
    v_retry := greatest(
      1,
      ceil(extract(epoch from (v_row.reset_at - v_now)))::integer
    );
    return query select false, v_retry, 0;
  else
    update platform.rate_limit_buckets buckets
       set count = v_row.count + 1,
           updated_at = v_now
     where buckets.limit_key = p_key
     returning buckets.* into v_row;

    return query select true, 0, greatest(0, p_max - v_row.count);
  end if;
end;
$$;

comment on function platform.consume_rate_limit(text, integer, integer) is
  'Atomically consumes one fixed-window rate-limit slot for the caller scope key and returns allowed/retry-after/remaining (EP-02 M-02).';

revoke all on function platform.consume_rate_limit(text, integer, integer) from public;
grant execute on function platform.consume_rate_limit(text, integer, integer) to hivorr_api;
