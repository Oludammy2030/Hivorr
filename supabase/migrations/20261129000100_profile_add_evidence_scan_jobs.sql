-- Evidence scan jobs (EP-02-012, scanning slice).
--
-- The API creates a reference and can never decide it: `hivorr_api` holds no
-- UPDATE on profile.verification_evidence, and that stays true. Scanning is the
-- worker's job, so the worker claims a reference, scans the object, and records
-- one terminal result through the two functions below. No table grant is added.
--
-- A claim is a lease, not a transaction: scanning fetches an object over the
-- network and takes seconds, so holding a row lock would pin a connection and
-- block every other worker. A claim older than the lease is reclaimable, which is
-- what recovers a worker that died mid-scan. `scan_attempts` counts claims, so a
-- file that no worker can finish is marked FAILED instead of being retried
-- forever.
--
-- Both functions are SECURITY DEFINER owned by the migration role, which bypasses
-- row level security; the functions themselves are the gate. They are executable
-- by the API role as well as the worker role because both processes currently
-- share one connection string (WORKER_DATABASE_URL is not provisioned). When the
-- worker has its own credential, revoke the API grant in one migration.

set local lock_timeout = '5s';

alter table profile.verification_evidence
  add column scan_claimed_at timestamptz,
  add column scan_claimed_by text,
  add column scan_attempts integer not null default 0,
  add column scanned_at timestamptz,
  add column scan_detail text;

alter table profile.verification_evidence
  add constraint verification_evidence_scan_detail_length
    check (scan_detail is null or length(scan_detail) <= 200),
  add constraint verification_evidence_scan_claimed_by_length
    check (scan_claimed_by is null or length(btrim(scan_claimed_by)) between 1 and 120),
  add constraint verification_evidence_scan_attempts_non_negative
    check (scan_attempts >= 0);

comment on column profile.verification_evidence.scan_claimed_at is
  'Lease start for the current scan claim. Null when no worker holds the file.';
comment on column profile.verification_evidence.scan_claimed_by is
  'Worker id holding the scan claim. Cleared when the scan is recorded or released.';
comment on column profile.verification_evidence.scan_attempts is
  'Claims so far. A file that exhausts the attempt budget is recorded FAILED.';
comment on column profile.verification_evidence.scanned_at is
  'When the terminal scan state was recorded.';
comment on column profile.verification_evidence.scan_detail is
  'Short scan outcome detail: engine response or failure reason. Never file content.';

-- The claim query only ever looks at pending rows.
create index verification_evidence_scan_queue_idx
  on profile.verification_evidence (uploaded_at)
  where scan_state = 'PENDING';

create function profile.claim_evidence_for_scan(
  p_worker text,
  p_limit integer,
  p_lease_ms bigint
)
returns table (
  id uuid,
  submission_id uuid,
  account_id uuid,
  object_key text,
  content_type text,
  size_bytes bigint,
  sha256 text,
  attempts integer,
  uploaded_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker is null or length(btrim(p_worker)) = 0 then
    raise exception 'evidence_scan_worker_required' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'evidence_scan_limit_invalid: %', coalesce(p_limit::text, 'null')
      using errcode = '22023';
  end if;
  if p_lease_ms is null or p_lease_ms < 1000 then
    raise exception 'evidence_scan_lease_invalid: %', coalesce(p_lease_ms::text, 'null')
      using errcode = '22023';
  end if;

  return query
  with claimable as (
    select e.id
      from profile.verification_evidence e
     where e.scan_state = 'PENDING'
       and (
         e.scan_claimed_at is null
         or e.scan_claimed_at < now() - make_interval(secs => (p_lease_ms / 1000.0)::double precision)
       )
     order by e.uploaded_at
     limit p_limit
     for update skip locked
  )
  update profile.verification_evidence e
     set scan_claimed_at = now(),
         scan_claimed_by = p_worker,
         scan_attempts = e.scan_attempts + 1
    from claimable c
   where e.id = c.id
  returning e.id,
            e.submission_id,
            e.account_id,
            e.object_key,
            e.content_type,
            e.size_bytes,
            e.sha256,
            e.scan_attempts,
            e.uploaded_at;
end;
$$;

comment on function profile.claim_evidence_for_scan(text, integer, bigint) is
  'Claims up to p_limit pending evidence references for one worker, leasing each for p_lease_ms. Oldest first; a live claim is skipped.';

revoke all on function profile.claim_evidence_for_scan(text, integer, bigint) from public;
grant execute on function profile.claim_evidence_for_scan(text, integer, bigint) to hivorr_api;
grant execute on function profile.claim_evidence_for_scan(text, integer, bigint) to hivorr_worker;

create function profile.record_evidence_scan(
  p_id uuid,
  p_worker text,
  p_state text,
  p_detail text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_claimed_by text;
begin
  if p_state is null or p_state not in ('CLEAN', 'INFECTED', 'FAILED') then
    raise exception 'evidence_scan_state_invalid: %', coalesce(p_state, 'null')
      using errcode = '22023';
  end if;

  select e.scan_state, e.scan_claimed_by
    into v_state, v_claimed_by
    from profile.verification_evidence e
   where e.id = p_id
   for update;

  if not found then
    raise exception 'evidence_scan_not_found: %', p_id using errcode = 'P0002';
  end if;
  if v_state <> 'PENDING' then
    raise exception 'evidence_scan_already_decided: % is %', p_id, v_state
      using errcode = '23514';
  end if;
  if v_claimed_by is distinct from p_worker then
    raise exception 'evidence_scan_claim_mismatch: % is held by %', p_id,
      coalesce(v_claimed_by, 'nobody')
      using errcode = '42501';
  end if;

  update profile.verification_evidence
     set scan_state = p_state,
         scanned_at = now(),
         scan_detail = left(p_detail, 200),
         scan_claimed_at = null,
         scan_claimed_by = null
   where id = p_id;

  if not found then
    raise exception 'evidence_scan_record_failed: %', p_id using errcode = 'P0002';
  end if;

  return p_state;
end;
$$;

comment on function profile.record_evidence_scan(uuid, text, text, text) is
  'Records the one terminal scan result for a reference the caller holds. Refuses a decided reference or another worker''s claim.';

revoke all on function profile.record_evidence_scan(uuid, text, text, text) from public;
grant execute on function profile.record_evidence_scan(uuid, text, text, text) to hivorr_api;
grant execute on function profile.record_evidence_scan(uuid, text, text, text) to hivorr_worker;

create function profile.release_evidence_scan(
  p_id uuid,
  p_worker text,
  p_detail text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update profile.verification_evidence e
     set scan_claimed_at = null,
         scan_claimed_by = null,
         scan_detail = left(p_detail, 200)
   where e.id = p_id
     and e.scan_state = 'PENDING'
     and e.scan_claimed_by = p_worker;

  return found;
end;
$$;

comment on function profile.release_evidence_scan(uuid, text, text) is
  'Drops a claim without deciding the reference, for a transient failure that should be retried.';

revoke all on function profile.release_evidence_scan(uuid, text, text) from public;
grant execute on function profile.release_evidence_scan(uuid, text, text) to hivorr_api;
grant execute on function profile.release_evidence_scan(uuid, text, text) to hivorr_worker;
