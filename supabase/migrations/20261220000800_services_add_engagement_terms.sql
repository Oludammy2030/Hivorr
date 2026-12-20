-- Immutable engagement contract terms snapshot and stricter term immutability
-- (EP-03-020).
--
-- The engagement records a versioned snapshot of the agreed terms: scope,
-- parties, price/currency, release arrangement and milestone schedule
-- (G0-02). `terms_reference` is the versioned reference/hash of that snapshot.
-- Later edits to the job or application cannot rewrite the agreement, and the
-- database trigger refuses any change to the agreed terms after creation.
--
-- The API role loses update privilege on the monetary/release terms columns;
-- only status and completion timestamps remain updatable through the
-- service-layer state machine.

set local lock_timeout = '5s';

alter table services.engagements
  add column terms_version integer not null default 1 check (terms_version > 0);

alter table services.engagements
  add column terms_snapshot jsonb not null default '{}'::jsonb check (
    jsonb_typeof(terms_snapshot) = 'object'
  );

comment on column services.engagements.terms_version is
  'Contract terms snapshot version. Version 1 is the initial agreed terms; later versions are new records, never silent rewrites.';
comment on column services.engagements.terms_snapshot is
  'Immutable snapshot of the agreed contract terms (scope, parties, amount, currency, release arrangement and milestone schedule). Private to the two parties through RLS.';

revoke update (total_amount, currency, release_arrangement)
  on services.engagements from hivorr_api;

create or replace function private.validate_services_engagement()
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
       or new.title <> old.title
       or new.total_amount <> old.total_amount
       or new.currency <> old.currency
       or new.release_arrangement <> old.release_arrangement
       or new.terms_reference <> old.terms_reference
       or new.terms_version <> old.terms_version
       or new.terms_snapshot is distinct from old.terms_snapshot
       or new.created_at <> old.created_at then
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
