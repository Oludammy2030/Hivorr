-- Evidence scan retry backoff (EP-02-070 follow-up).
--
-- The worker polls every second, and `release_evidence_scan` used to clear the
-- claim outright. The claim query treats a null claim as immediately claimable,
-- so a transient failure (an engine restart, an R2 blip) was re-claimed about
-- once per second: the 50-attempt budget burned in under a minute and the
-- reference was then skipped for 24 hours. A cold scanner therefore became
-- quarantined uploads instead of a short wait.
--
-- A release now records the earliest time the reference may be claimed again,
-- using exponential backoff from 30 seconds up to a 30-minute ceiling. At that
-- schedule the budget lasts most of the 24-hour window rather than seconds, so
-- a genuine outage waits quietly and a file that can never be scanned is still
-- abandoned by the existing window rule instead of retrying forever.
--
-- The claim and record functions are replaced, not rewritten: signatures and
-- grants are unchanged, so the API and worker roles keep exactly what they had.

set local lock_timeout = '5s';

alter table profile.verification_evidence
  add column scan_next_attempt_at timestamptz;

comment on column profile.verification_evidence.scan_next_attempt_at is
  'Earliest time a released reference may be claimed again. Null means immediately claimable.';

create or replace function profile.claim_evidence_for_scan(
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
       and (e.scan_next_attempt_at is null or e.scan_next_attempt_at <= now())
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
  'Claims up to p_limit pending evidence references for one worker, leasing each for p_lease_ms. Oldest first; a live claim or a reference inside its backoff window is skipped.';

create or replace function profile.record_evidence_scan(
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
         scan_claimed_by = null,
         scan_next_attempt_at = null
   where id = p_id;

  if not found then
    raise exception 'evidence_scan_record_failed: %', p_id using errcode = 'P0002';
  end if;

  return p_state;
end;
$$;

comment on function profile.record_evidence_scan(uuid, text, text, text) is
  'Records the one terminal scan result for a reference the caller holds. Refuses a decided reference or another worker''s claim.';

create or replace function profile.release_evidence_scan(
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
         scan_detail = left(p_detail, 200),
         -- 30s, 60s, 120s ... capped at 30 minutes. The exponent is capped so a
         -- large attempt count cannot overflow the numeric power.
         scan_next_attempt_at = now() + make_interval(
           secs => least(
             30.0 * power(2::double precision, least(greatest(e.scan_attempts - 1, 0), 20)::double precision),
             1800.0
           )
         )
   where e.id = p_id
     and e.scan_state = 'PENDING'
     and e.scan_claimed_by = p_worker;

  return found;
end;
$$;

comment on function profile.release_evidence_scan(uuid, text, text) is
  'Drops a claim without deciding the reference, for a transient failure that should be retried. The reference becomes claimable again after an exponential backoff (30s doubling to a 30-minute ceiling).';
