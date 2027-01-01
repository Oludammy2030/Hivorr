-- G4-009 M-10 (EP-03 M-10): best-effort legacy backfill for the fee snapshot.
--
-- Runs after the snapshot columns/policy (20261230000800) and before the
-- authoritative pin trigger is replaced (20261230001000): the pre-existing
-- milestone validator ignores the new columns, so this backfill is not rejected
-- as caller-supplied snapshot data. Keep this ordering if the files are ever
-- edited or replayed.
--
-- Active non-terminal milestones funded before the snapshot columns existed are
-- pinned to the single fee configuration effective at migration time. That is a
-- best-effort approximation: the original funding-time rate is not recoverable
-- from the milestone row. Rows whose currency has zero or more than one
-- currently effective configuration stay unpinned and fail closed at release
-- (`CONFIGURATION_MISSING`) until an operator remediates them. The backfill is
-- idempotent and resumable (`fee_configuration_id is null`) and batched.

set local lock_timeout = '5s';

do $$
declare
  v_batch_size constant integer := 500;
  v_updated integer;
  v_pinned integer;
  v_unpinned integer;
begin
  loop
    with candidates as (
      select m.id
        from services.milestones m
       where m.status in (
               'FUNDED', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'REJECTED', 'DISPUTED'
             )
         and m.fee_configuration_id is null
         and (
           select count(*)
             from services.fee_configurations c2
            where c2.currency = m.currency
              and c2.effective_from <= now()
              and (c2.effective_to is null or c2.effective_to > now())
         ) = 1
       order by m.id
       limit v_batch_size
    ),
    updated as (
      update services.milestones m
         set fee_configuration_id = c.id,
             fee_rate_bps = c.rate_bps,
             fee_pinned_at = now()
        from candidates b, services.fee_configurations c
       where m.id = b.id
         and c.currency = m.currency
         and c.effective_from <= now()
         and (c.effective_to is null or c.effective_to > now())
      returning m.id
    )
    select count(*) into v_updated from updated;
    exit when v_updated = 0;
  end loop;

  -- Verification query: prove every pinned legacy snapshot still points at a
  -- configuration of the same currency/rate and report the fail-closed tail.
  if exists (
    select 1
      from services.milestones m
      join services.fee_configurations c on c.id = m.fee_configuration_id
     where m.fee_rate_bps is distinct from c.rate_bps
        or m.currency <> c.currency
  ) then
    raise exception 'milestone_fee_backfill_verification_failed' using errcode = '23514';
  end if;

  select count(*) into v_pinned
    from services.milestones
   where status in (
           'FUNDED', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'REJECTED', 'DISPUTED'
         )
     and fee_configuration_id is not null;
  select count(*) into v_unpinned
    from services.milestones
   where status in (
           'FUNDED', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'REJECTED', 'DISPUTED'
         )
     and fee_configuration_id is null;
  raise notice 'milestone fee snapshot backfill: % pinned, % left unpinned (fail-closed at release)',
    v_pinned, v_unpinned;
end;
$$;
