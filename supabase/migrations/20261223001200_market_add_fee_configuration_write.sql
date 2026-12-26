-- Fee configuration write path and reason metadata (EP-04-031, D-04-05, G0-02).
--
-- Adds operator reason metadata and effective-window overlap protection to the
-- two effective-dated NGN configuration tables created by EP-04-012. Two
-- security-definer functions are the only write path: they require
-- `admin.configuration.write`, a reason, a valid effective window and NGN-only
-- values, and insert immutable history rows (no update or delete API). The
-- service layer appends the audit record in the same transaction.
--
-- No row is seeded and no rate, fee or effective date is hard-coded or
-- defaulted. Production values and dates remain a founder/operator act (G0-02);
-- staging synthetic fixtures are separate labelled test data.

set local lock_timeout = '5s';

-- --- Operator metadata and reason constraints ------------------------------

alter table market.delivery_fee_configurations
  add column reason text;
alter table market.seller_commission_configurations
  add column reason text;

alter table market.delivery_fee_configurations
  add constraint delivery_fee_configurations_reason_length
  check (reason is null or length(btrim(reason)) between 5 and 500);
alter table market.seller_commission_configurations
  add constraint seller_commission_configurations_reason_length
  check (reason is null or length(btrim(reason)) between 5 and 500);

comment on column market.delivery_fee_configurations.reason is
  'Operator reason recorded with the effective-dated fee configuration row; required by the privileged write function.';
comment on column market.seller_commission_configurations.reason is
  'Operator reason recorded with the effective-dated commission row; required by the privileged write function.';

-- --- Effective-window overlap guards ---------------------------------------

create function market.validate_delivery_fee_configuration_window()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.effective_to is not null and new.effective_to <= new.effective_from then
    raise exception 'delivery_fee_configuration_window_invalid' using errcode = '23514';
  end if;

  if exists (
    select 1
      from market.delivery_fee_configurations c
     where c.id is distinct from new.id
       and c.currency = new.currency
       and c.effective_from < coalesce(new.effective_to, 'infinity'::timestamptz)
       and coalesce(c.effective_to, 'infinity'::timestamptz) > new.effective_from
  ) then
    raise exception 'delivery_fee_configuration_overlap' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function market.validate_delivery_fee_configuration_window() is
  'Rejects overlapping or invalid half-open [effective_from, effective_to) delivery fee configuration windows for the same currency.';
revoke all on function market.validate_delivery_fee_configuration_window() from public;

create function market.validate_seller_commission_configuration_window()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.effective_to is not null and new.effective_to <= new.effective_from then
    raise exception 'seller_commission_configuration_window_invalid' using errcode = '23514';
  end if;

  if exists (
    select 1
      from market.seller_commission_configurations c
     where c.id is distinct from new.id
       and c.currency = new.currency
       and c.effective_from < coalesce(new.effective_to, 'infinity'::timestamptz)
       and coalesce(c.effective_to, 'infinity'::timestamptz) > new.effective_from
  ) then
    raise exception 'seller_commission_configuration_overlap' using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function market.validate_seller_commission_configuration_window() is
  'Rejects overlapping or invalid half-open [effective_from, effective_to) seller commission windows for the same currency.';
revoke all on function market.validate_seller_commission_configuration_window() from public;

create trigger delivery_fee_configurations_validate_window
before insert or update of currency, effective_from, effective_to
on market.delivery_fee_configurations
for each row execute function market.validate_delivery_fee_configuration_window();

create trigger seller_commission_configurations_validate_window
before insert or update of currency, effective_from, effective_to
on market.seller_commission_configurations
for each row execute function market.validate_seller_commission_configuration_window();

-- --- Forced-RLS definer policies for the narrow write path -----------------

create policy delivery_fee_configurations_definer_select on market.delivery_fee_configurations
  for select to hivorr_migrator, postgres using (true);
create policy delivery_fee_configurations_definer_insert on market.delivery_fee_configurations
  for insert to hivorr_migrator, postgres with check (true);
create policy seller_commission_configurations_definer_select
  on market.seller_commission_configurations
  for select to hivorr_migrator, postgres using (true);
create policy seller_commission_configurations_definer_insert
  on market.seller_commission_configurations
  for insert to hivorr_migrator, postgres with check (true);

-- --- Privileged write path --------------------------------------------------

create function market.create_delivery_fee_configuration(
  p_actor_user_id uuid,
  p_base_fee numeric,
  p_included_km numeric,
  p_per_km_fee numeric,
  p_included_kg numeric,
  p_per_kg_fee numeric,
  p_rider_share_bps integer,
  p_effective_from timestamptz,
  p_effective_to timestamptz,
  p_reason text
)
returns market.delivery_fee_configurations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row market.delivery_fee_configurations%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if p_actor_user_id is null
     or not admin.actor_holds_platform_permission(
       p_actor_user_id,
       'admin.configuration.write'
     ) then
    raise exception 'fee_configuration_write_forbidden' using errcode = '42501';
  end if;

  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'fee_configuration_reason_invalid' using errcode = '22023';
  end if;

  if p_effective_from is null then
    raise exception 'fee_configuration_effective_from_required' using errcode = '22023';
  end if;

  if p_effective_to is not null and p_effective_to <= p_effective_from then
    raise exception 'fee_configuration_effective_window_invalid' using errcode = '22023';
  end if;

  if p_base_fee is null or p_base_fee < 0
     or p_included_km is null or p_included_km < 0 or p_included_km >= 100000
     or p_per_km_fee is null or p_per_km_fee < 0
     or p_included_kg is null or p_included_kg < 0 or p_included_kg >= 100000
     or p_per_kg_fee is null or p_per_kg_fee < 0
     or p_rider_share_bps is null
     or p_rider_share_bps < 0
     or p_rider_share_bps > 10000 then
    raise exception 'fee_configuration_values_invalid' using errcode = '22023';
  end if;

  -- Serialise NGN window appends so the overlap trigger evaluates against all
  -- committed configuration rows under concurrent operator writes.
  perform pg_advisory_xact_lock(
    hashtextextended('market.delivery_fee_configuration:NGN', 0)
  );

  insert into market.delivery_fee_configurations
    (currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
     rider_share_bps, effective_from, effective_to, created_by, reason)
  values
    ('NGN', p_base_fee, p_included_km, p_per_km_fee, p_included_kg, p_per_kg_fee,
     p_rider_share_bps, p_effective_from, p_effective_to, p_actor_user_id, v_reason)
  returning * into v_row;

  return v_row;
end;
$$;

comment on function market.create_delivery_fee_configuration(
  uuid, numeric, numeric, numeric, numeric, numeric, integer, timestamptz,
  timestamptz, text
) is
  'Privileged, reason-bearing append of an effective-dated NGN delivery/errand fee configuration row; requires admin.configuration.write and rejects overlapping windows. Audit is appended by the service in the same transaction.';

create function market.create_seller_commission_configuration(
  p_actor_user_id uuid,
  p_seller_commission_bps integer,
  p_effective_from timestamptz,
  p_effective_to timestamptz,
  p_reason text
)
returns market.seller_commission_configurations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row market.seller_commission_configurations%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if p_actor_user_id is null
     or not admin.actor_holds_platform_permission(
       p_actor_user_id,
       'admin.configuration.write'
     ) then
    raise exception 'fee_configuration_write_forbidden' using errcode = '42501';
  end if;

  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'fee_configuration_reason_invalid' using errcode = '22023';
  end if;

  if p_effective_from is null then
    raise exception 'fee_configuration_effective_from_required' using errcode = '22023';
  end if;

  if p_effective_to is not null and p_effective_to <= p_effective_from then
    raise exception 'fee_configuration_effective_window_invalid' using errcode = '22023';
  end if;

  if p_seller_commission_bps is null
     or p_seller_commission_bps < 0
     or p_seller_commission_bps > 10000 then
    raise exception 'fee_configuration_values_invalid' using errcode = '22023';
  end if;

  -- Serialise NGN window appends so the overlap trigger evaluates against all
  -- committed configuration rows under concurrent operator writes.
  perform pg_advisory_xact_lock(
    hashtextextended('market.seller_commission_configuration:NGN', 0)
  );

  insert into market.seller_commission_configurations
    (seller_commission_bps, currency, effective_from, effective_to, created_by, reason)
  values
    (p_seller_commission_bps, 'NGN', p_effective_from, p_effective_to,
     p_actor_user_id, v_reason)
  returning * into v_row;

  return v_row;
end;
$$;

comment on function market.create_seller_commission_configuration(
  uuid, integer, timestamptz, timestamptz, text
) is
  'Privileged, reason-bearing append of an effective-dated NGN seller commission row; requires admin.configuration.write and rejects overlapping windows. Audit is appended by the service in the same transaction.';

revoke all on function market.create_delivery_fee_configuration(
  uuid, numeric, numeric, numeric, numeric, numeric, integer, timestamptz,
  timestamptz, text
) from public;
revoke all on function market.create_seller_commission_configuration(
  uuid, integer, timestamptz, timestamptz, text
) from public;

grant execute on function market.create_delivery_fee_configuration(
  uuid, numeric, numeric, numeric, numeric, numeric, integer, timestamptz,
  timestamptz, text
) to hivorr_api;
grant execute on function market.create_seller_commission_configuration(
  uuid, integer, timestamptz, timestamptz, text
) to hivorr_api;
