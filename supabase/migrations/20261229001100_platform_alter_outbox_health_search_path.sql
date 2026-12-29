-- G4-009 (EP-03 L-08): pin platform.outbox_health() to an empty search_path.
--
-- Forward-only replacement of the existing SECURITY DEFINER helper. The body
-- already schema-qualifies platform.outbox and uses only pg_catalog built-ins,
-- so empty search_path preserves behaviour while removing the platform, pg_temp
-- search-path exposure. PUBLIC execute stays revoked with the same worker and
-- readonly execute grants.

create or replace function platform.outbox_health()
returns table (
  pending bigint,
  leased bigint,
  dead_lettered bigint,
  oldest_pending_at timestamptz
)
language sql
security definer
stable
set search_path = ''
as $$
  select
    count(*) filter (
      where processed_at is null
        and dead_lettered_at is null
        and superseded_at is null
    ),
    count(*) filter (
      where processed_at is null
        and dead_lettered_at is null
        and superseded_at is null
        and locked_at is not null
        and locked_at > now() - interval '5 minutes'
    ),
    count(*) filter (where dead_lettered_at is not null),
    min(occurred_at) filter (
      where processed_at is null
        and dead_lettered_at is null
        and superseded_at is null
    )
  from platform.outbox
$$;

comment on function platform.outbox_health() is
  'Queue health counters; superseded events are retained but excluded from pending, leased and oldest-pending health.';

revoke all on function platform.outbox_health() from public;
grant execute on function platform.outbox_health() to hivorr_worker, hivorr_readonly;
