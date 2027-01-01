-- G4-009 M-10 (EP-03 M-10): authoritative fee-snapshot pinning on funding.
--
-- Replaces private.validate_services_milestone() so that the PENDING_FUNDING ->
-- FUNDED transition pins the single effective fee configuration, its rate and
-- database time on the milestone. This file runs after the legacy backfill
-- (20261230000900). The configuration lookup and ambiguity decision are a
-- single SQL statement so they share one MVCC snapshot under READ COMMITTED.
--
-- Forward-only; preserves all prior validator behaviour, signature, owner and
-- search_path hardening.

set local lock_timeout = '5s';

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
        select count(*) over (), c.id, c.rate_bps
          into v_fee_count, v_fee_configuration_id, v_fee_rate_bps
          from services.fee_configurations c
         where c.currency = new.currency
           and c.effective_from <= now()
           and (c.effective_to is null or c.effective_to > now())
         limit 2;
        if not found or v_fee_count = 0 then
          raise exception 'milestone_fee_config_missing' using errcode = '23514';
        end if;
        if v_fee_count > 1 then
          raise exception 'milestone_fee_config_ambiguous' using errcode = '23514';
        end if;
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
  'Milestone terms/status validator: enforces immutable agreed terms and, on PENDING_FUNDING -> FUNDED, authoritatively pins the single effective fee configuration/rate in one statement; the fee snapshot is immutable afterwards and premature/forged values are rejected.';
