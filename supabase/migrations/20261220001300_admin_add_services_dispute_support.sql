-- Services dispute support on the existing admin case/dispute/approval spine
-- (EP-03-032, BD-D03 decided 2026-12-20).
--
-- The admin schema remains the owner of cases, disputes, evidence metadata and
-- approval requests. This migration extends `admin.disputes` with the services
-- linkage (engagement/milestone) and the recorded BD-D03 outcome fields, and
-- adds narrow security-definer functions:
--
--   * party-facing open/read/list functions authorize the current account as
--     the engagement client or professional and create/read the typed admin
--     case and dispute rows;
--   * party evidence linkage records metadata in `admin.case_evidence` and a
--     case event while the binary stays in private storage;
--   * outcome requests and decisions use the existing approval spine with a
--     second-operator rule (requester can never decide) and the same
--     `admin.case.approve` gate as case decisions.
--
-- Money movement is deliberately absent here: the services module executes the
-- approved ledger/escrow outcome in the same transaction after the approval
-- function returns. No resolved/closed procedural dispute status is added; the
-- outcome is stored separately from the procedural status.

set local lock_timeout = '5s';

alter table admin.disputes
  add column engagement_id uuid,
  add column milestone_id uuid,
  add column outcome text,
  add column release_amount numeric(20, 4),
  add column refund_amount numeric(20, 4),
  add column resolved_at timestamptz;

alter table admin.disputes
  add constraint disputes_outcome_check check (
    outcome is null or outcome in (
      'RELEASE_TO_PROVIDER',
      'REFUND_TO_CLIENT',
      'PARTIAL_RELEASE_REFUND'
    )
  ),
  add constraint disputes_resolution_check check (
    (outcome is null and release_amount is null and refund_amount is null and resolved_at is null)
    or (
      outcome is not null
      and resolved_at is not null
      and release_amount is not null
      and refund_amount is not null
      and release_amount >= 0
      and refund_amount >= 0
      and release_amount + refund_amount = claimed_amount
    )
  ),
  add constraint disputes_services_link_check check (
    activity_id <> 'services.hire'
    or (
      engagement_id is not null
      and milestone_id is not null
      and respondent_account_id is not null
    )
  );

comment on column admin.disputes.engagement_id is
  'Services engagement id for activity_id = services.hire; null for other activities.';
comment on column admin.disputes.milestone_id is
  'Services milestone id for activity_id = services.hire; null for other activities.';
comment on column admin.disputes.outcome is
  'BD-D03 outcome once a dual-control decision is approved: RELEASE_TO_PROVIDER, REFUND_TO_CLIENT or PARTIAL_RELEASE_REFUND.';
comment on column admin.disputes.release_amount is
  'Approved amount released to the professional on resolution; zero for a full refund.';
comment on column admin.disputes.refund_amount is
  'Approved amount refunded to the client wallet on resolution; zero for a full release.';
comment on column admin.disputes.resolved_at is
  'When the dual-control outcome was approved; null while the dispute is procedural.';

create index disputes_engagement_idx
  on admin.disputes (engagement_id)
  where engagement_id is not null;
create unique index disputes_services_active_milestone_idx
  on admin.disputes (milestone_id)
  where activity_id = 'services.hire' and outcome is null;

-- --- Party-facing and staff reads ------------------------------------------

create function admin.party_services_dispute_view(
  p_actor_user_id uuid,
  p_dispute_id uuid
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  engagement_id uuid,
  milestone_id uuid,
  escrow_id uuid,
  opened_by_account_id uuid,
  respondent_account_id uuid,
  currency text,
  claimed_amount numeric,
  status text,
  outcome text,
  release_amount numeric,
  refund_amount numeric,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if platform.current_user_id() is distinct from p_actor_user_id
     or platform.current_account_id() is null then
    raise exception 'dispute_read_forbidden' using errcode = '42501';
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.engagement_id, d.milestone_id, d.escrow_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.id = p_dispute_id
       and d.activity_id = 'services.hire'
       and (
         d.opened_by_account_id = platform.current_account_id()
         or d.respondent_account_id = platform.current_account_id()
       );
end;
$$;

comment on function admin.party_services_dispute_view(uuid, uuid) is
  'Party-only read of a services dispute linked to the admin case spine; non-parties receive no rows.';

revoke all on function admin.party_services_dispute_view(uuid, uuid) from public;
grant execute on function admin.party_services_dispute_view(uuid, uuid) to hivorr_api;

create function admin.list_party_services_disputes(
  p_actor_user_id uuid,
  p_engagement_id uuid
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  engagement_id uuid,
  milestone_id uuid,
  escrow_id uuid,
  opened_by_account_id uuid,
  respondent_account_id uuid,
  currency text,
  claimed_amount numeric,
  status text,
  outcome text,
  release_amount numeric,
  refund_amount numeric,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if platform.current_user_id() is distinct from p_actor_user_id
     or platform.current_account_id() is null then
    raise exception 'dispute_read_forbidden' using errcode = '42501';
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.engagement_id, d.milestone_id, d.escrow_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.activity_id = 'services.hire'
       and d.engagement_id = p_engagement_id
       and (
         d.opened_by_account_id = platform.current_account_id()
         or d.respondent_account_id = platform.current_account_id()
       )
     order by d.created_at desc, d.id desc;
end;
$$;

comment on function admin.list_party_services_disputes(uuid, uuid) is
  'Party-only list of services disputes for one engagement; non-parties receive no rows.';

revoke all on function admin.list_party_services_disputes(uuid, uuid) from public;
grant execute on function admin.list_party_services_disputes(uuid, uuid) to hivorr_api;

create function admin.services_dispute_view(
  p_actor_user_id uuid,
  p_dispute_id uuid
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  engagement_id uuid,
  milestone_id uuid,
  escrow_id uuid,
  opened_by_account_id uuid,
  respondent_account_id uuid,
  currency text,
  claimed_amount numeric,
  status text,
  outcome text,
  release_amount numeric,
  refund_amount numeric,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not (
    admin.actor_holds_platform_permission(p_actor_user_id, 'admin.case.read')
    or admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve')
  ) then
    raise exception 'dispute_read_forbidden' using errcode = '42501';
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.engagement_id, d.milestone_id, d.escrow_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.id = p_dispute_id
       and d.activity_id = 'services.hire';
end;
$$;

comment on function admin.services_dispute_view(uuid, uuid) is
  'Control-portal read of one services dispute with its procedural status, outcome and case state.';

revoke all on function admin.services_dispute_view(uuid, uuid) from public;
grant execute on function admin.services_dispute_view(uuid, uuid) to hivorr_api;

-- --- Party open -------------------------------------------------------------

create function admin.open_party_services_dispute(
  p_actor_user_id uuid,
  p_engagement_id uuid,
  p_milestone_id uuid,
  p_reason text
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  engagement_id uuid,
  milestone_id uuid,
  escrow_id uuid,
  opened_by_account_id uuid,
  respondent_account_id uuid,
  currency text,
  claimed_amount numeric,
  status text,
  outcome text,
  release_amount numeric,
  refund_amount numeric,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case_id uuid := platform.uuidv7();
  v_case_reference text :=
    'CASE-' || upper(substr(replace(platform.uuidv7()::text, '-', ''), 24, 9));
  v_dispute_id uuid := platform.uuidv7();
  v_dispute_reference text :=
    'DSP-' || upper(substr(replace(platform.uuidv7()::text, '-', ''), 24, 9));
  v_account_id uuid := platform.current_account_id();
  v_engagement services.engagements%rowtype;
  v_milestone services.milestones%rowtype;
  v_escrow_id uuid;
  v_escrow_state text;
  v_escrow_payer uuid;
  v_escrow_currency text;
  v_respondent uuid;
  v_held numeric(20, 4);
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if platform.current_user_id() is distinct from p_actor_user_id
     or v_account_id is null then
    raise exception 'dispute_open_forbidden' using errcode = '42501';
  end if;

  if length(v_reason) < 5 or length(v_reason) > 2000 then
    raise exception 'dispute_reason_invalid' using errcode = '22023';
  end if;

  select * into v_engagement
    from services.engagements e
   where e.id = p_engagement_id;
  if not found then
    raise exception 'engagement_not_found' using errcode = 'P0002';
  end if;
  if v_account_id not in (v_engagement.client_account_id, v_engagement.professional_account_id) then
    raise exception 'dispute_open_forbidden' using errcode = '42501';
  end if;
  if v_engagement.status <> 'ACTIVE' then
    raise exception 'dispute_engagement_not_active' using errcode = '23514';
  end if;
  if v_engagement.currency <> 'NGN' then
    raise exception 'dispute_currency_invalid' using errcode = '22023';
  end if;

  select * into v_milestone
    from services.milestones m
   where m.id = p_milestone_id
     and m.engagement_id = p_engagement_id
   for update;
  if not found then
    raise exception 'milestone_not_found' using errcode = 'P0002';
  end if;
  if v_milestone.status not in (
    'FUNDED', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'REJECTED'
  ) then
    raise exception 'dispute_milestone_not_disputable' using errcode = '23514';
  end if;
  if v_milestone.currency <> v_engagement.currency then
    raise exception 'dispute_currency_invalid' using errcode = '22023';
  end if;

  select ea.id, ea.state, ea.payer_account_id, ea.currency
    into v_escrow_id, v_escrow_state, v_escrow_payer, v_escrow_currency
    from finance.escrow_accounts ea
   where ea.activity_id = 'services.hire'
     and ea.activity_ref = p_milestone_id
     and ea.currency = v_milestone.currency
   for update;
  if v_escrow_id is null
     or v_escrow_state <> 'held'
     or v_escrow_payer <> v_engagement.client_account_id
     or v_escrow_currency <> v_milestone.currency then
    raise exception 'dispute_escrow_not_held' using errcode = '23514';
  end if;

  v_held := finance.escrow_held_amount(v_escrow_id);
  if v_held < v_milestone.amount then
    raise exception 'dispute_escrow_insufficient' using errcode = '23514';
  end if;

  if exists (
    select 1
      from admin.disputes d
     where d.activity_id = 'services.hire'
       and d.milestone_id = p_milestone_id
       and d.outcome is null
  ) then
    raise exception 'dispute_already_open' using errcode = '23505';
  end if;

  v_respondent := case
    when v_account_id = v_engagement.client_account_id then v_engagement.professional_account_id
    else v_engagement.client_account_id
  end;

  insert into admin.cases
    (id, reference, case_type, title, description, priority, severity,
     sensitivity, queue_key, activity_id, subject_type, subject_id, created_by)
  values
    (v_case_id, v_case_reference, 'dispute',
     left('Services dispute: ' || v_milestone.title, 160),
     v_reason, 'high', 'medium', 'sensitive', 'disputes',
     'services.hire', 'service_milestone', p_milestone_id::text, p_actor_user_id);

  insert into admin.case_events (case_id, event_type, actor_user_id, summary)
  values
    (v_case_id, 'created', p_actor_user_id, 'Case created'),
    (v_case_id, 'dispute_opened', p_actor_user_id, 'Dispute opened: ' || v_dispute_reference);

  insert into admin.disputes
    (id, reference, case_id, escrow_id, activity_id, activity_ref,
     opened_by_account_id, respondent_account_id, currency, claimed_amount,
     opened_by_user_id, engagement_id, milestone_id)
  values
    (v_dispute_id, v_dispute_reference, v_case_id, v_escrow_id,
     'services.hire', p_milestone_id, v_account_id, v_respondent,
     v_milestone.currency, v_milestone.amount, p_actor_user_id,
     p_engagement_id, p_milestone_id);

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.engagement_id, d.milestone_id, d.escrow_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.id = v_dispute_id;
end;
$$;

comment on function admin.open_party_services_dispute(uuid, uuid, uuid, text) is
  'Party-only open of a services dispute while the milestone escrow is held; creates the typed admin case and dispute rows.';

revoke all on function admin.open_party_services_dispute(uuid, uuid, uuid, text) from public;
grant execute on function admin.open_party_services_dispute(uuid, uuid, uuid, text) to hivorr_api;

-- --- Party evidence linkage -------------------------------------------------

create function admin.add_party_dispute_evidence(
  p_actor_user_id uuid,
  p_dispute_id uuid,
  p_storage_key text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_sha256 text
)
returns table (
  id uuid,
  file_name text,
  mime_type text,
  size_bytes bigint,
  sha256 text,
  classification text,
  status text,
  uploaded_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case_id uuid;
  v_outcome text;
  v_evidence_id uuid;
begin
  if platform.current_user_id() is distinct from p_actor_user_id
     or platform.current_account_id() is null then
    raise exception 'dispute_evidence_forbidden' using errcode = '42501';
  end if;

  if p_storage_key is null or length(btrim(p_storage_key)) < 3 then
    raise exception 'evidence_storage_key_required' using errcode = '22023';
  end if;
  if p_file_name is null or length(btrim(p_file_name)) < 1 then
    raise exception 'evidence_file_name_required' using errcode = '22023';
  end if;
  if p_sha256 is not null and p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'evidence_hash_invalid' using errcode = '22023';
  end if;
  if p_size_bytes is not null and p_size_bytes < 0 then
    raise exception 'evidence_size_invalid' using errcode = '22023';
  end if;

  select d.case_id, d.outcome into v_case_id, v_outcome
    from admin.disputes d
   where d.id = p_dispute_id
     and d.activity_id = 'services.hire'
     and (
       d.opened_by_account_id = platform.current_account_id()
       or d.respondent_account_id = platform.current_account_id()
     )
   for update;
  if v_case_id is null then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;
  if v_outcome is not null then
    raise exception 'dispute_already_resolved' using errcode = '23514';
  end if;

  insert into admin.case_evidence as e
    (case_id, storage_key, file_name, mime_type, size_bytes, sha256,
     classification, uploaded_by)
  values
    (v_case_id, btrim(p_storage_key), btrim(p_file_name),
     nullif(btrim(coalesce(p_mime_type, '')), ''), p_size_bytes,
     nullif(lower(p_sha256), ''), 'sensitive', p_actor_user_id)
  returning e.id into v_evidence_id;

  insert into admin.case_events (case_id, event_type, actor_user_id, summary)
  values (v_case_id, 'evidence_added', p_actor_user_id,
          'Evidence added: ' || btrim(p_file_name));

  return query
    select e.id, e.file_name, e.mime_type, e.size_bytes, e.sha256,
           e.classification, e.status, e.uploaded_at
      from admin.case_evidence e
     where e.id = v_evidence_id;
end;
$$;

comment on function admin.add_party_dispute_evidence(uuid, uuid, text, text, text, bigint, text) is
  'Party-only evidence metadata linkage for an unresolved services dispute; the object stays in private storage.';

revoke all on function admin.add_party_dispute_evidence(uuid, uuid, text, text, text, bigint, text) from public;
grant execute on function admin.add_party_dispute_evidence(uuid, uuid, text, text, text, bigint, text)
  to hivorr_api;

-- --- Procedural status change (control) ------------------------------------

create function admin.set_services_dispute_status(
  p_actor_user_id uuid,
  p_dispute_id uuid,
  p_status text,
  p_reason text
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  engagement_id uuid,
  milestone_id uuid,
  escrow_id uuid,
  opened_by_account_id uuid,
  respondent_account_id uuid,
  currency text,
  claimed_amount numeric,
  status text,
  outcome text,
  release_amount numeric,
  refund_amount numeric,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz,
  previous_status text,
  changed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case_id uuid;
  v_current text;
  v_outcome text;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'dispute_write_forbidden' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('OPENED', 'UNDER_REVIEW', 'AWAITING_EVIDENCE') then
    raise exception 'dispute_status_invalid' using errcode = '22023';
  end if;
  if length(v_reason) < 5 then
    raise exception 'case_reason_required' using errcode = '22023';
  end if;

  select d.case_id, d.status, d.outcome
    into v_case_id, v_current, v_outcome
    from admin.disputes d
   where d.id = p_dispute_id
     and d.activity_id = 'services.hire'
   for update;
  if v_case_id is null then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;
  if v_outcome is not null then
    raise exception 'dispute_already_resolved' using errcode = '23514';
  end if;

  if v_current <> p_status and not (
    (v_current = 'OPENED' and p_status in ('UNDER_REVIEW', 'AWAITING_EVIDENCE'))
    or (v_current = 'UNDER_REVIEW' and p_status = 'AWAITING_EVIDENCE')
    or (v_current = 'AWAITING_EVIDENCE' and p_status = 'UNDER_REVIEW')
  ) then
    raise exception 'dispute_status_transition_invalid' using errcode = '22023';
  end if;

  if v_current <> p_status then
    update admin.disputes d
       set status = p_status,
           updated_at = now()
     where d.id = p_dispute_id;

    insert into admin.case_events (case_id, event_type, actor_user_id, summary)
    values (v_case_id, 'dispute_status_changed', p_actor_user_id,
            'Dispute ' || p_dispute_id || ': ' || v_current || ' -> ' || p_status);
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.engagement_id, d.milestone_id, d.escrow_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at,
           v_current, v_current <> p_status
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.id = p_dispute_id;
end;
$$;

comment on function admin.set_services_dispute_status(uuid, uuid, text, text) is
  'Procedural status change for a services dispute (OPENED/UNDER_REVIEW/AWAITING_EVIDENCE); no resolved status exists.';

revoke all on function admin.set_services_dispute_status(uuid, uuid, text, text) from public;
grant execute on function admin.set_services_dispute_status(uuid, uuid, text, text) to hivorr_api;

-- --- Outcome request and dual-control decision -----------------------------

create function admin.request_service_dispute_outcome(
  p_actor_user_id uuid,
  p_dispute_id uuid,
  p_outcome text,
  p_release_amount numeric,
  p_refund_amount numeric,
  p_reason text
)
returns table (
  id uuid,
  reference text,
  action_type text,
  target_type text,
  target_id text,
  status text,
  reason text,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  created_at timestamptz,
  decided_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id uuid := platform.uuidv7();
  v_reference text := 'APR-' || upper(substr(replace(platform.uuidv7()::text, '-', ''), 24, 9));
  v_dispute admin.disputes%rowtype;
  v_case_status text;
  v_release numeric(20, 4);
  v_refund numeric(20, 4);
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'dispute_outcome_forbidden' using errcode = '42501';
  end if;

  if length(v_reason) < 5 then
    raise exception 'case_reason_required' using errcode = '22023';
  end if;
  if p_outcome is null or p_outcome not in (
    'RELEASE_TO_PROVIDER', 'REFUND_TO_CLIENT', 'PARTIAL_RELEASE_REFUND'
  ) then
    raise exception 'dispute_outcome_invalid' using errcode = '22023';
  end if;

  select d.* into v_dispute
    from admin.disputes d
   where d.id = p_dispute_id
     and d.activity_id = 'services.hire'
   for update;
  if v_dispute.id is null then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;
  select c.status into v_case_status from admin.cases c where c.id = v_dispute.case_id;
  if v_dispute.outcome is not null or v_case_status in ('DECIDED', 'CLOSED') then
    raise exception 'dispute_already_resolved' using errcode = '23514';
  end if;

  if (p_release_amount is not null and p_release_amount <> round(p_release_amount, 4))
     or (p_refund_amount is not null and p_refund_amount <> round(p_refund_amount, 4)) then
    raise exception 'dispute_amount_invalid' using errcode = '22023';
  end if;

  if p_outcome = 'RELEASE_TO_PROVIDER' then
    v_release := v_dispute.claimed_amount;
    v_refund := 0;
    if (p_release_amount is not null and p_release_amount <> v_release)
       or (p_refund_amount is not null and p_refund_amount <> 0) then
      raise exception 'dispute_amount_mismatch' using errcode = '22023';
    end if;
  elsif p_outcome = 'REFUND_TO_CLIENT' then
    v_release := 0;
    v_refund := v_dispute.claimed_amount;
    if (p_release_amount is not null and p_release_amount <> 0)
       or (p_refund_amount is not null and p_refund_amount <> v_refund) then
      raise exception 'dispute_amount_mismatch' using errcode = '22023';
    end if;
  else
    if p_release_amount is null or p_refund_amount is null
       or p_release_amount <= 0 or p_refund_amount <= 0
       or p_release_amount + p_refund_amount <> v_dispute.claimed_amount then
      raise exception 'dispute_split_invalid' using errcode = '22023';
    end if;
    v_release := p_release_amount;
    v_refund := p_refund_amount;
  end if;

  if exists (
    select 1 from admin.approval_requests ar
     where ar.action_type = 'service.dispute_outcome'
       and ar.target_id = p_dispute_id::text
       and ar.status = 'pending'
  ) then
    raise exception 'approval_already_pending' using errcode = '23505';
  end if;

  insert into admin.approval_requests
    (id, reference, action_type, target_type, target_id, amount, currency,
     risk_level, requester_user_id, reason, payload)
  values
    (v_request_id, v_reference, 'service.dispute_outcome', 'service_dispute',
     p_dispute_id::text, v_dispute.claimed_amount, v_dispute.currency, 'high',
     p_actor_user_id, v_reason,
     jsonb_build_object(
       'outcome', p_outcome,
       'releaseAmount', v_release,
       'refundAmount', v_refund,
       'disputeId', p_dispute_id,
       'caseId', v_dispute.case_id,
       'engagementId', v_dispute.engagement_id,
       'milestoneId', v_dispute.milestone_id,
       'escrowId', v_dispute.escrow_id,
       'currency', v_dispute.currency
     ));

  insert into admin.approval_steps (request_id, stage, required_permission, status)
  values (v_request_id, 1, 'admin.approval.decide', 'pending');

  insert into admin.case_events (case_id, event_type, actor_user_id, summary)
  values (v_dispute.case_id, 'decision_requested', p_actor_user_id,
          'Outcome requested: ' || p_outcome);

  return query
    select ar.id, ar.reference, ar.action_type, ar.target_type, ar.target_id,
           ar.status, ar.reason, ar.requester_user_id, u.display_name, u.email,
           ar.created_at, ar.decided_at
      from admin.approval_requests ar
      join identity.users u on u.id = ar.requester_user_id
     where ar.id = v_request_id;
end;
$$;

comment on function admin.request_service_dispute_outcome(uuid, uuid, text, numeric, numeric, text) is
  'Requests a BD-D03 services dispute outcome on the approval spine; a second administrator must decide it.';

revoke all on function admin.request_service_dispute_outcome(uuid, uuid, text, numeric, numeric, text) from public;
grant execute on function admin.request_service_dispute_outcome(uuid, uuid, text, numeric, numeric, text)
  to hivorr_api;

create function admin.decide_service_dispute_outcome(
  p_actor_user_id uuid,
  p_request_id uuid,
  p_decision text,
  p_reason text
)
returns table (
  request_id uuid,
  request_reference text,
  request_status text,
  decision text,
  outcome text,
  release_amount numeric,
  refund_amount numeric,
  dispute_id uuid,
  dispute_reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  engagement_id uuid,
  milestone_id uuid,
  escrow_id uuid,
  opened_by_account_id uuid,
  respondent_account_id uuid,
  currency text,
  disputed_amount numeric,
  dispute_status text,
  resolved_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  client_account_id uuid,
  professional_account_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request admin.approval_requests%rowtype;
  v_step_id uuid;
  v_dispute admin.disputes%rowtype;
  v_case_status text;
  v_outcome text;
  v_release numeric(20, 4);
  v_refund numeric(20, 4);
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.approval.decide')
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.case.approve') then
    raise exception 'approval_decide_forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'approval_decision_invalid' using errcode = '22023';
  end if;
  if length(v_reason) < 5 then
    raise exception 'approval_reason_required' using errcode = '22023';
  end if;

  select * into v_request
    from admin.approval_requests ar
   where ar.id = p_request_id
     and ar.action_type = 'service.dispute_outcome'
   for update;
  if v_request.id is null then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'approval_already_decided' using errcode = '23514';
  end if;
  if v_request.requester_user_id = p_actor_user_id then
    raise exception 'approval_self_decision_forbidden' using errcode = '42501';
  end if;

  select s.id into v_step_id
    from admin.approval_steps s
   where s.request_id = p_request_id
     and s.status = 'pending'
   order by s.stage
   limit 1;
  if v_step_id is null then
    raise exception 'approval_step_missing' using errcode = 'P0002';
  end if;

  insert into admin.approval_decisions
    (request_id, step_id, decision, decided_by, reason)
  values
    (p_request_id, v_step_id, p_decision, p_actor_user_id, v_reason);

  select d.* into v_dispute
    from admin.disputes d
   where d.id = v_request.target_id::uuid
   for update;
  if v_dispute.id is null then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;
  select c.status into v_case_status from admin.cases c where c.id = v_dispute.case_id;

  if p_decision = 'reject' then
    update admin.approval_steps s
       set status = 'rejected', decided_by = p_actor_user_id,
           decided_at = now(), reason = v_reason
     where s.id = v_step_id;
    update admin.approval_requests ar
       set status = 'rejected', decided_at = now(), updated_at = now()
     where ar.id = p_request_id;
    insert into admin.case_events (case_id, event_type, actor_user_id, summary)
    values (v_dispute.case_id, 'decision_rejected', p_actor_user_id,
            'Decision rejected: ' || v_reason);
  else
    if v_dispute.outcome is not null or v_case_status in ('DECIDED', 'CLOSED') then
      raise exception 'dispute_already_resolved' using errcode = '23514';
    end if;

    v_outcome := v_request.payload->>'outcome';
    v_release := (v_request.payload->>'releaseAmount')::numeric;
    v_refund := (v_request.payload->>'refundAmount')::numeric;
    if v_outcome is null or v_outcome not in (
      'RELEASE_TO_PROVIDER', 'REFUND_TO_CLIENT', 'PARTIAL_RELEASE_REFUND'
    ) or v_release is null or v_refund is null
       or v_release < 0 or v_refund < 0
       or v_release + v_refund <> v_dispute.claimed_amount then
      raise exception 'dispute_outcome_invalid' using errcode = '22023';
    end if;

    update admin.disputes d
       set outcome = v_outcome,
           release_amount = v_release,
           refund_amount = v_refund,
           resolved_at = now(),
           updated_at = now()
     where d.id = v_dispute.id;

    update admin.cases c
       set status = 'DECIDED',
           outcome = v_outcome,
           closure_reason = v_reason,
           updated_at = now()
     where c.id = v_dispute.case_id;

    insert into admin.case_events (case_id, event_type, actor_user_id, summary)
    values (v_dispute.case_id, 'decision_recorded', p_actor_user_id,
            'Decision recorded: ' || v_outcome);

    update admin.approval_steps s
       set status = 'approved', decided_by = p_actor_user_id,
           decided_at = now(), reason = v_reason
     where s.id = v_step_id;
    update admin.approval_requests ar
       set status = 'approved', decided_at = now(), updated_at = now()
     where ar.id = p_request_id;
  end if;

  return query
    select ar.id, ar.reference, ar.status, p_decision,
           d.outcome, d.release_amount, d.refund_amount,
           d.id, d.reference, d.case_id, c.reference, c.status,
           d.engagement_id, d.milestone_id, d.escrow_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.resolved_at,
           d.created_at, d.updated_at,
           e.client_account_id, e.professional_account_id
      from admin.approval_requests ar
      join admin.disputes d on d.id = ar.target_id::uuid
      join admin.cases c on c.id = d.case_id
      join services.engagements e on e.id = d.engagement_id
     where ar.id = p_request_id;
end;
$$;

comment on function admin.decide_service_dispute_outcome(uuid, uuid, text, text) is
  'Second-operator decision on a services dispute outcome; approval requires admin.case.approve and records the BD-D03 outcome on the dispute and case.';

revoke all on function admin.decide_service_dispute_outcome(uuid, uuid, text, text) from public;
grant execute on function admin.decide_service_dispute_outcome(uuid, uuid, text, text)
  to hivorr_api;
