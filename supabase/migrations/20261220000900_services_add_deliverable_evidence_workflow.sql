-- Services delivery evidence scanning, private participant read and metadata
-- lookup (EP-03-021).
--
-- Delivery evidence is stored as private object metadata only. The provider
-- records a PENDING reference and uploads through a signed URL; the existing
-- evidence scan worker claims and decides the reference through narrow
-- security-definer functions (the API role holds no UPDATE on the table).
-- Clients may read signed, audited URLs only for evidence linked to a
-- deliverable of their engagement; metadata projections never include the
-- object key or a URL.

set local lock_timeout = '5s';

alter table services.evidence_references
  add column scan_claimed_at timestamptz,
  add column scan_claimed_by text,
  add column scan_attempts integer not null default 0,
  add column scan_next_attempt_at timestamptz,
  add column scanned_at timestamptz,
  add column scan_detail text;

alter table services.evidence_references
  add constraint services_evidence_scan_detail_length
    check (scan_detail is null or length(scan_detail) <= 200),
  add constraint services_evidence_scan_claimed_by_length
    check (scan_claimed_by is null or length(btrim(scan_claimed_by)) between 1 and 120),
  add constraint services_evidence_scan_attempts_non_negative
    check (scan_attempts >= 0);

comment on column services.evidence_references.scan_claimed_at is
  'Lease start for the current scan claim. Null when no worker holds the file.';
comment on column services.evidence_references.scan_claimed_by is
  'Worker id holding the scan claim. Cleared when the scan is recorded or released.';
comment on column services.evidence_references.scan_attempts is
  'Claims so far. A file that exhausts the attempt budget is recorded FAILED.';
comment on column services.evidence_references.scan_next_attempt_at is
  'Earliest time a released reference may be claimed again. Null means immediately claimable.';
comment on column services.evidence_references.scanned_at is
  'When the terminal scan state was recorded.';
comment on column services.evidence_references.scan_detail is
  'Short scan outcome detail: engine response or failure reason. Never file content.';

create index services_evidence_scan_queue_idx
  on services.evidence_references (uploaded_at)
  where scan_state = 'PENDING';

-- Definer owner policies for FORCE RLS so the narrow read/scan functions work
-- under the migration owner without granting the API role table update access.
create policy evidence_references_definer_select on services.evidence_references
  for select to hivorr_migrator, postgres using (true);
create policy evidence_references_definer_update on services.evidence_references
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy deliverables_definer_select on services.deliverables
  for select to hivorr_migrator, postgres using (true);
create policy milestones_definer_select on services.milestones
  for select to hivorr_migrator, postgres using (true);
create policy deliverable_evidence_definer_select on services.deliverable_evidence
  for select to hivorr_migrator, postgres using (true);

create function services.claim_evidence_for_scan(
  p_worker text,
  p_limit integer,
  p_lease_ms bigint
)
returns table (
  id uuid,
  owner_account_id uuid,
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
      from services.evidence_references e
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
  update services.evidence_references e
     set scan_claimed_at = now(),
         scan_claimed_by = p_worker,
         scan_attempts = e.scan_attempts + 1
    from claimable c
   where e.id = c.id
  returning e.id,
            e.owner_account_id,
            e.object_key,
            e.content_type,
            e.size_bytes,
            e.sha256,
            e.scan_attempts,
            e.uploaded_at;
end;
$$;

comment on function services.claim_evidence_for_scan(text, integer, bigint) is
  'Claims up to p_limit pending services delivery evidence references for one worker, leasing each for p_lease_ms. Oldest first; a live claim or a reference inside its backoff window is skipped.';

revoke all on function services.claim_evidence_for_scan(text, integer, bigint) from public;
grant execute on function services.claim_evidence_for_scan(text, integer, bigint)
  to hivorr_api, hivorr_worker;

create function services.record_evidence_scan(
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
    from services.evidence_references e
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

  update services.evidence_references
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

comment on function services.record_evidence_scan(uuid, text, text, text) is
  'Records the one terminal scan result for a services evidence reference the caller holds. Refuses a decided reference or another worker''s claim.';

revoke all on function services.record_evidence_scan(uuid, text, text, text) from public;
grant execute on function services.record_evidence_scan(uuid, text, text, text)
  to hivorr_api, hivorr_worker;

create function services.release_evidence_scan(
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
  update services.evidence_references e
     set scan_claimed_at = null,
         scan_claimed_by = null,
         scan_detail = left(p_detail, 200),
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

comment on function services.release_evidence_scan(uuid, text, text) is
  'Drops a claim without deciding a services evidence reference, for a transient failure retried after exponential backoff (30s doubling to a 30-minute ceiling).';

revoke all on function services.release_evidence_scan(uuid, text, text) from public;
grant execute on function services.release_evidence_scan(uuid, text, text)
  to hivorr_api, hivorr_worker;

create function services.deliverable_evidence_metadata(
  p_deliverable_id uuid
)
returns table (
  evidence_id uuid,
  content_type text,
  size_bytes bigint,
  sha256 text,
  scan_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id as evidence_id,
         e.content_type,
         e.size_bytes,
         e.sha256,
         e.scan_state
    from services.deliverables d
    join services.milestones m on m.id = d.milestone_id
    join services.engagements g on g.id = m.engagement_id
    join services.deliverable_evidence de on de.deliverable_id = d.id
    join services.evidence_references e on e.id = de.evidence_id
   where d.id = p_deliverable_id
     and platform.current_account_id() is not null
     and (
       g.client_account_id = platform.current_account_id()
       or g.professional_account_id = platform.current_account_id()
     )
   order by e.uploaded_at, e.id
$$;

comment on function services.deliverable_evidence_metadata(uuid) is
  'Participant-only metadata projection for a deliverable''s private evidence references; never returns object keys or URLs.';

revoke all on function services.deliverable_evidence_metadata(uuid) from public;
grant execute on function services.deliverable_evidence_metadata(uuid)
  to hivorr_api, hivorr_readonly;

create function services.evidence_read_for_participant(
  p_engagement_id uuid,
  p_evidence_id uuid
)
returns table (
  owner_account_id uuid,
  object_key text,
  scan_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.owner_account_id,
         e.object_key,
         e.scan_state
    from services.evidence_references e
    join services.engagements g on g.id = p_engagement_id
   where e.id = p_evidence_id
     and platform.current_account_id() is not null
     and (
       g.client_account_id = platform.current_account_id()
       or g.professional_account_id = platform.current_account_id()
     )
     and e.owner_account_id = g.professional_account_id
     and (
       g.professional_account_id = platform.current_account_id()
       or exists (
         select 1
           from services.deliverable_evidence de
           join services.deliverables d on d.id = de.deliverable_id
           join services.milestones m on m.id = d.milestone_id
          where de.evidence_id = e.id
            and m.engagement_id = g.id
       )
     )
$$;

comment on function services.evidence_read_for_participant(uuid, uuid) is
  'Participant-only lookup of a private delivery evidence object key for signed, audited reads; the professional owns the reference and the client may read only evidence linked to a deliverable of the engagement.';

revoke all on function services.evidence_read_for_participant(uuid, uuid) from public;
grant execute on function services.evidence_read_for_participant(uuid, uuid)
  to hivorr_api, hivorr_readonly;
