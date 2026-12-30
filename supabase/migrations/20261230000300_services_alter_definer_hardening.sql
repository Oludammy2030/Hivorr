-- G4-009 Wave B (EP-03 L-06): harden EP-03 security-definer helpers.
--
-- * admin.actor_holds_platform_permission binds a non-null session actor
--   (platform.current_user_id()) to the supplied p_actor_user_id, so
--   actor-parameter admin/dispute/verification helpers cannot be driven with a
--   different actor while a caller identity is established.
-- * services.record_earnings_entry verifies the milestone/engagement/professional
--   allocation and the matching escrow_release ledger entry/payee wallet debit,
--   and re-checks conflicts after an insertion race.
-- * finance.apply_dispute_escrow_transition restricts party callers to the
--   dispute transition; terminal release/refund/cancellation remains admin-only.
-- * services.appointment_overlap_exists verifies the supplied account pair is an
--   engagement between the parties before exposing overlap information.

set local lock_timeout = '5s';

create or replace function admin.actor_holds_platform_permission(
  p_actor_user_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      exists (
        select 1
          from admin.role_assignments ra
          join admin.role_permissions rp on rp.role_id = ra.role_id
         where ra.user_id = p_actor_user_id
           and ra.scope_type = 'platform'
           and ra.revoked_at is null
           and (ra.expires_at is null or ra.expires_at > now())
           and rp.permission_key = p_permission
      )
      or exists (
        select 1
          from admin.permission_grants pg
         where pg.user_id = p_actor_user_id
           and pg.scope_type = 'platform'
           and pg.revoked_at is null
           and (pg.expires_at is null or pg.expires_at > now())
           and pg.permission_key = p_permission
      )
    )
    and not exists (
      select 1
        from admin.access_denials ad
       where ad.user_id = p_actor_user_id
         and ad.permission_key = p_permission
         and (ad.scope_type is null or ad.scope_type = 'platform')
         and ad.revoked_at is null
         and (ad.expires_at is null or ad.expires_at > now())
    )
    and (
      platform.current_user_id() is null
      or platform.current_user_id() = p_actor_user_id
    )
$$;

comment on function admin.actor_holds_platform_permission(uuid, text) is
  'True when the actor holds a permission at platform scope, no platform denial removes it, and an established session user matches the supplied actor id.';

revoke all on function admin.actor_holds_platform_permission(uuid, text) from public;
grant execute on function admin.actor_holds_platform_permission(uuid, text) to hivorr_api, hivorr_readonly, hivorr_worker;

create or replace function services.record_earnings_entry(
  p_ledger_entry_id uuid,
  p_engagement_id uuid,
  p_milestone_id uuid,
  p_professional_account_id uuid,
  p_currency text,
  p_gross numeric,
  p_fee numeric,
  p_net numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing services.earnings_entries%rowtype;
  v_id uuid;
begin
  if platform.current_account_id() is null then
    raise exception 'earnings_context_missing' using errcode = '42501';
  end if;
  if p_ledger_entry_id is null
     or p_engagement_id is null
     or p_milestone_id is null
     or p_professional_account_id is null then
    raise exception 'earnings_reference_required' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'earnings_currency_invalid' using errcode = '22023';
  end if;
  if p_gross is null or p_gross <= 0
     or p_fee is null or p_fee < 0
     or p_net is null or p_net < 0
     or p_gross <> p_fee + p_net then
    raise exception 'earnings_amount_invalid' using errcode = '22023';
  end if;

  if not exists (
    select 1
      from services.milestones m
      join services.engagements e on e.id = m.engagement_id
     where m.id = p_milestone_id
       and m.engagement_id = p_engagement_id
       and e.professional_account_id = p_professional_account_id
  ) then
    raise exception 'earnings_allocation_mismatch' using errcode = '22023';
  end if;

  if not exists (
    select 1
      from finance.journal_entries je
     where je.id = p_ledger_entry_id
       and je.kind = 'escrow_release'
       and je.currency = p_currency
       and je.activity_id = 'services.hire'
  ) then
    raise exception 'earnings_ledger_mismatch' using errcode = '22023';
  end if;

  if coalesce((
    select sum(p.amount)
      from finance.postings p
      join finance.ledger_accounts la on la.id = p.ledger_account_id
     where p.entry_id = p_ledger_entry_id
       and p.direction = 'debit'
       and p.currency = p_currency
       and la.kind = 'user_wallet'
       and la.owner_type = 'account'
       and la.owner_id = p_professional_account_id
  ), 0) <> p_net then
    raise exception 'earnings_ledger_mismatch' using errcode = '22023';
  end if;

  select * into v_existing
    from services.earnings_entries e
   where e.ledger_entry_id = p_ledger_entry_id;
  if found then
    if v_existing.engagement_id <> p_engagement_id
       or v_existing.milestone_id <> p_milestone_id
       or v_existing.professional_account_id <> p_professional_account_id
       or v_existing.currency <> p_currency
       or v_existing.gross_amount <> p_gross
       or v_existing.fee_amount <> p_fee
       or v_existing.net_amount <> p_net then
      raise exception 'earnings_entry_conflict' using errcode = '23514';
    end if;
    return v_existing.id;
  end if;

  insert into services.earnings_entries
    (engagement_id, milestone_id, professional_account_id, ledger_entry_id,
     currency, gross_amount, fee_amount, net_amount)
  values
    (p_engagement_id, p_milestone_id, p_professional_account_id, p_ledger_entry_id,
     p_currency, p_gross, p_fee, p_net)
  on conflict (ledger_entry_id) do nothing
  returning id into v_id;

  if v_id is null then
    select * into v_existing
      from services.earnings_entries e
     where e.ledger_entry_id = p_ledger_entry_id;
    if not found then
      raise exception 'earnings_entry_not_recorded' using errcode = 'P0002';
    end if;
    if v_existing.engagement_id <> p_engagement_id
       or v_existing.milestone_id <> p_milestone_id
       or v_existing.professional_account_id <> p_professional_account_id
       or v_existing.currency <> p_currency
       or v_existing.gross_amount <> p_gross
       or v_existing.fee_amount <> p_fee
       or v_existing.net_amount <> p_net then
      raise exception 'earnings_entry_conflict' using errcode = '23514';
    end if;
    v_id := v_existing.id;
  end if;

  if v_id is null then
    raise exception 'earnings_entry_not_recorded' using errcode = 'P0002';
  end if;

  return v_id;
end;
$$;

comment on function services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric) is
  'Records the append-only earnings projection once per release ledger entry after verifying the milestone/engagement/professional allocation and matching escrow_release payee wallet debit; identical replays return the existing row and conflicting payloads are refused even after an insertion race.';

revoke all on function services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric) from public;
grant execute on function services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric)
  to hivorr_api, hivorr_worker;

create or replace function finance.apply_dispute_escrow_transition(
  p_escrow_id uuid,
  p_activity_id text,
  p_activity_ref uuid,
  p_to_state text,
  p_reason text
)
returns table (
  id uuid,
  ledger_account_id uuid,
  payer_account_id uuid,
  activity_id text,
  activity_ref uuid,
  currency text,
  state text,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_escrow finance.escrow_accounts%rowtype;
  v_party boolean;
  v_admin boolean;
begin
  if platform.current_account_id() is null then
    raise exception 'escrow_context_missing' using errcode = '42501';
  end if;
  if p_activity_id is distinct from 'services.hire' then
    raise exception 'escrow_dispute_activity_invalid' using errcode = '22023';
  end if;
  if p_to_state is null or p_to_state not in ('disputed', 'released', 'refunded', 'cancelled') then
    raise exception 'escrow_transition_invalid' using errcode = '22023';
  end if;

  select * into v_escrow
    from finance.escrow_accounts ea
   where ea.id = p_escrow_id
     and ea.activity_id = p_activity_id
     and ea.activity_ref = p_activity_ref
   for update;
  if not found then
    raise exception 'escrow_not_found' using errcode = 'P0002';
  end if;

  select exists (
    select 1
      from services.milestones m
      join services.engagements e on e.id = m.engagement_id
     where m.id = p_activity_ref
       and (
         e.client_account_id = platform.current_account_id()
         or e.professional_account_id = platform.current_account_id()
       )
  ) into v_party;
  select (
    admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.dispute.resolve')
    or admin.actor_holds_platform_permission(platform.current_user_id(), 'admin.case.approve')
  ) into v_admin;
  if not (v_party or v_admin) then
    raise exception 'escrow_dispute_forbidden' using errcode = '42501';
  end if;
  if not v_admin and p_to_state <> 'disputed' then
    raise exception 'escrow_dispute_terminal_forbidden' using errcode = '42501';
  end if;

  update finance.escrow_accounts ea
     set state = p_to_state,
         updated_at = now(),
         resolved_at = case
           when p_to_state in ('released', 'refunded', 'cancelled')
             then coalesce(ea.resolved_at, now())
           else ea.resolved_at
         end
   where ea.id = p_escrow_id;

  return query
    select ea.id, ea.ledger_account_id, ea.payer_account_id, ea.activity_id,
           ea.activity_ref, ea.currency, ea.state, ea.created_at,
           ea.updated_at, ea.resolved_at
      from finance.escrow_accounts ea
     where ea.id = p_escrow_id;
end;
$$;

comment on function finance.apply_dispute_escrow_transition(uuid, text, uuid, text, text) is
  'Applies one BD-D03 dispute transition to a services escrow reservation: parties may open disputed only; terminal release/refund/cancellation requires an authorised control operator.';

revoke all on function finance.apply_dispute_escrow_transition(uuid, text, uuid, text, text) from public;
grant execute on function finance.apply_dispute_escrow_transition(uuid, text, uuid, text, text)
  to hivorr_api;

create or replace function services.appointment_overlap_exists(
  p_client_account_id uuid,
  p_professional_account_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_exclude_appointment_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_overlap boolean;
begin
  if platform.current_account_id() is null then
    raise exception 'appointment_overlap_unauthenticated' using errcode = '42501';
  end if;
  if platform.current_account_id()
     not in (p_client_account_id, p_professional_account_id) then
    raise exception 'appointment_overlap_forbidden' using errcode = '42501';
  end if;
  if not exists (
    select 1
      from services.engagements e
     where e.client_account_id = p_client_account_id
       and e.professional_account_id = p_professional_account_id
       and (
         e.client_account_id = platform.current_account_id()
         or e.professional_account_id = platform.current_account_id()
       )
  ) then
    raise exception 'appointment_overlap_pair_invalid' using errcode = '42501';
  end if;

  select exists (
    select 1
      from services.appointments a
      join services.engagements e on e.id = a.engagement_id
     where (p_exclude_appointment_id is null or a.id <> p_exclude_appointment_id)
       and a.status in ('SCHEDULED', 'RESCHEDULED')
       and (
         e.client_account_id in (p_client_account_id, p_professional_account_id)
         or e.professional_account_id in (p_client_account_id, p_professional_account_id)
       )
       and tstzrange(a.starts_at, a.ends_at, '[)')
           && tstzrange(p_starts_at, p_ends_at, '[)')
  ) into v_overlap;

  return v_overlap;
end;
$$;

comment on function services.appointment_overlap_exists(uuid, uuid, timestamptz, timestamptz, uuid) is
  'Returns whether an active appointment for either participant of a verified engagement pair overlaps [p_starts_at, p_ends_at); caller must be one of the pair.';

revoke all on function services.appointment_overlap_exists(uuid, uuid, timestamptz, timestamptz, uuid) from public;
grant execute on function services.appointment_overlap_exists(uuid, uuid, timestamptz, timestamptz, uuid)
  to hivorr_api;
