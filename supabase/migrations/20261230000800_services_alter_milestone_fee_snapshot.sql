-- G4-009 M-10 (EP-03 M-10 / BD-D02): pin the professional services fee
-- configuration and rate at escrow funding.
--
-- Release-time selection could apply a rate change to work already funded and
-- committed, retroactively changing professional net earnings. Funding is the
-- binding commitment point: the milestone now records the single effective
-- configuration (`fee_configuration_id`, `fee_rate_bps`, `fee_pinned_at`) when
-- it transitions PENDING_FUNDING -> FUNDED. The trigger is authoritative and
-- fails closed on missing/ambiguous configuration. Release paths validate and
-- compute from the pinned snapshot; they never select by effective window.
--
-- Forward-only; existing milestone columns/signatures are preserved. The new
-- columns are trigger-managed: existing table-level SELECT grants inherit to
-- them (both API and worker must read the pinned snapshot at release), and no
-- UPDATE grant is added for hivorr_api or hivorr_worker.

set local lock_timeout = '5s';

alter table services.milestones
  add column fee_configuration_id uuid
    references services.fee_configurations (id) on delete restrict,
  add column fee_rate_bps integer,
  add column fee_pinned_at timestamptz;

alter table services.milestones
  add constraint milestones_fee_pin_shape check (
    (fee_configuration_id is null and fee_rate_bps is null and fee_pinned_at is null)
    or (
      fee_configuration_id is not null
      and fee_rate_bps is not null
      and fee_pinned_at is not null
    )
  ),
  add constraint milestones_fee_rate_range check (
    fee_rate_bps is null or fee_rate_bps between 0 and 10000
  );

comment on column services.milestones.fee_configuration_id is
  'Fee configuration row pinned when the milestone was funded (EP-03 M-10). Immutable after funding; trigger-managed.';
comment on column services.milestones.fee_rate_bps is
  'Fee rate in basis points copied from the pinned configuration at funding; release computes from this snapshot, not the current effective configuration.';
comment on column services.milestones.fee_pinned_at is
  'Database time when the fee configuration and rate were pinned at funding.';

-- FORCE RLS requires an owner policy so the security-definer milestone trigger
-- and the migration backfill (owned by hivorr_migrator, no BYPASSRLS) can read
-- the selected fee configuration row.
create policy fee_configurations_definer_select on services.fee_configurations
  for select to hivorr_migrator, postgres using (true);

-- Best-effort legacy backfill for active non-terminal milestones that were
-- funded before the snapshot columns existed. Rows without exactly one
-- currently effective configuration stay unpinned and fail closed at release.
update services.milestones m
   set fee_configuration_id = c.id,
       fee_rate_bps = c.rate_bps,
       fee_pinned_at = coalesce(m.updated_at, now())
  from services.fee_configurations c
 where m.status in (
         'FUNDED', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'REJECTED', 'DISPUTED'
       )
   and m.fee_configuration_id is null
   and c.currency = m.currency
   and c.effective_from <= now()
   and (c.effective_to is null or c.effective_to > now())
   and (
     select count(*)
       from services.fee_configurations c2
      where c2.currency = m.currency
        and c2.effective_from <= now()
        and (c2.effective_to is null or c2.effective_to > now())
   ) = 1;

create or replace function private.validate_services_milestone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_currency text;
  v_fee_count integer;
  v_fee_configuration_id uuid;
  v_fee_rate_bps integer;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'PENDING_FUNDING' then
      raise exception 'milestone_initial_status_invalid' using errcode = '23514';
    end if;
    if new.fee_configuration_id is not null
       or new.fee_rate_bps is not null
       or new.fee_pinned_at is not null then
      raise exception 'milestone_fee_pin_premature' using errcode = '23514';
    end if;
  else
    if new.engagement_id <> old.engagement_id
       or new.sequence <> old.sequence
       or new.amount <> old.amount
       or new.currency <> old.currency
       or new.created_at <> old.created_at then
      raise exception 'milestone_terms_immutable' using errcode = '23514';
    end if;

    if old.fee_configuration_id is not null
       or old.fee_rate_bps is not null
       or old.fee_pinned_at is not null then
      if new.fee_configuration_id is distinct from old.fee_configuration_id
         or new.fee_rate_bps is distinct from old.fee_rate_bps
         or new.fee_pinned_at is distinct from old.fee_pinned_at then
        raise exception 'milestone_fee_pin_immutable' using errcode = '23514';
      end if;
    else
      -- The snapshot is trigger-managed: callers cannot supply it directly.
      if new.fee_configuration_id is not null
         or new.fee_rate_bps is not null
         or new.fee_pinned_at is not null then
        raise exception 'milestone_fee_pin_managed' using errcode = '23514';
      end if;
      if old.status = 'PENDING_FUNDING' and new.status = 'FUNDED' then
        select count(*)
          into v_fee_count
          from services.fee_configurations c
         where c.currency = new.currency
           and c.effective_from <= now()
           and (c.effective_to is null or c.effective_to > now());
        if v_fee_count = 0 then
          raise exception 'milestone_fee_config_missing' using errcode = '23514';
        end if;
        if v_fee_count > 1 then
          raise exception 'milestone_fee_config_ambiguous' using errcode = '23514';
        end if;
        select c.id, c.rate_bps
          into v_fee_configuration_id, v_fee_rate_bps
          from services.fee_configurations c
         where c.currency = new.currency
           and c.effective_from <= now()
           and (c.effective_to is null or c.effective_to > now());
        if v_fee_configuration_id is null or v_fee_rate_bps is null then
          raise exception 'milestone_fee_config_missing' using errcode = '23514';
        end if;
        new.fee_configuration_id := v_fee_configuration_id;
        new.fee_rate_bps := v_fee_rate_bps;
        new.fee_pinned_at := now();
      end if;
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

comment on function private.validate_services_milestone() is
  'Milestone terms/status validator: enforces immutable agreed terms and, on PENDING_FUNDING -> FUNDED, authoritatively pins the single effective fee configuration/rate; the fee snapshot is immutable afterwards and premature/forged values are rejected.';
