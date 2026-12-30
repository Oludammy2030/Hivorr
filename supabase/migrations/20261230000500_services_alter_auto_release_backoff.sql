-- G4-009 Wave C (EP-03 M-01): persistent auto-release backoff.
--
-- The due-milestone lookup used to return the oldest eligible rows with no
-- exclusion or backoff, so a batch of persistently failing milestones could
-- occupy every tick forever and starve later eligible milestones. Attempt
-- outcomes are now persisted on the milestone and the lookup filters pending
-- backoff before applying the batch limit.
--
-- Forward-only; no existing column, grant or signature changes.

set local lock_timeout = '5s';

alter table services.milestones
  add column auto_release_attempts integer not null default 0,
  add column auto_release_next_attempt_at timestamptz,
  add column auto_release_last_attempt_at timestamptz,
  add column auto_release_last_reason text;

alter table services.milestones
  add constraint milestones_auto_release_attempts_non_negative
    check (auto_release_attempts >= 0),
  add constraint milestones_auto_release_reason_shape
    check (
      auto_release_last_reason is null
      or (
        length(btrim(auto_release_last_reason)) between 1 and 64
        and auto_release_last_reason ~ '^[A-Z][A-Z0-9_]*$'
      )
    );

comment on column services.milestones.auto_release_attempts is
  'Consecutive failed scheduled auto-release attempts; reset on a recorded success.';
comment on column services.milestones.auto_release_next_attempt_at is
  'Earliest time the scheduled auto-release worker may retry this milestone; null means immediately eligible.';
comment on column services.milestones.auto_release_last_attempt_at is
  'When the scheduled auto-release worker last recorded an attempt outcome.';
comment on column services.milestones.auto_release_last_reason is
  'Normalised reason code for the last scheduled auto-release attempt.';

-- FORCE RLS owner policy for the worker definer below. Without it the
-- migration owner (hivorr_migrator, which has no BYPASSRLS) would see the
-- UPDATE match zero rows and return false, silently losing backoff state.
create policy milestones_definer_update on services.milestones
  for update to hivorr_migrator, postgres using (true) with check (true);

create or replace function services.due_milestone_releases(p_limit integer)
returns table (
  milestone_id uuid,
  engagement_id uuid,
  client_account_id uuid,
  professional_account_id uuid,
  amount numeric(20, 4),
  currency text,
  milestone_status text,
  submitted_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id as milestone_id,
         m.engagement_id,
         e.client_account_id,
         e.professional_account_id,
         m.amount::numeric(20, 4) as amount,
         m.currency,
         m.status as milestone_status,
         m.submitted_at
    from services.milestones m
    join services.engagements e on e.id = m.engagement_id
    join identity.accounts a
      on a.id = e.client_account_id
     and a.financial_hold_reason is null
    join finance.escrow_accounts ea
      on ea.activity_id = 'services.hire'
     and ea.activity_ref = m.id
     and ea.currency = m.currency
     and ea.state = 'held'
   where e.status = 'ACTIVE'
     and (m.auto_release_next_attempt_at is null or m.auto_release_next_attempt_at <= now())
     and (
       m.status = 'APPROVED'
       or (
         m.status = 'SUBMITTED'
         and m.submitted_at is not null
         and m.submitted_at + interval '7 days' <= now()
       )
     )
   order by coalesce(m.submitted_at, m.updated_at), m.id
   limit greatest(1, least(coalesce(p_limit, 20), 100))
$$;

comment on function services.due_milestone_releases(integer) is
  'Worker-only lookup of milestones eligible for BD-D03 release: client-accepted APPROVED milestones or SUBMITTED milestones whose 7-day inspection window has elapsed, with a held escrow reservation, an ACTIVE engagement and no pending auto-release backoff; backoff is filtered before the batch limit so failing rows cannot starve eligible ones.';

revoke all on function services.due_milestone_releases(integer) from public;
grant execute on function services.due_milestone_releases(integer) to hivorr_worker;

create function services.record_milestone_auto_release_attempt(
  p_milestone_id uuid,
  p_succeeded boolean,
  p_reason text,
  p_retry_base_ms integer
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_retry integer := coalesce(p_retry_base_ms, 30000);
  v_updated uuid;
begin
  if p_milestone_id is null then
    raise exception 'auto_release_milestone_required' using errcode = '22023';
  end if;
  if p_succeeded is null then
    raise exception 'auto_release_outcome_required' using errcode = '22023';
  end if;
  if length(v_reason) < 1 or length(v_reason) > 64
     or v_reason !~ '^[A-Z][A-Z0-9_]*$' then
    raise exception 'auto_release_reason_invalid' using errcode = '22023';
  end if;
  if p_retry_base_ms is not null and (p_retry_base_ms < 0 or p_retry_base_ms > 3600000) then
    raise exception 'auto_release_retry_invalid' using errcode = '22023';
  end if;

  update services.milestones m
     set auto_release_attempts = case
           when p_succeeded then 0
           else m.auto_release_attempts + 1
         end,
         auto_release_last_attempt_at = now(),
         auto_release_last_reason = v_reason,
         auto_release_next_attempt_at = case
           when p_succeeded then null
           else now() + make_interval(
             secs => least(
               3600.0,
               greatest(0.1, v_retry::double precision / 1000.0)
                 * power(2.0, least(greatest(m.auto_release_attempts, 0), 20)::double precision)
             )
           )
         end
   where m.id = p_milestone_id
   returning m.id into v_updated;

  return v_updated is not null;
end;
$$;

comment on function services.record_milestone_auto_release_attempt(uuid, boolean, text, integer) is
  'Worker-only record of a scheduled milestone release attempt: success clears the backoff and counters, failure persists exponential backoff capped at one hour with a safe reason code.';

revoke all on function services.record_milestone_auto_release_attempt(uuid, boolean, text, integer) from public;
grant execute on function services.record_milestone_auto_release_attempt(uuid, boolean, text, integer)
  to hivorr_worker;
