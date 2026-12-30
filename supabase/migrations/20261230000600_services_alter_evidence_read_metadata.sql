-- G4-009 Wave C (EP-03 M-04): signed-read metadata for service and dispute evidence.
--
-- The participant-only signed-read lookups now return the stored content type
-- alongside the object key and scan state, so the API can bind the download
-- response to the declared media type and an attachment disposition. No row
-- visibility or participant predicate changes.

set local lock_timeout = '5s';

drop function services.evidence_read_for_participant(uuid, uuid);

create function services.evidence_read_for_participant(
  p_engagement_id uuid,
  p_evidence_id uuid
)
returns table (
  owner_account_id uuid,
  object_key text,
  content_type text,
  scan_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.owner_account_id,
         e.object_key,
         e.content_type,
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
  'Participant-only lookup of a private delivery evidence object key, content type and scan state for signed, audited reads; the professional owns the reference and the client may read only evidence linked to a deliverable of the engagement.';

revoke all on function services.evidence_read_for_participant(uuid, uuid) from public;
grant execute on function services.evidence_read_for_participant(uuid, uuid)
  to hivorr_api, hivorr_readonly;

drop function services.dispute_evidence_read(uuid, uuid);

create function services.dispute_evidence_read(
  p_dispute_id uuid,
  p_evidence_id uuid
)
returns table (
  owner_account_id uuid,
  object_key text,
  content_type text,
  scan_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.owner_account_id,
         e.object_key,
         e.content_type,
         e.scan_state
    from services.dispute_evidence de
    join services.engagements g on g.id = de.engagement_id
    join services.evidence_references e on e.id = de.evidence_id
   where de.dispute_id = p_dispute_id
     and de.evidence_id = p_evidence_id
     and platform.current_account_id() is not null
     and (
       g.client_account_id = platform.current_account_id()
       or g.professional_account_id = platform.current_account_id()
     )
$$;

comment on function services.dispute_evidence_read(uuid, uuid) is
  'Party-only lookup of a private dispute evidence object key, content type and scan state for signed, audited reads; never returns a public URL.';

revoke all on function services.dispute_evidence_read(uuid, uuid) from public;
grant execute on function services.dispute_evidence_read(uuid, uuid)
  to hivorr_api, hivorr_readonly;
