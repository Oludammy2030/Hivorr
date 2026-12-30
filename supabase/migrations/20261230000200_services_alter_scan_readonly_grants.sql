-- G4-009 Wave B (EP-03 M-03 + L-07): keep scan execution worker-only and
-- replace broad hivorr_readonly table grants with named public projections.
--
-- * Revoke hivorr_api execute from evidence/attachment scan claim/record/release
--   functions in services, messaging, profile and logistics; worker execute
--   grants remain intact. Admin and security scan functions are already
--   worker-only.
-- * Revoke all hivorr_readonly SELECT grants on services base tables and
--   internal views; grant SELECT only on three named public projections
--   (published service listings, open jobs, fee configurations).

set local lock_timeout = '5s';

-- --- Worker-only scan functions ---------------------------------------------

revoke execute on function services.claim_evidence_for_scan(text, integer, bigint) from hivorr_api;
revoke execute on function services.record_evidence_scan(uuid, text, text, text) from hivorr_api;
revoke execute on function services.release_evidence_scan(uuid, text, text) from hivorr_api;
revoke execute on function messaging.claim_attachments_for_scan(text, integer, bigint) from hivorr_api;
revoke execute on function messaging.record_attachment_scan(uuid, text, text, text) from hivorr_api;
revoke execute on function messaging.release_attachment_scan(uuid, text, text) from hivorr_api;
revoke execute on function profile.claim_evidence_for_scan(text, integer, bigint) from hivorr_api;
revoke execute on function profile.record_evidence_scan(uuid, text, text, text) from hivorr_api;
revoke execute on function profile.release_evidence_scan(uuid, text, text) from hivorr_api;
revoke execute on function logistics.claim_evidence_for_scan(text, integer, bigint) from hivorr_api;
revoke execute on function logistics.record_evidence_scan(uuid, text, text, text) from hivorr_api;
revoke execute on function logistics.release_evidence_scan(uuid, text, text) from hivorr_api;

grant execute on function services.claim_evidence_for_scan(text, integer, bigint) to hivorr_worker;
grant execute on function services.record_evidence_scan(uuid, text, text, text) to hivorr_worker;
grant execute on function services.release_evidence_scan(uuid, text, text) to hivorr_worker;
grant execute on function messaging.claim_attachments_for_scan(text, integer, bigint) to hivorr_worker;
grant execute on function messaging.record_attachment_scan(uuid, text, text, text) to hivorr_worker;
grant execute on function messaging.release_attachment_scan(uuid, text, text) to hivorr_worker;
grant execute on function profile.claim_evidence_for_scan(text, integer, bigint) to hivorr_worker;
grant execute on function profile.record_evidence_scan(uuid, text, text, text) to hivorr_worker;
grant execute on function profile.release_evidence_scan(uuid, text, text) to hivorr_worker;
grant execute on function logistics.claim_evidence_for_scan(text, integer, bigint) to hivorr_worker;
grant execute on function logistics.record_evidence_scan(uuid, text, text, text) to hivorr_worker;
grant execute on function logistics.release_evidence_scan(uuid, text, text) to hivorr_worker;

-- --- Narrow readonly services access to named public projections ------------

revoke all on services.fee_configurations,
  services.service_listings,
  services.portfolio_items,
  services.jobs,
  services.applications,
  services.engagements,
  services.milestones,
  services.evidence_references,
  services.deliverables,
  services.deliverable_evidence,
  services.appointments,
  services.availability_windows,
  services.portfolio_media_uploads,
  services.reviews,
  services.review_responses,
  services.earnings_entries,
  services.dispute_evidence,
  services.earnings_summary,
  services.rating_summary
  from hivorr_readonly;

create view services.readonly_public_service_listings
with (security_barrier = true) as
  select id,
         professional_account_id,
         title,
         description,
         profession_id,
         skills,
         rate_amount,
         currency,
         status,
         published_at,
         created_at,
         updated_at
    from services.service_listings
   where status = 'PUBLISHED';

create view services.readonly_public_jobs
with (security_barrier = true) as
  select id,
         client_account_id,
         title,
         description,
         profession_id,
         budget_amount,
         currency,
         location_text,
         status,
         published_at,
         created_at,
         updated_at
    from services.jobs
   where status = 'OPEN';

create view services.readonly_public_fee_configurations
with (security_barrier = true) as
  select id,
         rate_bps,
         currency,
         effective_from,
         effective_to,
         created_at
    from services.fee_configurations;

comment on view services.readonly_public_service_listings is
  'Deliberate owner-rights public projection for hivorr_readonly reporting; exposes only PUBLISHED listings and excludes drafts, paused, archived and private fields.';
comment on view services.readonly_public_jobs is
  'Deliberate owner-rights public projection for hivorr_readonly reporting; exposes only OPEN jobs and excludes drafts, closed jobs and private account fields.';
comment on view services.readonly_public_fee_configurations is
  'Deliberate owner-rights fee configuration projection for hivorr_readonly reporting; excludes creator identity.';

revoke all on services.readonly_public_service_listings from public;
revoke all on services.readonly_public_jobs from public;
revoke all on services.readonly_public_fee_configurations from public;
grant select on services.readonly_public_service_listings to hivorr_readonly;
grant select on services.readonly_public_jobs to hivorr_readonly;
grant select on services.readonly_public_fee_configurations to hivorr_readonly;
