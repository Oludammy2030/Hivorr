-- G4-009 M-10 (EP-03 M-10 / BD-D02): pin the professional services fee
-- configuration and rate at escrow funding.
--
-- Release-time selection could apply a rate change to work already funded and
-- committed, retroactively changing professional net earnings. Funding is the
-- binding commitment point: the milestone records the single effective
-- configuration (`fee_configuration_id`, `fee_rate_bps`, `fee_pinned_at`) when
-- it transitions PENDING_FUNDING -> FUNDED. The trigger is authoritative and
-- fails closed on missing/ambiguous configuration. Release paths validate and
-- compute from the pinned snapshot; they never select by effective window.
--
-- This schema migration only adds the guarded columns, constraints, comments
-- and the FORCE-RLS definer read policy. The legacy data backfill is a separate
-- migration (20261230000900), applied while the pre-existing milestone trigger
-- still ignores the snapshot columns, and the authoritative pin trigger is
-- installed afterwards (20261230001000).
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
  'Database time when the fee configuration and rate were pinned at funding. Legacy rows backfilled at migration time carry the backfill time, not the original funding instant.';

-- FORCE RLS requires an owner policy so the security-definer milestone trigger
-- and the migration backfill (owned by hivorr_migrator, no BYPASSRLS) can read
-- the selected fee configuration row.
create policy fee_configurations_definer_select on services.fee_configurations
  for select to hivorr_migrator, postgres using (true);
