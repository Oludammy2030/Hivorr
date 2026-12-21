-- Professional services schema, constraints and row-level security (EP-03-010).
--
-- Tables for service listings, portfolio items, jobs, applications,
-- engagements, milestones, deliverables, deliverable evidence references,
-- appointments, double-blind reviews and responses, earnings read models and
-- effective-dated fee configuration.
--
-- Recorded decisions implemented structurally:
--   * G0-02 (2026-12-20): every engagement has at least one milestone; a simple
--     engagement is one milestone covering the full agreed amount; the sum of
--     milestone amounts equals the engagement total and all share its currency.
--   * G0-04 (2026-12-20): one review per party per completed engagement, within
--     the 14-day review window; integer 1-5 rating; immutable review content;
--     one immutable response; moderation hides with a reason and timestamp.
--   * G0-11 (2026-12-20): no self-dealing exceptions — an account cannot apply
--     to its own job or be both parties to one engagement.
--   * BD-D03 (2026-12-20): milestone states cover release, refund, partial
--     release/refund and dispute outcomes; release policy execution arrives in
--     EP-03-030/032, not here.
--   * Two-party invariant: every engagement has one client and one professional
--     with distinct accounts; no third-party payee column exists.
--
-- The ledger remains the source of truth for money. `services.earnings_entries`
-- is an append-only read-model projection keyed by the ledger journal entry;
-- it stores no wallet balance and no client calculation. The fee configuration
-- has no seeded rows (exact rates are BD-D02 and remain open).
--
-- No service module code, endpoint or UI is added here; every table forces RLS
-- and the API role receives only the narrow operations listed at the end.

set local lock_timeout = '5s';

-- --- Tables -----------------------------------------------------------------

create table services.fee_configurations (
  id uuid primary key default platform.uuidv7(),
  rate_bps integer not null check (rate_bps between 0 and 10000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_by uuid references identity.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (currency, effective_from),
  check (effective_to is null or effective_to > effective_from)
);

comment on table services.fee_configurations is
  'Effective-dated services fee configuration (BD-D02). No rate is hard-coded and no row is seeded; a missing applicable row denies the fee step.';
comment on column services.fee_configurations.rate_bps is
  'Fee rate in basis points (100 = 1%). Configuration only; exact rates remain a founder decision.';

create table services.service_listings (
  id uuid primary key default platform.uuidv7(),
  professional_account_id uuid not null references identity.accounts (id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  description text not null check (length(btrim(description)) between 1 and 4000),
  profession_id uuid,
  skills text[] not null default '{}'::text[] check (
    cardinality(skills) <= 50 and array_position(skills, null::text) is null
  ),
  rate_amount numeric(20, 4) not null check (rate_amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'DRAFT' check (status in (
    'DRAFT',
    'PUBLISHED',
    'PAUSED',
    'ARCHIVED'
  )),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'PUBLISHED' or published_at is not null)
);

comment on table services.service_listings is
  'A professional service listing. Drafts remain private to the owner; only PUBLISHED rows are publicly discoverable. Publish capability checks live in the service layer.';
comment on column services.service_listings.professional_account_id is
  'Owning professional account. Only this account may read a draft or mutate the listing.';
comment on column services.service_listings.published_at is
  'Set when first published; required while status is PUBLISHED.';

create table services.portfolio_items (
  id uuid primary key default platform.uuidv7(),
  professional_account_id uuid not null references identity.accounts (id) on delete restrict,
  title text not null check (length(btrim(title)) between 1 and 160),
  description text check (description is null or length(description) <= 2000),
  media_key text check (
    media_key is null or length(btrim(media_key)) between 1 and 512
  ),
  profession_id uuid,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table services.portfolio_items is
  'Professional portfolio and proof-of-work metadata. Media uses the public-media bucket only; private evidence and contract data must never be projected.';
comment on column services.portfolio_items.media_key is
  'Object key in the public-media bucket; never a private-documents key and never a URL with credentials.';

create table services.jobs (
  id uuid primary key default platform.uuidv7(),
  client_account_id uuid not null references identity.accounts (id) on delete restrict,
  business_id uuid references profile.businesses (id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  description text not null check (length(btrim(description)) between 1 and 8000),
  profession_id uuid,
  budget_amount numeric(20, 4) not null check (budget_amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  location_text text check (location_text is null or length(btrim(location_text)) between 1 and 200),
  status text not null default 'DRAFT' check (status in (
    'DRAFT',
    'OPEN',
    'PAUSED',
    'CLOSED',
    'CANCELLED'
  )),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'OPEN' or published_at is not null)
);

comment on table services.jobs is
  'A client job post. A business-backed job references the account''s verified business profile; the business is never a second account or wallet.';
comment on column services.jobs.business_id is
  'Optional verified profile.businesses row owned by the same account; validated by trigger.';

create table services.applications (
  id uuid primary key default platform.uuidv7(),
  job_id uuid not null references services.jobs (id) on delete restrict,
  professional_account_id uuid not null references identity.accounts (id) on delete restrict,
  cover_note text not null check (length(btrim(cover_note)) between 1 and 4000),
  proposed_amount numeric(20, 4) check (proposed_amount is null or proposed_amount >= 0),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  status text not null default 'DRAFT' check (status in (
    'DRAFT',
    'SUBMITTED',
    'SHORTLISTED',
    'REJECTED',
    'WITHDRAWN',
    'ACCEPTED'
  )),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((proposed_amount is null) = (currency is null)),
  check ((status = 'DRAFT') = (submitted_at is null))
);

comment on table services.applications is
  'A professional application to a job. One active application per job and applicant; self-application is refused by trigger and RLS.';
comment on column services.applications.status is
  'DRAFT -> SUBMITTED -> SHORTLISTED/REJECTED/WITHDRAWN/ACCEPTED; ACCEPTED, REJECTED and WITHDRAWN are terminal.';

create unique index applications_active_idx
  on services.applications (job_id, professional_account_id)
  where status in ('DRAFT', 'SUBMITTED', 'SHORTLISTED', 'ACCEPTED');

create table services.engagements (
  id uuid primary key default platform.uuidv7(),
  job_id uuid not null references services.jobs (id) on delete restrict,
  application_id uuid not null unique references services.applications (id) on delete restrict,
  client_account_id uuid not null references identity.accounts (id) on delete restrict,
  professional_account_id uuid not null references identity.accounts (id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  total_amount numeric(20, 4) not null check (total_amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  release_arrangement text not null check (release_arrangement in (
    'daily',
    'weekly',
    'monthly',
    'milestone',
    'completion'
  )),
  status text not null default 'PENDING_FUNDING' check (status in (
    'PENDING_FUNDING',
    'ACTIVE',
    'COMPLETED',
    'CANCELLED',
    'DISPUTED'
  )),
  terms_reference text not null check (length(btrim(terms_reference)) between 1 and 120),
  completed_at timestamptz,
  review_window_closes_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (client_account_id <> professional_account_id),
  check (
    (status = 'COMPLETED') = (completed_at is not null and review_window_closes_at is not null)
  )
);

comment on table services.engagements is
  'The two-party contract for a job. Exactly one client and one professional with distinct accounts; no third-party payee exists.';
comment on column services.engagements.release_arrangement is
  'Recorded BD-D03 release arrangement chosen for the engagement.';
comment on column services.engagements.review_window_closes_at is
  'G0-04: completed_at + 14 days. Reviews are accepted only before this instant.';

create unique index engagements_active_job_idx
  on services.engagements (job_id)
  where status in ('PENDING_FUNDING', 'ACTIVE', 'DISPUTED');

create table services.milestones (
  id uuid primary key default platform.uuidv7(),
  engagement_id uuid not null references services.engagements (id) on delete restrict,
  sequence integer not null check (sequence > 0),
  title text not null check (length(btrim(title)) between 1 and 160),
  description text check (description is null or length(description) <= 4000),
  amount numeric(20, 4) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'PENDING_FUNDING' check (status in (
    'PENDING_FUNDING',
    'FUNDED',
    'SUBMITTED',
    'REVISION_REQUESTED',
    'APPROVED',
    'REJECTED',
    'RELEASED',
    'REFUNDED',
    'CANCELLED',
    'DISPUTED',
    'PARTIALLY_RELEASED'
  )),
  due_at timestamptz,
  submitted_at timestamptz,
  approved_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (engagement_id, sequence),
  check (
    status not in ('SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'REJECTED')
    or submitted_at is not null
  ),
  check (status <> 'APPROVED' or approved_at is not null),
  check (status not in ('RELEASED', 'PARTIALLY_RELEASED') or released_at is not null)
);

comment on table services.milestones is
  'A milestone within an engagement. G0-02: every engagement has at least one; simple engagements have one milestone for the full amount.';
comment on column services.milestones.status is
  'Lifecycle constrained by trigger; BD-D03 outcomes include RELEASED, REFUNDED and PARTIALLY_RELEASED.';

create unique index milestones_one_active_review_idx
  on services.milestones (engagement_id)
  where status in ('SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'REJECTED', 'DISPUTED');

create table services.evidence_references (
  id uuid primary key default platform.uuidv7(),
  owner_account_id uuid not null references identity.accounts (id) on delete restrict,
  bucket text not null default 'private-documents' check (bucket = 'private-documents'),
  object_key text not null check (length(btrim(object_key)) between 1 and 512),
  content_type text not null check (length(btrim(content_type)) between 1 and 120),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  scan_state text not null default 'PENDING' check (scan_state in (
    'PENDING',
    'CLEAN',
    'INFECTED',
    'FAILED'
  )),
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (bucket, object_key)
);

comment on table services.evidence_references is
  'Private document reference for deliverables and disputes. Stores object metadata only, never the document or a public URL; access is signed and audited by the service.';

create table services.deliverables (
  id uuid primary key default platform.uuidv7(),
  milestone_id uuid not null references services.milestones (id) on delete restrict,
  submitted_by_account_id uuid not null references identity.accounts (id) on delete restrict,
  description text not null check (length(btrim(description)) between 1 and 4000),
  status text not null default 'SUBMITTED' check (status in (
    'SUBMITTED',
    'ACCEPTED',
    'REJECTED',
    'SUPERSEDED'
  )),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'SUBMITTED' or reviewed_at is null),
  check (status not in ('ACCEPTED', 'REJECTED') or reviewed_at is not null)
);

comment on table services.deliverables is
  'Proof-of-work submitted by the engagement professional for one milestone. Content is immutable; only review status changes.';

create table services.deliverable_evidence (
  deliverable_id uuid not null references services.deliverables (id) on delete restrict,
  evidence_id uuid not null references services.evidence_references (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (deliverable_id, evidence_id)
);

comment on table services.deliverable_evidence is
  'Link between a deliverable and its private evidence references. Append-only; a reference belongs to one uploader account.';

create table services.appointments (
  id uuid primary key default platform.uuidv7(),
  engagement_id uuid not null references services.engagements (id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null check (length(btrim(timezone)) between 1 and 64),
  status text not null default 'SCHEDULED' check (status in (
    'SCHEDULED',
    'RESCHEDULED',
    'CANCELLED',
    'COMPLETED'
  )),
  note text check (note is null or length(note) <= 1000),
  created_by_account_id uuid not null references identity.accounts (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

comment on table services.appointments is
  'Participant appointment within an engagement. Stored in UTC with an explicit IANA timezone; no map, geo-radius or dispatch behaviour.';

create table services.reviews (
  id uuid primary key default platform.uuidv7(),
  engagement_id uuid not null references services.engagements (id) on delete restrict,
  reviewer_account_id uuid not null references identity.accounts (id) on delete restrict,
  reviewee_account_id uuid not null references identity.accounts (id) on delete restrict,
  rating integer not null check (rating between 1 and 5),
  comment text check (comment is null or length(comment) <= 2000),
  status text not null default 'SUBMITTED' check (status in (
    'SUBMITTED',
    'REVEALED',
    'MODERATED'
  )),
  created_at timestamptz not null default now(),
  revealed_at timestamptz,
  moderated_at timestamptz,
  moderation_reason text check (
    moderation_reason is null or length(btrim(moderation_reason)) between 1 and 1000
  ),
  moderated_by uuid references identity.users (id) on delete restrict,
  unique (engagement_id, reviewer_account_id),
  check (reviewer_account_id <> reviewee_account_id),
  check (
    (status = 'MODERATED') = (moderated_at is not null and moderation_reason is not null)
  )
);

comment on table services.reviews is
  'Double-blind review for a completed engagement (G0-04): one review per party, 1-5 stars, 14-day window, hidden until revealed, immutable content, moderation hides with reason and audit.';
comment on column services.reviews.reviewee_account_id is
  'The other party to the engagement; set by trigger from the engagement parties.';

create table services.review_responses (
  id uuid primary key default platform.uuidv7(),
  review_id uuid not null unique references services.reviews (id) on delete restrict,
  responder_account_id uuid not null references identity.accounts (id) on delete restrict,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

comment on table services.review_responses is
  'One immutable response by the reviewed party to a revealed review (G0-04).';

create table services.earnings_entries (
  id uuid primary key default platform.uuidv7(),
  engagement_id uuid not null references services.engagements (id) on delete restrict,
  milestone_id uuid not null references services.milestones (id) on delete restrict,
  professional_account_id uuid not null references identity.accounts (id) on delete restrict,
  ledger_entry_id uuid not null unique references finance.journal_entries (id) on delete restrict,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  gross_amount numeric(20, 4) not null check (gross_amount > 0),
  fee_amount numeric(20, 4) not null check (fee_amount >= 0),
  net_amount numeric(20, 4) not null check (net_amount >= 0),
  activity_id text not null default 'services.offer' check (activity_id = 'services.offer'),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (gross_amount = fee_amount + net_amount)
);

comment on table services.earnings_entries is
  'Append-only services earnings read-model projection derived from ledger release entries. The ledger is the source of truth; no balance column and no client calculation.';

create view services.earnings_summary
with (security_invoker = true) as
  select engagement_id,
         milestone_id,
         currency,
         sum(gross_amount)::numeric(20, 4) as gross_amount,
         sum(fee_amount)::numeric(20, 4) as fee_amount,
         sum(net_amount)::numeric(20, 4) as net_amount
    from services.earnings_entries
   group by engagement_id, milestone_id, currency;

comment on view services.earnings_summary is
  'Per-engagement/milestone earnings aggregate derived from services.earnings_entries; security_invoker so owner RLS applies.';

-- --- Supporting indexes -----------------------------------------------------

create index service_listings_professional_idx
  on services.service_listings (professional_account_id, status);
create index service_listings_public_idx
  on services.service_listings (status, published_at desc);
create index service_listings_profession_idx
  on services.service_listings (profession_id)
  where profession_id is not null;

create index portfolio_items_professional_idx
  on services.portfolio_items (professional_account_id, status);
create index portfolio_items_status_idx
  on services.portfolio_items (status);

create index jobs_client_idx
  on services.jobs (client_account_id, status);
create index jobs_status_idx
  on services.jobs (status, published_at desc);
create index jobs_business_idx
  on services.jobs (business_id)
  where business_id is not null;

create index applications_job_idx
  on services.applications (job_id, status);
create index applications_professional_idx
  on services.applications (professional_account_id, status);

create index engagements_client_idx
  on services.engagements (client_account_id, status);
create index engagements_professional_idx
  on services.engagements (professional_account_id, status);
create index engagements_job_idx
  on services.engagements (job_id);

create index milestones_engagement_idx
  on services.milestones (engagement_id, sequence);
create index milestones_status_idx
  on services.milestones (engagement_id, status);

create index evidence_references_owner_idx
  on services.evidence_references (owner_account_id, uploaded_at desc);

create index deliverables_milestone_idx
  on services.deliverables (milestone_id, submitted_at desc);
create index deliverables_submitter_idx
  on services.deliverables (submitted_by_account_id);
create index deliverable_evidence_evidence_idx
  on services.deliverable_evidence (evidence_id);

create index appointments_engagement_idx
  on services.appointments (engagement_id, starts_at);
create index appointments_creator_idx
  on services.appointments (created_by_account_id);

create index reviews_engagement_idx
  on services.reviews (engagement_id, status);
create index reviews_reviewer_idx
  on services.reviews (reviewer_account_id);
create index reviews_reviewee_idx
  on services.reviews (reviewee_account_id, status);

create index earnings_entries_professional_idx
  on services.earnings_entries (professional_account_id, occurred_at desc);
create index earnings_entries_engagement_idx
  on services.earnings_entries (engagement_id, milestone_id);

create index fee_configurations_currency_idx
  on services.fee_configurations (currency, effective_from);

-- --- Shared helper and trigger functions ------------------------------------

create function private.services_engagement_participant(p_engagement_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from services.engagements e
     where e.id = p_engagement_id
       and platform.current_account_id() is not null
       and (e.client_account_id = platform.current_account_id()
            or e.professional_account_id = platform.current_account_id())
  )
$$;

comment on function private.services_engagement_participant(uuid) is
  'True when the current account is a party to the engagement. Security definer so RLS policies can check party scope without a recursive policy read.';

revoke all on function private.services_engagement_participant(uuid) from public;
grant execute on function private.services_engagement_participant(uuid) to hivorr_api, hivorr_readonly;

create function private.services_milestone_participant(p_milestone_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from services.milestones m
      join services.engagements e on e.id = m.engagement_id
     where m.id = p_milestone_id
       and platform.current_account_id() is not null
       and (e.client_account_id = platform.current_account_id()
            or e.professional_account_id = platform.current_account_id())
  )
$$;

comment on function private.services_milestone_participant(uuid) is
  'True when the current account is a party to the milestone''s engagement.';

revoke all on function private.services_milestone_participant(uuid) from public;
grant execute on function private.services_milestone_participant(uuid) to hivorr_api, hivorr_readonly;

create function private.services_deliverable_participant(p_deliverable_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from services.deliverables d
      join services.milestones m on m.id = d.milestone_id
      join services.engagements e on e.id = m.engagement_id
     where d.id = p_deliverable_id
       and platform.current_account_id() is not null
       and (e.client_account_id = platform.current_account_id()
            or e.professional_account_id = platform.current_account_id())
  )
$$;

comment on function private.services_deliverable_participant(uuid) is
  'True when the current account is a party to the deliverable''s engagement.';

revoke all on function private.services_deliverable_participant(uuid) from public;
grant execute on function private.services_deliverable_participant(uuid) to hivorr_api, hivorr_readonly;

create function private.reject_services_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'services_record_append_only' using errcode = '42501';
end;
$$;

create function private.services_transition_allowed(
  p_entity text,
  p_from text,
  p_to text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_from = p_to then true
    when p_entity = 'job' then
      case
        when p_from = 'DRAFT' and p_to in ('OPEN', 'CANCELLED') then true
        when p_from = 'OPEN' and p_to in ('PAUSED', 'CLOSED', 'CANCELLED') then true
        when p_from = 'PAUSED' and p_to in ('OPEN', 'CLOSED', 'CANCELLED') then true
        else false
      end
    when p_entity = 'application' then
      case
        when p_from = 'DRAFT' and p_to = 'SUBMITTED' then true
        when p_from = 'SUBMITTED'
          and p_to in ('SHORTLISTED', 'REJECTED', 'WITHDRAWN', 'ACCEPTED') then true
        when p_from = 'SHORTLISTED'
          and p_to in ('ACCEPTED', 'REJECTED', 'WITHDRAWN') then true
        else false
      end
    when p_entity = 'engagement' then
      case
        when p_from = 'PENDING_FUNDING' and p_to in ('ACTIVE', 'CANCELLED') then true
        when p_from = 'ACTIVE' and p_to in ('COMPLETED', 'CANCELLED', 'DISPUTED') then true
        when p_from = 'DISPUTED' and p_to in ('COMPLETED', 'CANCELLED') then true
        else false
      end
    when p_entity = 'milestone' then
      case
        when p_from = 'PENDING_FUNDING' and p_to in ('FUNDED', 'CANCELLED') then true
        when p_from = 'FUNDED'
          and p_to in ('SUBMITTED', 'DISPUTED', 'REFUNDED', 'CANCELLED') then true
        when p_from = 'SUBMITTED'
          and p_to in ('APPROVED', 'REJECTED', 'REVISION_REQUESTED', 'RELEASED', 'DISPUTED') then true
        when p_from = 'REVISION_REQUESTED'
          and p_to in ('SUBMITTED', 'DISPUTED', 'CANCELLED') then true
        when p_from = 'APPROVED' and p_to in ('RELEASED', 'DISPUTED') then true
        when p_from = 'REJECTED' and p_to in ('REVISION_REQUESTED', 'DISPUTED') then true
        when p_from = 'DISPUTED'
          and p_to in ('RELEASED', 'REFUNDED', 'PARTIALLY_RELEASED') then true
        else false
      end
    when p_entity = 'deliverable' then
      case
        when p_from = 'SUBMITTED' and p_to in ('ACCEPTED', 'REJECTED', 'SUPERSEDED') then true
        when p_from in ('ACCEPTED', 'REJECTED') and p_to = 'SUPERSEDED' then true
        else false
      end
    when p_entity = 'appointment' then
      case
        when p_from = 'SCHEDULED' and p_to in ('RESCHEDULED', 'CANCELLED', 'COMPLETED') then true
        when p_from = 'RESCHEDULED' and p_to in ('RESCHEDULED', 'CANCELLED', 'COMPLETED') then true
        else false
      end
    when p_entity = 'review' then
      case
        when p_from = 'SUBMITTED' and p_to in ('REVEALED', 'MODERATED') then true
        when p_from = 'REVEALED' and p_to = 'MODERATED' then true
        else false
      end
    else false
  end
$$;

comment on function private.services_transition_allowed(text, text, text) is
  'Services state transition table enforced by trigger, mirroring the shared status vocabulary and the recorded BD-D03/G0-02/G0-04 decisions.';

create function private.enforce_services_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity text;
begin
  v_entity := case tg_table_name
    when 'jobs' then 'job'
    when 'applications' then 'application'
    when 'engagements' then 'engagement'
    when 'milestones' then 'milestone'
    when 'deliverables' then 'deliverable'
    when 'appointments' then 'appointment'
    when 'reviews' then 'review'
    else null
  end;

  if v_entity is null then
    raise exception 'services_transition_entity_unknown' using errcode = '22023';
  end if;

  if new.status is distinct from old.status
     and not private.services_transition_allowed(v_entity, old.status, new.status) then
    raise exception 'services_transition_invalid: % % -> %', v_entity, old.status, new.status
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create function private.validate_services_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_owner uuid;
begin
  if tg_op = 'UPDATE' then
    if new.client_account_id <> old.client_account_id
       or new.created_at <> old.created_at then
      raise exception 'job_owner_immutable' using errcode = '23514';
    end if;
  end if;

  if new.business_id is not null then
    select b.account_id into v_business_owner
      from profile.businesses b
     where b.id = new.business_id;
    if not found then
      raise exception 'job_business_not_found' using errcode = '23503';
    end if;
    if v_business_owner <> new.client_account_id then
      raise exception 'job_business_owner_mismatch' using errcode = '23514';
    end if;
  end if;

  if new.status = 'OPEN' and new.published_at is null then
    new.published_at := now();
  end if;

  return new;
end;
$$;

create function private.validate_services_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_account_id uuid;
  v_job_status text;
begin
  if tg_op = 'INSERT' then
    if new.status not in ('DRAFT', 'SUBMITTED') then
      raise exception 'application_initial_status_invalid' using errcode = '23514';
    end if;
  else
    if new.job_id <> old.job_id
       or new.professional_account_id <> old.professional_account_id
       or new.created_at <> old.created_at then
      raise exception 'application_identity_immutable' using errcode = '23514';
    end if;
  end if;

  select j.client_account_id, j.status into v_client_account_id, v_job_status
    from services.jobs j
   where j.id = new.job_id;
  if not found then
    raise exception 'job_not_found' using errcode = '23503';
  end if;

  if v_client_account_id = new.professional_account_id then
    raise exception 'self_application_forbidden' using errcode = '23514';
  end if;

  if (tg_op = 'INSERT' and new.status = 'SUBMITTED')
     or (tg_op = 'UPDATE' and old.status = 'DRAFT' and new.status = 'SUBMITTED') then
    if v_job_status <> 'OPEN' then
      raise exception 'job_not_open' using errcode = '23514';
    end if;
    if new.submitted_at is null then
      new.submitted_at := now();
    end if;
  end if;

  return new;
end;
$$;

create function private.validate_services_engagement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_application_job_id uuid;
  v_application_professional_id uuid;
  v_application_status text;
  v_job_client_id uuid;
  v_expected_reviewee uuid;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'PENDING_FUNDING' then
      raise exception 'engagement_initial_status_invalid' using errcode = '23514';
    end if;
  else
    if new.job_id <> old.job_id
       or new.application_id <> old.application_id
       or new.client_account_id <> old.client_account_id
       or new.professional_account_id <> old.professional_account_id
       or new.terms_reference <> old.terms_reference
       or new.created_at <> old.created_at then
      raise exception 'engagement_terms_immutable' using errcode = '23514';
    end if;
    if old.status <> 'PENDING_FUNDING'
       and (new.total_amount <> old.total_amount
            or new.currency <> old.currency
            or new.release_arrangement <> old.release_arrangement) then
      raise exception 'engagement_terms_immutable' using errcode = '23514';
    end if;
  end if;

  if new.client_account_id = new.professional_account_id then
    raise exception 'self_engagement_forbidden' using errcode = '23514';
  end if;

  select a.job_id, a.professional_account_id, a.status
    into v_application_job_id, v_application_professional_id, v_application_status
    from services.applications a
   where a.id = new.application_id;
  if not found then
    raise exception 'application_not_found' using errcode = '23503';
  end if;

  select j.client_account_id into v_job_client_id
    from services.jobs j
   where j.id = new.job_id;
  if not found then
    raise exception 'job_not_found' using errcode = '23503';
  end if;

  if v_application_status <> 'ACCEPTED' then
    raise exception 'application_not_accepted' using errcode = '23514';
  end if;

  if v_application_job_id <> new.job_id
     or v_application_professional_id <> new.professional_account_id
     or v_job_client_id <> new.client_account_id then
    raise exception 'engagement_application_mismatch' using errcode = '23514';
  end if;

  if new.status = 'COMPLETED' then
    if new.completed_at is null then
      new.completed_at := now();
    end if;
    new.review_window_closes_at := new.completed_at + interval '14 days';
  end if;

  return new;
end;
$$;

create function private.validate_services_milestone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_currency text;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'PENDING_FUNDING' then
      raise exception 'milestone_initial_status_invalid' using errcode = '23514';
    end if;
  else
    if new.engagement_id <> old.engagement_id
       or new.sequence <> old.sequence
       or new.amount <> old.amount
       or new.currency <> old.currency
       or new.created_at <> old.created_at then
      raise exception 'milestone_terms_immutable' using errcode = '23514';
    end if;
  end if;

  select e.currency into v_currency
    from services.engagements e
   where e.id = new.engagement_id;
  if not found then
    raise exception 'engagement_not_found' using errcode = '23503';
  end if;

  if new.currency <> v_currency then
    raise exception 'milestone_currency_mismatch' using errcode = '23514';
  end if;

  if new.status in ('SUBMITTED', 'APPROVED', 'RELEASED', 'PARTIALLY_RELEASED') then
    if new.submitted_at is null then
      new.submitted_at := now();
    end if;
  end if;
  if new.status = 'APPROVED' and new.approved_at is null then
    new.approved_at := now();
  end if;
  if new.status in ('RELEASED', 'PARTIALLY_RELEASED') and new.released_at is null then
    new.released_at := now();
  end if;

  return new;
end;
$$;

create function private.validate_services_deliverable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_milestone_status text;
  v_professional_id uuid;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'SUBMITTED' then
      raise exception 'deliverable_initial_status_invalid' using errcode = '23514';
    end if;
  else
    if new.milestone_id <> old.milestone_id
       or new.submitted_by_account_id <> old.submitted_by_account_id
       or new.description <> old.description
       or new.submitted_at <> old.submitted_at
       or new.created_at <> old.created_at then
      raise exception 'deliverable_content_immutable' using errcode = '23514';
    end if;
  end if;

  select m.status, e.professional_account_id
    into v_milestone_status, v_professional_id
    from services.milestones m
    join services.engagements e on e.id = m.engagement_id
   where m.id = new.milestone_id;
  if not found then
    raise exception 'milestone_not_found' using errcode = '23503';
  end if;

  if new.submitted_by_account_id <> v_professional_id then
    raise exception 'deliverable_submitter_not_professional' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' and v_milestone_status not in ('FUNDED', 'REVISION_REQUESTED') then
    raise exception 'milestone_not_open_for_delivery' using errcode = '23514';
  end if;

  if new.status in ('ACCEPTED', 'REJECTED') and new.reviewed_at is null then
    new.reviewed_at := now();
  end if;

  return new;
end;
$$;

create function private.validate_services_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_id uuid;
  v_professional_id uuid;
  v_engagement_status text;
  v_window_closes_at timestamptz;
  v_expected_reviewee uuid;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'SUBMITTED' then
      raise exception 'review_initial_status_invalid' using errcode = '23514';
    end if;

    select e.client_account_id, e.professional_account_id, e.status, e.review_window_closes_at
      into v_client_id, v_professional_id, v_engagement_status, v_window_closes_at
      from services.engagements e
     where e.id = new.engagement_id;
    if not found then
      raise exception 'engagement_not_found' using errcode = '23503';
    end if;

    if new.reviewer_account_id not in (v_client_id, v_professional_id) then
      raise exception 'review_reviewer_not_party' using errcode = '23514';
    end if;

    v_expected_reviewee := case
      when new.reviewer_account_id = v_client_id then v_professional_id
      else v_client_id
    end;

    if new.reviewee_account_id is null then
      new.reviewee_account_id := v_expected_reviewee;
    end if;
    if new.reviewee_account_id <> v_expected_reviewee then
      raise exception 'review_reviewee_mismatch' using errcode = '23514';
    end if;
    if v_engagement_status <> 'COMPLETED' then
      raise exception 'engagement_not_completed' using errcode = '23514';
    end if;
    if v_window_closes_at is null or now() > v_window_closes_at then
      raise exception 'review_window_closed' using errcode = '23514';
    end if;
  else
    if new.engagement_id <> old.engagement_id
       or new.reviewer_account_id <> old.reviewer_account_id
       or new.reviewee_account_id <> old.reviewee_account_id
       or new.rating <> old.rating
       or new.comment is distinct from old.comment
       or new.created_at <> old.created_at then
      raise exception 'review_content_immutable' using errcode = '23514';
    end if;
  end if;

  if new.status = 'REVEALED' and new.revealed_at is null then
    new.revealed_at := now();
  end if;
  if new.status = 'MODERATED' then
    if new.moderation_reason is null then
      raise exception 'review_moderation_reason_required' using errcode = '23514';
    end if;
    if new.moderated_at is null then
      new.moderated_at := now();
    end if;
  end if;

  return new;
end;
$$;

create function private.validate_services_review_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reviewee_id uuid;
  v_status text;
begin
  select r.reviewee_account_id, r.status into v_reviewee_id, v_status
    from services.reviews r
   where r.id = new.review_id;
  if not found then
    raise exception 'review_not_found' using errcode = '23503';
  end if;
  if new.responder_account_id <> v_reviewee_id then
    raise exception 'review_response_responder_invalid' using errcode = '23514';
  end if;
  if v_status <> 'REVEALED' then
    raise exception 'review_not_revealed' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function private.validate_services_earnings_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_engagement_id uuid;
  v_professional_id uuid;
begin
  select m.engagement_id, e.professional_account_id
    into v_engagement_id, v_professional_id
    from services.milestones m
    join services.engagements e on e.id = m.engagement_id
   where m.id = new.milestone_id;
  if not found then
    raise exception 'milestone_not_found' using errcode = '23503';
  end if;
  if new.engagement_id <> v_engagement_id
     or new.professional_account_id <> v_professional_id then
    raise exception 'earnings_link_mismatch' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function private.services_assert_engagement_milestones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_engagement_id uuid;
  v_currency text;
  v_total numeric(20, 4);
  v_count integer;
  v_sum numeric(20, 4);
begin
  if tg_table_name = 'engagements' then
    v_engagement_id := new.id;
  elsif tg_op = 'DELETE' then
    v_engagement_id := old.engagement_id;
  else
    v_engagement_id := new.engagement_id;
  end if;

  select e.currency, e.total_amount into v_currency, v_total
    from services.engagements e
   where e.id = v_engagement_id;
  if not found then
    return null;
  end if;

  select count(*)::integer, coalesce(sum(m.amount), 0)::numeric(20, 4)
    into v_count, v_sum
    from services.milestones m
   where m.engagement_id = v_engagement_id;

  if v_count < 1 then
    raise exception 'engagement_requires_milestone' using errcode = '23514';
  end if;
  if v_sum <> v_total then
    raise exception 'engagement_milestone_total_mismatch' using errcode = '23514';
  end if;
  if exists (
    select 1 from services.milestones m
     where m.engagement_id = v_engagement_id
       and m.currency <> v_currency
  ) then
    raise exception 'milestone_currency_mismatch' using errcode = '23514';
  end if;

  return null;
end;
$$;

-- --- Triggers ---------------------------------------------------------------

create trigger service_listings_touch_updated_at
before update on services.service_listings
for each row execute function platform.touch_updated_at();

create trigger portfolio_items_touch_updated_at
before update on services.portfolio_items
for each row execute function platform.touch_updated_at();

create trigger jobs_touch_updated_at
before update on services.jobs
for each row execute function platform.touch_updated_at();

create trigger applications_touch_updated_at
before update on services.applications
for each row execute function platform.touch_updated_at();

create trigger engagements_touch_updated_at
before update on services.engagements
for each row execute function platform.touch_updated_at();

create trigger milestones_touch_updated_at
before update on services.milestones
for each row execute function platform.touch_updated_at();

create trigger deliverables_touch_updated_at
before update on services.deliverables
for each row execute function platform.touch_updated_at();

create trigger appointments_touch_updated_at
before update on services.appointments
for each row execute function platform.touch_updated_at();

create trigger jobs_validate
before insert or update on services.jobs
for each row execute function private.validate_services_job();

create trigger applications_validate
before insert or update on services.applications
for each row execute function private.validate_services_application();

create trigger engagements_validate
before insert or update on services.engagements
for each row execute function private.validate_services_engagement();

create trigger milestones_validate
before insert or update on services.milestones
for each row execute function private.validate_services_milestone();

create trigger deliverables_validate
before insert or update on services.deliverables
for each row execute function private.validate_services_deliverable();

create trigger reviews_validate
before insert or update on services.reviews
for each row execute function private.validate_services_review();

create trigger review_responses_validate
before insert on services.review_responses
for each row execute function private.validate_services_review_response();

create trigger earnings_entries_validate
before insert on services.earnings_entries
for each row execute function private.validate_services_earnings_entry();

create trigger jobs_status_transition
before update of status on services.jobs
for each row execute function private.enforce_services_transition();

create trigger applications_status_transition
before update of status on services.applications
for each row execute function private.enforce_services_transition();

create trigger engagements_status_transition
before update of status on services.engagements
for each row execute function private.enforce_services_transition();

create trigger milestones_status_transition
before update of status on services.milestones
for each row execute function private.enforce_services_transition();

create trigger deliverables_status_transition
before update of status on services.deliverables
for each row execute function private.enforce_services_transition();

create trigger appointments_status_transition
before update of status on services.appointments
for each row execute function private.enforce_services_transition();

create trigger reviews_status_transition
before update of status on services.reviews
for each row execute function private.enforce_services_transition();

create constraint trigger engagements_milestones_check
after insert or update on services.engagements
deferrable initially deferred
for each row execute function private.services_assert_engagement_milestones();

create constraint trigger milestones_engagement_check
after insert or update or delete on services.milestones
deferrable initially deferred
for each row execute function private.services_assert_engagement_milestones();

create trigger review_responses_append_only
before update or delete on services.review_responses
for each row execute function private.reject_services_append_only();

create trigger deliverable_evidence_append_only
before update or delete on services.deliverable_evidence
for each row execute function private.reject_services_append_only();

create trigger earnings_entries_append_only
before update or delete on services.earnings_entries
for each row execute function private.reject_services_append_only();

-- --- Row-level security -----------------------------------------------------

alter table services.fee_configurations enable row level security;
alter table services.fee_configurations force row level security;
alter table services.service_listings enable row level security;
alter table services.service_listings force row level security;
alter table services.portfolio_items enable row level security;
alter table services.portfolio_items force row level security;
alter table services.jobs enable row level security;
alter table services.jobs force row level security;
alter table services.applications enable row level security;
alter table services.applications force row level security;
alter table services.engagements enable row level security;
alter table services.engagements force row level security;
alter table services.milestones enable row level security;
alter table services.milestones force row level security;
alter table services.evidence_references enable row level security;
alter table services.evidence_references force row level security;
alter table services.deliverables enable row level security;
alter table services.deliverables force row level security;
alter table services.deliverable_evidence enable row level security;
alter table services.deliverable_evidence force row level security;
alter table services.appointments enable row level security;
alter table services.appointments force row level security;
alter table services.reviews enable row level security;
alter table services.reviews force row level security;
alter table services.review_responses enable row level security;
alter table services.review_responses force row level security;
alter table services.earnings_entries enable row level security;
alter table services.earnings_entries force row level security;

revoke all on services.fee_configurations from public;
revoke all on services.service_listings from public;
revoke all on services.portfolio_items from public;
revoke all on services.jobs from public;
revoke all on services.applications from public;
revoke all on services.engagements from public;
revoke all on services.milestones from public;
revoke all on services.evidence_references from public;
revoke all on services.deliverables from public;
revoke all on services.deliverable_evidence from public;
revoke all on services.appointments from public;
revoke all on services.reviews from public;
revoke all on services.review_responses from public;
revoke all on services.earnings_entries from public;
revoke all on services.earnings_summary from public;

create policy fee_configurations_select on services.fee_configurations
  for select using (platform.current_account_id() is not null);

create policy service_listings_select on services.service_listings
  for select using (
    platform.current_account_id() is not null
    and (
      status = 'PUBLISHED'
      or professional_account_id = platform.current_account_id()
    )
  );
create policy service_listings_insert on services.service_listings
  for insert with check (professional_account_id = platform.current_account_id());
create policy service_listings_update on services.service_listings
  for update
  using (professional_account_id = platform.current_account_id())
  with check (professional_account_id = platform.current_account_id());

create policy portfolio_items_select on services.portfolio_items
  for select using (
    platform.current_account_id() is not null
    and (
      status = 'PUBLISHED'
      or professional_account_id = platform.current_account_id()
    )
  );
create policy portfolio_items_insert on services.portfolio_items
  for insert with check (professional_account_id = platform.current_account_id());
create policy portfolio_items_update on services.portfolio_items
  for update
  using (professional_account_id = platform.current_account_id())
  with check (professional_account_id = platform.current_account_id());

create policy jobs_select on services.jobs
  for select using (
    platform.current_account_id() is not null
    and (status = 'OPEN' or client_account_id = platform.current_account_id())
  );
create policy jobs_insert on services.jobs
  for insert with check (client_account_id = platform.current_account_id());
create policy jobs_update on services.jobs
  for update
  using (client_account_id = platform.current_account_id())
  with check (client_account_id = platform.current_account_id());

create policy applications_select on services.applications
  for select using (
    platform.current_account_id() is not null
    and (
      professional_account_id = platform.current_account_id()
      or exists (
        select 1 from services.jobs j
         where j.id = job_id
           and j.client_account_id = platform.current_account_id()
      )
    )
  );
create policy applications_insert on services.applications
  for insert with check (
    professional_account_id = platform.current_account_id()
    and exists (
      select 1 from services.jobs j
       where j.id = job_id
         and j.status = 'OPEN'
         and j.client_account_id <> platform.current_account_id()
    )
  );
create policy applications_update on services.applications
  for update
  using (
    professional_account_id = platform.current_account_id()
    or exists (
      select 1 from services.jobs j
       where j.id = job_id
         and j.client_account_id = platform.current_account_id()
    )
  )
  with check (
    professional_account_id = platform.current_account_id()
    or exists (
      select 1 from services.jobs j
       where j.id = job_id
         and j.client_account_id = platform.current_account_id()
    )
  );

create policy engagements_select on services.engagements
  for select using (
    client_account_id = platform.current_account_id()
    or professional_account_id = platform.current_account_id()
  );
create policy engagements_insert on services.engagements
  for insert with check (
    client_account_id = platform.current_account_id()
    and professional_account_id <> platform.current_account_id()
    and exists (
      select 1 from services.jobs j
       where j.id = job_id
         and j.client_account_id = platform.current_account_id()
    )
  );
create policy engagements_update on services.engagements
  for update
  using (
    client_account_id = platform.current_account_id()
    or professional_account_id = platform.current_account_id()
  )
  with check (
    client_account_id = platform.current_account_id()
    or professional_account_id = platform.current_account_id()
  );

create policy milestones_select on services.milestones
  for select using (private.services_engagement_participant(engagement_id));
create policy milestones_insert on services.milestones
  for insert with check (
    exists (
      select 1 from services.engagements e
       where e.id = engagement_id
         and e.client_account_id = platform.current_account_id()
    )
  );
create policy milestones_update on services.milestones
  for update
  using (private.services_engagement_participant(engagement_id))
  with check (private.services_engagement_participant(engagement_id));

create policy evidence_references_select on services.evidence_references
  for select using (owner_account_id = platform.current_account_id());
create policy evidence_references_insert on services.evidence_references
  for insert with check (owner_account_id = platform.current_account_id());

create policy deliverables_select on services.deliverables
  for select using (private.services_milestone_participant(milestone_id));
create policy deliverables_insert on services.deliverables
  for insert with check (
    submitted_by_account_id = platform.current_account_id()
    and private.services_milestone_participant(milestone_id)
  );
create policy deliverables_update on services.deliverables
  for update
  using (private.services_milestone_participant(milestone_id))
  with check (private.services_milestone_participant(milestone_id));

create policy deliverable_evidence_select on services.deliverable_evidence
  for select using (private.services_deliverable_participant(deliverable_id));
create policy deliverable_evidence_insert on services.deliverable_evidence
  for insert with check (
    private.services_deliverable_participant(deliverable_id)
    and exists (
      select 1 from services.evidence_references e
       where e.id = evidence_id
         and e.owner_account_id = platform.current_account_id()
    )
  );

create policy appointments_select on services.appointments
  for select using (private.services_engagement_participant(engagement_id));
create policy appointments_insert on services.appointments
  for insert with check (
    created_by_account_id = platform.current_account_id()
    and private.services_engagement_participant(engagement_id)
  );
create policy appointments_update on services.appointments
  for update
  using (private.services_engagement_participant(engagement_id))
  with check (private.services_engagement_participant(engagement_id));

create policy reviews_select on services.reviews
  for select using (
    platform.current_account_id() is not null
    and (
      status = 'REVEALED'
      or reviewer_account_id = platform.current_account_id()
    )
  );
create policy reviews_insert on services.reviews
  for insert with check (
    reviewer_account_id = platform.current_account_id()
    and status = 'SUBMITTED'
  );
create policy reviews_update on services.reviews
  for update
  using (
    reviewer_account_id = platform.current_account_id()
    or reviewee_account_id = platform.current_account_id()
  )
  with check (
    reviewer_account_id = platform.current_account_id()
    or reviewee_account_id = platform.current_account_id()
  );

create policy review_responses_select on services.review_responses
  for select using (
    platform.current_account_id() is not null
    and exists (
      select 1 from services.reviews r
       where r.id = review_id
         and (
           r.status = 'REVEALED'
           or r.reviewer_account_id = platform.current_account_id()
         )
    )
  );
create policy review_responses_insert on services.review_responses
  for insert with check (
    responder_account_id = platform.current_account_id()
    and exists (
      select 1 from services.reviews r
       where r.id = review_id
         and r.reviewee_account_id = platform.current_account_id()
         and r.status = 'REVEALED'
    )
  );

create policy earnings_entries_select on services.earnings_entries
  for select using (professional_account_id = platform.current_account_id());

-- --- Grants -----------------------------------------------------------------

grant usage on schema services to hivorr_api, hivorr_readonly;

grant select on services.fee_configurations to hivorr_api, hivorr_readonly;

grant select, insert on services.service_listings to hivorr_api;
grant update (title, description, profession_id, skills, rate_amount, currency, status, published_at)
  on services.service_listings to hivorr_api;
grant select on services.service_listings to hivorr_readonly;

grant select, insert on services.portfolio_items to hivorr_api;
grant update (title, description, media_key, profession_id, status)
  on services.portfolio_items to hivorr_api;
grant select on services.portfolio_items to hivorr_readonly;

grant select, insert on services.jobs to hivorr_api;
grant update (business_id, title, description, profession_id, budget_amount, currency, location_text, status, published_at)
  on services.jobs to hivorr_api;
grant select on services.jobs to hivorr_readonly;

grant select, insert on services.applications to hivorr_api;
grant update (cover_note, proposed_amount, currency, status, submitted_at)
  on services.applications to hivorr_api;
grant select on services.applications to hivorr_readonly;

grant select, insert on services.engagements to hivorr_api;
grant update (total_amount, currency, release_arrangement, status, completed_at, review_window_closes_at)
  on services.engagements to hivorr_api;
grant select on services.engagements to hivorr_readonly;

grant select, insert on services.milestones to hivorr_api;
grant update (title, description, due_at, status, submitted_at, approved_at, released_at)
  on services.milestones to hivorr_api;
grant select on services.milestones to hivorr_readonly;

grant select, insert on services.evidence_references to hivorr_api;
grant select on services.evidence_references to hivorr_readonly;

grant select, insert on services.deliverables to hivorr_api;
grant update (status, reviewed_at) on services.deliverables to hivorr_api;
grant select on services.deliverables to hivorr_readonly;

grant select, insert on services.deliverable_evidence to hivorr_api;
grant select on services.deliverable_evidence to hivorr_readonly;

grant select, insert on services.appointments to hivorr_api;
grant update (starts_at, ends_at, timezone, status, note)
  on services.appointments to hivorr_api;
grant select on services.appointments to hivorr_readonly;

grant select, insert on services.reviews to hivorr_api;
grant update (status, revealed_at, moderated_at, moderation_reason, moderated_by)
  on services.reviews to hivorr_api;
grant select on services.reviews to hivorr_readonly;

grant select, insert on services.review_responses to hivorr_api;
grant select on services.review_responses to hivorr_readonly;

grant select on services.earnings_entries to hivorr_api, hivorr_readonly;
grant select on services.earnings_summary to hivorr_api, hivorr_readonly;
