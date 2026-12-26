-- destructive-approved: the truncate guards below only create triggers that
-- reject truncation of retained dispute evidence; no data is truncated.
-- Commerce and errand dispute support on the existing admin case, evidence
-- and approval spine (EP-04-034, D-04-06 / D-04-10).
--
-- Orders and errands reuse `admin.cases`, `admin.disputes`, `admin.case_evidence`
-- and `admin.approval_requests/steps/decisions`. This migration extends the
-- shared dispute record with a delivery link and the three commerce outcomes,
-- adds the private evidence reference table and scan queue, and provides the
-- narrow security-definer functions for party open/read/list, control reads,
-- procedural statuses, evidence upload/read, dual-control outcome request and
-- decision, and worker-only evidence scanning. Money movement and order/errand
-- status transitions stay in the owning module services inside the same
-- transaction; no ledger logic is duplicated here.

set local lock_timeout = '5s';

-- --- Dispute record extension ----------------------------------------------

alter table admin.disputes
  add column delivery_id uuid;

alter table admin.disputes
  drop constraint disputes_outcome_check;

alter table admin.disputes
  add constraint disputes_outcome_check check (
    outcome is null
    or (
      activity_id = 'services.hire'
      and outcome in ('RELEASE_TO_PROVIDER', 'REFUND_TO_CLIENT', 'PARTIAL_RELEASE_REFUND')
    )
    or (
      activity_id in ('market.buy', 'errands.request')
      and outcome in ('FULL_RELEASE', 'FULL_REFUND', 'PARTIAL_REFUND')
    )
  ),
  add constraint disputes_commerce_link_check check (
    activity_id not in ('market.buy', 'errands.request')
    or (engagement_id is null and milestone_id is null)
  ),
  add constraint disputes_delivery_activity_check check (
    delivery_id is null
    or activity_id in ('market.buy', 'errands.request')
  );

comment on column admin.disputes.delivery_id is
  'Linked delivery record id for commerce/errand disputes when a delivery exists; null otherwise.';
comment on column admin.disputes.outcome is
  'Approved outcome once dual control resolves the dispute: commerce uses FULL_RELEASE, FULL_REFUND or PARTIAL_REFUND; services keep BD-D03 outcomes.';

create index disputes_delivery_idx
  on admin.disputes (delivery_id)
  where delivery_id is not null;
create unique index disputes_commerce_active_activity_idx
  on admin.disputes (activity_id, activity_ref)
  where activity_id in ('market.buy', 'errands.request') and outcome is null;
create unique index approval_requests_pending_commerce_dispute_outcome_idx
  on admin.approval_requests (action_type, target_id)
  where action_type = 'commerce.dispute_outcome' and status = 'pending';

-- Definer owner policies for the narrow security-definer functions under
-- forced RLS. These are migration-owner roles only, never API/worker roles.
create policy disputes_definer_insert on admin.disputes
  for insert to hivorr_migrator, postgres with check (true);
create policy disputes_definer_update on admin.disputes
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy cases_definer_select on admin.cases
  for select to hivorr_migrator, postgres using (true);
create policy cases_definer_insert on admin.cases
  for insert to hivorr_migrator, postgres with check (true);
create policy cases_definer_update on admin.cases
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy case_events_definer_select on admin.case_events
  for select to hivorr_migrator, postgres using (true);
create policy case_events_definer_insert on admin.case_events
  for insert to hivorr_migrator, postgres with check (true);
create policy case_evidence_definer_select on admin.case_evidence
  for select to hivorr_migrator, postgres using (true);
create policy case_evidence_definer_insert on admin.case_evidence
  for insert to hivorr_migrator, postgres with check (true);
create policy case_evidence_definer_update on admin.case_evidence
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy approval_requests_definer_select on admin.approval_requests
  for select to hivorr_migrator, postgres using (true);
create policy approval_requests_definer_insert on admin.approval_requests
  for insert to hivorr_migrator, postgres with check (true);
create policy approval_requests_definer_update on admin.approval_requests
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy approval_steps_definer_select on admin.approval_steps
  for select to hivorr_migrator, postgres using (true);
create policy approval_steps_definer_insert on admin.approval_steps
  for insert to hivorr_migrator, postgres with check (true);
create policy approval_steps_definer_update on admin.approval_steps
  for update to hivorr_migrator, postgres using (true) with check (true);
create policy approval_decisions_definer_select on admin.approval_decisions
  for select to hivorr_migrator, postgres using (true);
create policy approval_decisions_definer_insert on admin.approval_decisions
  for insert to hivorr_migrator, postgres with check (true);
create policy escrow_accounts_definer_select on finance.escrow_accounts
  for select to hivorr_migrator, postgres using (true);

-- --- Private dispute evidence linkage and scan queue -----------------------

create table admin.dispute_evidence (
  id uuid primary key default platform.uuidv7(),
  dispute_id uuid not null references admin.disputes (id) on delete restrict,
  evidence_id uuid not null unique references admin.case_evidence (id) on delete restrict,
  uploaded_by_account_id uuid not null references identity.accounts (id) on delete restrict,
  retention_class text not null default 'retain_and_hold'
    check (retention_class = 'retain_and_hold'),
  scan_state text not null default 'PENDING'
    check (scan_state in ('PENDING', 'CLEAN', 'INFECTED', 'FAILED')),
  scan_claimed_at timestamptz,
  scan_claimed_by text check (
    scan_claimed_by is null or length(btrim(scan_claimed_by)) between 1 and 120
  ),
  scan_attempts integer not null default 0 check (scan_attempts >= 0),
  scan_next_attempt_at timestamptz,
  scanned_at timestamptz,
  scan_detail text check (scan_detail is null or length(scan_detail) <= 200),
  created_at timestamptz not null default now(),
  constraint dispute_evidence_scan_shape check (
    (scan_state = 'PENDING') = (scanned_at is null)
    and (scan_claimed_at is null) = (scan_claimed_by is null)
  )
);

comment on table admin.dispute_evidence is
  'Private evidence linkage for a commerce/errand dispute: references admin.case_evidence metadata and holds scan state; object bytes stay in private-documents storage. Retain-and-hold until counsel sets numeric retention.';
comment on column admin.dispute_evidence.retention_class is
  'Retain-and-hold interim retention class; no numeric retention period is invented.';
comment on column admin.dispute_evidence.scan_state is
  'PENDING -> CLEAN/INFECTED/FAILED. Only CLEAN evidence is readable or usable.';

create index dispute_evidence_dispute_idx
  on admin.dispute_evidence (dispute_id, created_at);
create index dispute_evidence_scan_queue_idx
  on admin.dispute_evidence (created_at)
  where scan_state = 'PENDING';

create function admin.reject_dispute_evidence_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'dispute_evidence_retained' using errcode = '42501';
end;
$$;

comment on function admin.reject_dispute_evidence_delete() is
  'Retain-and-hold guard: dispute evidence linkage rows cannot be deleted or truncated.';

revoke all on function admin.reject_dispute_evidence_delete() from public;

create trigger dispute_evidence_no_delete
before delete on admin.dispute_evidence
for each row execute function admin.reject_dispute_evidence_delete();
create trigger dispute_evidence_no_truncate
before truncate on admin.dispute_evidence
for each statement execute function admin.reject_dispute_evidence_delete();

alter table admin.dispute_evidence enable row level security;
alter table admin.dispute_evidence force row level security;
revoke all on admin.dispute_evidence from public;

create policy dispute_evidence_definer_select on admin.dispute_evidence
  for select to hivorr_migrator, postgres using (true);
create policy dispute_evidence_definer_insert on admin.dispute_evidence
  for insert to hivorr_migrator, postgres with check (true);
create policy dispute_evidence_definer_update on admin.dispute_evidence
  for update to hivorr_migrator, postgres using (true) with check (true);

-- --- Party derivation helpers (internal only) ------------------------------

create function admin.commerce_dispute_parties(
  p_activity_id text,
  p_activity_ref uuid
)
returns table (
  buyer_account_id uuid,
  seller_account_id uuid,
  rider_account_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.buyer_account_id, o.seller_account_id, o.rider_account_id
    from market.orders o
   where p_activity_id = 'market.buy' and o.id = p_activity_ref
  union all
  select e.requester_account_id, null::uuid, e.assigned_provider_account_id
    from errands.errand_requests e
   where p_activity_id = 'errands.request' and e.id = p_activity_ref
$$;

comment on function admin.commerce_dispute_parties(text, uuid) is
  'Internal party lookup for an order or errand dispute activity; never granted to application roles.';

revoke all on function admin.commerce_dispute_parties(text, uuid) from public;

create function admin.is_commerce_dispute_party(
  p_activity_id text,
  p_activity_ref uuid,
  p_account_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_account_id is not null and exists (
    select 1
      from admin.commerce_dispute_parties(p_activity_id, p_activity_ref) p
     where p.buyer_account_id = p_account_id
        or p.seller_account_id = p_account_id
        or p.rider_account_id = p_account_id
  )
$$;

comment on function admin.is_commerce_dispute_party(text, uuid, uuid) is
  'Boolean party check for an order/errand dispute activity (buyer/requester, seller or assigned rider); internal only.';

revoke all on function admin.is_commerce_dispute_party(text, uuid, uuid) from public;

-- --- Party and control dispute reads ---------------------------------------

create function admin.party_commerce_dispute_view(
  p_actor_user_id uuid,
  p_dispute_id uuid
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  activity_id text,
  activity_ref uuid,
  escrow_id uuid,
  delivery_id uuid,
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
    raise exception 'commerce_dispute_read_forbidden' using errcode = '42501';
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.activity_id, d.activity_ref, d.escrow_id, d.delivery_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.id = p_dispute_id
       and d.activity_id in ('market.buy', 'errands.request')
       and admin.is_commerce_dispute_party(
         d.activity_id, d.activity_ref, platform.current_account_id()
       );
end;
$$;

comment on function admin.party_commerce_dispute_view(uuid, uuid) is
  'Party-only read of a commerce/errand dispute; non-parties receive no rows.';

revoke all on function admin.party_commerce_dispute_view(uuid, uuid) from public;
grant execute on function admin.party_commerce_dispute_view(uuid, uuid) to hivorr_api;

create function admin.list_party_commerce_disputes(
  p_actor_user_id uuid,
  p_activity_id text,
  p_activity_ref uuid
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  activity_id text,
  activity_ref uuid,
  escrow_id uuid,
  delivery_id uuid,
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
    raise exception 'commerce_dispute_read_forbidden' using errcode = '42501';
  end if;
  if p_activity_id is null
     or p_activity_id not in ('market.buy', 'errands.request')
     or p_activity_ref is null then
    raise exception 'commerce_dispute_activity_not_found' using errcode = 'P0002';
  end if;
  if not admin.is_commerce_dispute_party(
    p_activity_id, p_activity_ref, platform.current_account_id()
  ) then
    raise exception 'commerce_dispute_activity_not_found' using errcode = 'P0002';
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.activity_id, d.activity_ref, d.escrow_id, d.delivery_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.activity_id = p_activity_id
       and d.activity_ref = p_activity_ref
     order by d.created_at desc, d.id desc;
end;
$$;

comment on function admin.list_party_commerce_disputes(uuid, text, uuid) is
  'Party-only list of commerce/errand disputes for one order or errand; non-parties receive not-found.';

revoke all on function admin.list_party_commerce_disputes(uuid, text, uuid) from public;
grant execute on function admin.list_party_commerce_disputes(uuid, text, uuid) to hivorr_api;

create function admin.commerce_dispute_view(
  p_actor_user_id uuid,
  p_dispute_id uuid
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  activity_id text,
  activity_ref uuid,
  escrow_id uuid,
  delivery_id uuid,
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
    raise exception 'commerce_dispute_read_forbidden' using errcode = '42501';
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.activity_id, d.activity_ref, d.escrow_id, d.delivery_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.id = p_dispute_id
       and d.activity_id in ('market.buy', 'errands.request');
end;
$$;

comment on function admin.commerce_dispute_view(uuid, uuid) is
  'Control-portal read of one commerce/errand dispute with its admin case state, procedural status and approved outcome.';

revoke all on function admin.commerce_dispute_view(uuid, uuid) from public;
grant execute on function admin.commerce_dispute_view(uuid, uuid) to hivorr_api;

create function admin.list_commerce_disputes(
  p_actor_user_id uuid,
  p_activity_id text,
  p_activity_ref uuid,
  p_status text,
  p_limit integer
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  activity_id text,
  activity_ref uuid,
  escrow_id uuid,
  delivery_id uuid,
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
declare
  v_limit integer := coalesce(p_limit, 100);
  v_activity_id text := nullif(btrim(coalesce(p_activity_id, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
begin
  if not (
    admin.actor_holds_platform_permission(p_actor_user_id, 'admin.case.read')
    or admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve')
  ) then
    raise exception 'commerce_dispute_read_forbidden' using errcode = '42501';
  end if;
  if v_limit < 1 or v_limit > 100 then
    raise exception 'commerce_dispute_limit_invalid' using errcode = '22023';
  end if;
  if v_activity_id is not null
     and v_activity_id not in ('market.buy', 'errands.request') then
    raise exception 'commerce_dispute_activity_invalid' using errcode = '22023';
  end if;
  if v_status is not null
     and v_status not in ('OPENED', 'UNDER_REVIEW', 'AWAITING_EVIDENCE') then
    raise exception 'commerce_dispute_status_invalid' using errcode = '22023';
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.activity_id, d.activity_ref, d.escrow_id, d.delivery_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.activity_id in ('market.buy', 'errands.request')
       and (v_activity_id is null or d.activity_id = v_activity_id)
       and (p_activity_ref is null or d.activity_ref = p_activity_ref)
       and (v_status is null or d.status = v_status)
     order by d.created_at desc, d.id desc
     limit v_limit;
end;
$$;

comment on function admin.list_commerce_disputes(uuid, text, uuid, text, integer) is
  'Scoped control-portal list of commerce/errand disputes with optional activity/ref/status filters and a bounded limit.';

revoke all on function admin.list_commerce_disputes(uuid, text, uuid, text, integer) from public;
grant execute on function admin.list_commerce_disputes(uuid, text, uuid, text, integer) to hivorr_api;

-- --- Party open ------------------------------------------------------------

create function admin.open_party_commerce_dispute(
  p_actor_user_id uuid,
  p_activity_id text,
  p_activity_ref uuid,
  p_reason text
)
returns table (
  id uuid,
  reference text,
  case_id uuid,
  case_reference text,
  case_status text,
  activity_id text,
  activity_ref uuid,
  escrow_id uuid,
  delivery_id uuid,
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
  buyer_account_id uuid,
  seller_account_id uuid,
  rider_account_id uuid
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
  v_actor_account uuid := platform.current_account_id();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_activity_status text;
  v_currency text;
  v_buyer uuid;
  v_seller uuid;
  v_rider uuid;
  v_respondent uuid;
  v_delivery_id uuid;
  v_settlement finance.split_settlements%rowtype;
  v_escrow_id uuid;
  v_escrow_state text;
  v_escrow_payer uuid;
  v_held numeric(20, 4);
begin
  if platform.current_user_id() is distinct from p_actor_user_id
     or v_actor_account is null then
    raise exception 'commerce_dispute_open_forbidden' using errcode = '42501';
  end if;
  if length(v_reason) < 5 or length(v_reason) > 2000 then
    raise exception 'dispute_reason_invalid' using errcode = '22023';
  end if;
  if v_reason ~* '(private-documents|X-Amz-(Signature|Credential|Security-Token|Algorithm))' then
    raise exception 'dispute_reason_private_reference' using errcode = '22023';
  end if;
  if p_activity_id is null
     or p_activity_id not in ('market.buy', 'errands.request')
     or p_activity_ref is null then
    raise exception 'commerce_dispute_activity_not_found' using errcode = 'P0002';
  end if;

  if p_activity_id = 'market.buy' then
    select o.status, o.currency, o.buyer_account_id, o.seller_account_id, o.rider_account_id
      into v_activity_status, v_currency, v_buyer, v_seller, v_rider
      from market.orders o
     where o.id = p_activity_ref
     for update;
  else
    select e.status, e.currency, e.requester_account_id, null::uuid, e.assigned_provider_account_id
      into v_activity_status, v_currency, v_buyer, v_seller, v_rider
      from errands.errand_requests e
     where e.id = p_activity_ref
     for update;
  end if;
  if v_activity_status is null or v_currency is null or v_buyer is null then
    raise exception 'commerce_dispute_activity_not_found' using errcode = 'P0002';
  end if;
  if v_actor_account is distinct from v_buyer
     and v_actor_account is distinct from v_seller
     and v_actor_account is distinct from v_rider then
    raise exception 'commerce_dispute_activity_not_found' using errcode = 'P0002';
  end if;
  if v_currency <> 'NGN' then
    raise exception 'dispute_currency_invalid' using errcode = '22023';
  end if;

  if exists (
    select 1 from admin.disputes d
     where d.activity_id = p_activity_id
       and d.activity_ref = p_activity_ref
       and d.outcome is null
  ) then
    raise exception 'dispute_already_open' using errcode = '23505';
  end if;

  if p_activity_id = 'market.buy' then
    if v_activity_status not in ('PAID', 'ACCEPTED', 'READY_FOR_DISPATCH', 'DISPATCHED', 'DELIVERED') then
      raise exception 'dispute_activity_state_invalid' using errcode = '23514';
    end if;
  else
    if v_activity_status not in ('ASSIGNED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED') then
      raise exception 'dispute_activity_state_invalid' using errcode = '23514';
    end if;
  end if;

  select ss.* into v_settlement
    from finance.split_settlements ss
   where ss.activity_id = p_activity_id
     and ss.activity_ref = p_activity_ref
   for update;
  if v_settlement.id is null
     or v_settlement.status <> 'funded'
     or v_settlement.currency <> v_currency
     or v_settlement.currency <> 'NGN'
     or v_settlement.buyer_account_id <> v_buyer
     or (p_activity_id = 'market.buy' and v_settlement.seller_account_id is distinct from v_seller)
     or (p_activity_id = 'errands.request' and v_settlement.seller_account_id is not null) then
    raise exception 'dispute_escrow_not_held' using errcode = '23514';
  end if;

  select ea.id, ea.state, ea.payer_account_id
    into v_escrow_id, v_escrow_state, v_escrow_payer
    from finance.escrow_accounts ea
   where ea.activity_id = p_activity_id
     and ea.activity_ref = p_activity_ref
     and ea.currency = v_settlement.currency
   for update;
  if v_escrow_id is null
     or v_escrow_state <> 'held'
     or v_escrow_payer <> v_buyer then
    raise exception 'dispute_escrow_not_held' using errcode = '23514';
  end if;
  v_held := finance.escrow_held_amount(v_escrow_id);
  if v_held <> v_settlement.buyer_payment then
    raise exception 'dispute_escrow_insufficient' using errcode = '23514';
  end if;

  if p_activity_id = 'market.buy' then
    select d.id into v_delivery_id
      from logistics.deliveries d
     where d.context_type = 'order'
       and d.context_id = p_activity_ref
     order by d.created_at desc, d.id desc
     limit 1;
  else
    select d.id into v_delivery_id
      from logistics.deliveries d
     where d.context_type = 'errand'
       and d.context_id = p_activity_ref
     order by d.created_at desc, d.id desc
     limit 1;
  end if;

  if v_actor_account = v_buyer then
    v_respondent := case
      when p_activity_id = 'market.buy' then v_seller
      else v_rider
    end;
  else
    v_respondent := v_buyer;
  end if;

  insert into admin.cases
    (id, reference, case_type, title, description, priority, severity,
     sensitivity, queue_key, activity_id, subject_type, subject_id, created_by)
  values
    (v_case_id, v_case_reference, 'dispute',
     left(case
       when p_activity_id = 'market.buy' then 'Order dispute: '
       else 'Errand dispute: '
     end || v_dispute_reference, 160),
     v_reason, 'high', 'medium', 'sensitive', 'disputes',
     p_activity_id,
     case when p_activity_id = 'market.buy' then 'market_order' else 'errand_request' end,
     p_activity_ref::text, p_actor_user_id);

  insert into admin.case_events (case_id, event_type, actor_user_id, summary)
  values
    (v_case_id, 'created', p_actor_user_id, 'Case created'),
    (v_case_id, 'dispute_opened', p_actor_user_id, 'Dispute opened: ' || v_dispute_reference);

  insert into admin.disputes
    (id, reference, case_id, escrow_id, delivery_id, activity_id, activity_ref,
     opened_by_account_id, respondent_account_id, currency, claimed_amount,
     opened_by_user_id)
  values
    (v_dispute_id, v_dispute_reference, v_case_id, v_escrow_id, v_delivery_id,
     p_activity_id, p_activity_ref, v_actor_account, v_respondent,
     v_settlement.currency, v_settlement.buyer_payment, p_actor_user_id);

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.activity_id, d.activity_ref, d.escrow_id, d.delivery_id,
           d.opened_by_account_id, d.respondent_account_id, d.currency,
           d.claimed_amount::numeric, d.status, d.outcome,
           d.release_amount, d.refund_amount,
           d.created_at, d.updated_at, d.resolved_at,
           v_buyer, v_seller, v_rider
      from admin.disputes d
      join admin.cases c on c.id = d.case_id
     where d.id = v_dispute_id;
end;
$$;

comment on function admin.open_party_commerce_dispute(uuid, text, uuid, text) is
  'Party-only open of an order/errand dispute while the funded escrow is held; creates the typed admin case/dispute rows and returns the party accounts for atomic activity/escrow updates by the owning modules.';

revoke all on function admin.open_party_commerce_dispute(uuid, text, uuid, text) from public;
grant execute on function admin.open_party_commerce_dispute(uuid, text, uuid, text) to hivorr_api;

-- --- Procedural status change (control) ------------------------------------

create function admin.set_commerce_dispute_status(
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
  activity_id text,
  activity_ref uuid,
  escrow_id uuid,
  delivery_id uuid,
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
  if platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'commerce_dispute_write_forbidden' using errcode = '42501';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'commerce_dispute_write_forbidden' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('OPENED', 'UNDER_REVIEW', 'AWAITING_EVIDENCE') then
    raise exception 'dispute_status_invalid' using errcode = '22023';
  end if;
  if length(v_reason) < 5 or length(v_reason) > 1000 then
    raise exception 'case_reason_required' using errcode = '22023';
  end if;

  select d.case_id, d.status, d.outcome
    into v_case_id, v_current, v_outcome
    from admin.disputes d
   where d.id = p_dispute_id
     and d.activity_id in ('market.buy', 'errands.request')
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
            'Dispute status: ' || v_current || ' -> ' || p_status);
  end if;

  return query
    select d.id, d.reference, d.case_id, c.reference, c.status,
           d.activity_id, d.activity_ref, d.escrow_id, d.delivery_id,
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

comment on function admin.set_commerce_dispute_status(uuid, uuid, text, text) is
  'Procedural status change for a commerce/errand dispute (OPENED/UNDER_REVIEW/AWAITING_EVIDENCE); no resolved status exists.';

revoke all on function admin.set_commerce_dispute_status(uuid, uuid, text, text) from public;
grant execute on function admin.set_commerce_dispute_status(uuid, uuid, text, text) to hivorr_api;

-- --- Evidence linkage, metadata list and signed read lookup ----------------

create function admin.add_party_commerce_dispute_evidence(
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
  v_activity_id text;
  v_activity_ref uuid;
  v_outcome text;
  v_key text := btrim(coalesce(p_storage_key, ''));
  v_file text := btrim(coalesce(p_file_name, ''));
  v_mime text := lower(btrim(coalesce(p_mime_type, '')));
  v_sha text := lower(btrim(coalesce(p_sha256, '')));
  v_account_id uuid := platform.current_account_id();
  v_evidence_id uuid;
  v_prefix text;
begin
  if platform.current_user_id() is distinct from p_actor_user_id
     or v_account_id is null then
    raise exception 'commerce_dispute_evidence_forbidden' using errcode = '42501';
  end if;
  if p_dispute_id is null then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;

  select d.case_id, d.activity_id, d.activity_ref, d.outcome
    into v_case_id, v_activity_id, v_activity_ref, v_outcome
    from admin.disputes d
   where d.id = p_dispute_id
     and d.activity_id in ('market.buy', 'errands.request')
   for update;
  if v_case_id is null
     or not admin.is_commerce_dispute_party(v_activity_id, v_activity_ref, v_account_id) then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;
  if v_outcome is not null then
    raise exception 'dispute_already_resolved' using errcode = '23514';
  end if;

  v_prefix := 'commerce/disputes/' || p_dispute_id::text || '/';
  if length(v_key) < length(v_prefix) + 1
     or length(v_key) > 512
     or left(v_key, length(v_prefix)) <> v_prefix then
    raise exception 'evidence_storage_key_required' using errcode = '22023';
  end if;
  if length(v_file) < 1 or length(v_file) > 255 then
    raise exception 'evidence_file_name_required' using errcode = '22023';
  end if;
  if v_mime not in ('application/pdf', 'image/jpeg', 'image/png') then
    raise exception 'evidence_content_type_invalid' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes < 1 or p_size_bytes > 26214400 then
    raise exception 'evidence_size_invalid' using errcode = '22023';
  end if;
  if v_sha !~ '^[a-f0-9]{64}$' then
    raise exception 'evidence_hash_invalid' using errcode = '22023';
  end if;

  insert into admin.case_evidence as e
    (case_id, storage_key, file_name, mime_type, size_bytes, sha256,
     source, classification, retention_class, uploaded_by)
  values
    (v_case_id, v_key, v_file, v_mime, p_size_bytes, v_sha,
     'dispute_evidence', 'sensitive', 'retain_and_hold', p_actor_user_id)
  returning e.id into v_evidence_id;

  insert into admin.dispute_evidence
    (dispute_id, evidence_id, uploaded_by_account_id, retention_class)
  values
    (p_dispute_id, v_evidence_id, v_account_id, 'retain_and_hold');

  insert into admin.case_events (case_id, event_type, actor_user_id, summary)
  values (v_case_id, 'evidence_added', p_actor_user_id,
          'Evidence added: ' || v_file);

  return query
    select e.id, e.file_name, e.mime_type, e.size_bytes, e.sha256,
           e.classification, e.status, e.uploaded_at
      from admin.case_evidence e
     where e.id = v_evidence_id;
end;
$$;

comment on function admin.add_party_commerce_dispute_evidence(uuid, uuid, text, text, text, bigint, text) is
  'Party-only private evidence metadata linkage for an unresolved commerce/errand dispute; object bytes stay in private-documents storage and the row is retain-and-hold.';

revoke all on function admin.add_party_commerce_dispute_evidence(uuid, uuid, text, text, text, bigint, text) from public;
grant execute on function admin.add_party_commerce_dispute_evidence(uuid, uuid, text, text, text, bigint, text)
  to hivorr_api;

create function admin.party_commerce_dispute_evidence_metadata(
  p_dispute_id uuid
)
returns table (
  evidence_id uuid,
  content_type text,
  size_bytes bigint,
  sha256 text,
  scan_state text,
  uploaded_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if platform.current_account_id() is null then
    raise exception 'commerce_dispute_evidence_forbidden' using errcode = '42501';
  end if;

  return query
    select ce.id, ce.mime_type, ce.size_bytes, ce.sha256,
           de.scan_state, ce.uploaded_at
      from admin.disputes d
      join admin.dispute_evidence de on de.dispute_id = d.id
      join admin.case_evidence ce on ce.id = de.evidence_id
     where d.id = p_dispute_id
       and d.activity_id in ('market.buy', 'errands.request')
       and admin.is_commerce_dispute_party(
         d.activity_id, d.activity_ref, platform.current_account_id()
       )
     order by ce.uploaded_at, ce.id;
end;
$$;

comment on function admin.party_commerce_dispute_evidence_metadata(uuid) is
  'Party-only metadata projection for a commerce/errand dispute''s private evidence; never returns object keys or URLs.';

revoke all on function admin.party_commerce_dispute_evidence_metadata(uuid) from public;
grant execute on function admin.party_commerce_dispute_evidence_metadata(uuid) to hivorr_api;

create function admin.party_commerce_dispute_evidence_read(
  p_dispute_id uuid,
  p_evidence_id uuid
)
returns table (
  owner_account_id uuid,
  object_key text,
  scan_state text,
  content_type text
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if platform.current_account_id() is null then
    raise exception 'commerce_dispute_evidence_forbidden' using errcode = '42501';
  end if;

  return query
    select ce.uploaded_by, ce.storage_key, de.scan_state, ce.mime_type
      from admin.disputes d
      join admin.dispute_evidence de on de.dispute_id = d.id
      join admin.case_evidence ce on ce.id = de.evidence_id
     where d.id = p_dispute_id
       and de.evidence_id = p_evidence_id
       and d.activity_id in ('market.buy', 'errands.request')
       and admin.is_commerce_dispute_party(
         d.activity_id, d.activity_ref, platform.current_account_id()
       );
end;
$$;

comment on function admin.party_commerce_dispute_evidence_read(uuid, uuid) is
  'Party-only lookup of a private dispute evidence object key for signed, audited reads; non-parties and unrelated evidence return no rows.';

revoke all on function admin.party_commerce_dispute_evidence_read(uuid, uuid) from public;
grant execute on function admin.party_commerce_dispute_evidence_read(uuid, uuid) to hivorr_api;

-- --- Worker-only evidence scanning -----------------------------------------

create function admin.claim_dispute_evidence_for_scan(
  p_worker text,
  p_limit integer,
  p_lease_ms bigint
)
returns table (
  id uuid,
  account_id uuid,
  object_key text,
  content_type text,
  size_bytes bigint,
  sha256 text,
  attempts integer,
  uploaded_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker is null or length(btrim(p_worker)) = 0 then
    raise exception 'evidence_scan_worker_required' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'evidence_scan_limit_invalid' using errcode = '22023';
  end if;
  if p_lease_ms is null or p_lease_ms < 1000 then
    raise exception 'evidence_scan_lease_invalid' using errcode = '22023';
  end if;

  return query
  with claimable as (
    select de.id
      from admin.dispute_evidence de
      join admin.case_evidence ce on ce.id = de.evidence_id
     where de.scan_state = 'PENDING'
       and (de.scan_next_attempt_at is null or de.scan_next_attempt_at <= now())
       and (
         de.scan_claimed_at is null
         or de.scan_claimed_at < now() - make_interval(secs => (p_lease_ms / 1000.0)::double precision)
       )
     order by ce.uploaded_at, ce.id
     limit p_limit
     for update of de skip locked
  )
  update admin.dispute_evidence de
     set scan_claimed_at = now(),
         scan_claimed_by = p_worker,
         scan_attempts = de.scan_attempts + 1
    from claimable c, admin.case_evidence ce
   where de.id = c.id
     and ce.id = de.evidence_id
  returning ce.id,
            de.uploaded_by_account_id,
            ce.storage_key,
            ce.mime_type,
            ce.size_bytes,
            ce.sha256,
            de.scan_attempts,
            ce.uploaded_at;
end;
$$;

comment on function admin.claim_dispute_evidence_for_scan(text, integer, bigint) is
  'Claims up to p_limit pending commerce/errand dispute evidence references for one worker with a lease; oldest first, honours retry backoff and skips live claims.';

revoke all on function admin.claim_dispute_evidence_for_scan(text, integer, bigint) from public;
grant execute on function admin.claim_dispute_evidence_for_scan(text, integer, bigint)
  to hivorr_worker;

create function admin.record_dispute_evidence_scan(
  p_id uuid,
  p_worker text,
  p_state text,
  p_detail text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_claimed_by text;
begin
  if p_state is null or p_state not in ('CLEAN', 'INFECTED', 'FAILED') then
    raise exception 'evidence_scan_state_invalid' using errcode = '22023';
  end if;

  select de.scan_state, de.scan_claimed_by
    into v_state, v_claimed_by
    from admin.dispute_evidence de
   where de.evidence_id = p_id
   for update;
  if not found then
    raise exception 'evidence_scan_not_found' using errcode = 'P0002';
  end if;
  if v_state <> 'PENDING' then
    raise exception 'evidence_scan_already_decided' using errcode = '23514';
  end if;
  if v_claimed_by is distinct from p_worker then
    raise exception 'evidence_scan_claim_mismatch' using errcode = '42501';
  end if;

  update admin.dispute_evidence de
     set scan_state = p_state,
         scanned_at = now(),
         scan_detail = left(p_detail, 200),
         scan_claimed_at = null,
         scan_claimed_by = null,
         scan_next_attempt_at = null
   where de.evidence_id = p_id;

  return p_state;
end;
$$;

comment on function admin.record_dispute_evidence_scan(uuid, text, text, text) is
  'Records the one terminal scan result for a dispute evidence reference the worker holds; refuses decided references or another worker''s claim.';

revoke all on function admin.record_dispute_evidence_scan(uuid, text, text, text) from public;
grant execute on function admin.record_dispute_evidence_scan(uuid, text, text, text)
  to hivorr_worker;

create function admin.release_dispute_evidence_scan(
  p_id uuid,
  p_worker text,
  p_detail text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update admin.dispute_evidence de
     set scan_claimed_at = null,
         scan_claimed_by = null,
         scan_detail = left(p_detail, 200),
         scan_next_attempt_at = now() + make_interval(
           secs => least(
             30.0 * power(2::double precision, least(greatest(de.scan_attempts - 1, 0), 20)::double precision),
             1800.0
           )
         )
   where de.evidence_id = p_id
     and de.scan_state = 'PENDING'
     and de.scan_claimed_by = p_worker;
  return found;
end;
$$;

comment on function admin.release_dispute_evidence_scan(uuid, text, text) is
  'Drops a scan claim without deciding a dispute evidence reference, retrying after exponential backoff (30s doubling to a 30-minute ceiling).';

revoke all on function admin.release_dispute_evidence_scan(uuid, text, text) from public;
grant execute on function admin.release_dispute_evidence_scan(uuid, text, text)
  to hivorr_worker;

-- --- Outcome request and dual-control decision -----------------------------

create function admin.request_commerce_dispute_outcome(
  p_actor_user_id uuid,
  p_dispute_id uuid,
  p_outcome text,
  p_buyer_refund numeric,
  p_seller_payout numeric,
  p_rider_payout numeric,
  p_platform_fee numeric,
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
  decided_at timestamptz,
  outcome text,
  buyer_refund numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  release_amount numeric(20, 4),
  refund_amount numeric(20, 4)
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id uuid := platform.uuidv7();
  v_reference text := 'APR-' || upper(substr(replace(platform.uuidv7()::text, '-', ''), 24, 9));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_dispute admin.disputes%rowtype;
  v_case_status text;
  v_settlement finance.split_settlements%rowtype;
  v_buyer_refund numeric(20, 4);
  v_seller_payout numeric(20, 4) := 0;
  v_rider_payout numeric(20, 4) := 0;
  v_platform_fee numeric(20, 4) := 0;
  v_release numeric(20, 4);
  v_refund numeric(20, 4);
  v_claimed numeric(20, 4);
  v_current_rider uuid;
begin
  if platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'commerce_dispute_outcome_forbidden' using errcode = '42501';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.dispute.resolve') then
    raise exception 'commerce_dispute_outcome_forbidden' using errcode = '42501';
  end if;
  if length(v_reason) < 5 or length(v_reason) > 1000 then
    raise exception 'case_reason_required' using errcode = '22023';
  end if;
  if p_outcome is null or p_outcome not in ('FULL_RELEASE', 'FULL_REFUND', 'PARTIAL_REFUND') then
    raise exception 'dispute_outcome_invalid' using errcode = '22023';
  end if;

  select d.* into v_dispute
    from admin.disputes d
   where d.id = p_dispute_id
     and d.activity_id in ('market.buy', 'errands.request')
   for update;
  if v_dispute.id is null then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;
  select c.status into v_case_status from admin.cases c where c.id = v_dispute.case_id;
  if v_dispute.outcome is not null or v_case_status in ('DECIDED', 'CLOSED') then
    raise exception 'dispute_already_resolved' using errcode = '23514';
  end if;
  if v_dispute.currency <> 'NGN' then
    raise exception 'dispute_currency_invalid' using errcode = '22023';
  end if;

  select ss.* into v_settlement
    from finance.split_settlements ss
   where ss.activity_id = v_dispute.activity_id
     and ss.activity_ref = v_dispute.activity_ref
   for update;
  if v_settlement.id is null
     or v_settlement.status <> 'funded'
     or v_settlement.currency <> v_dispute.currency
     or v_settlement.buyer_payment <> v_dispute.claimed_amount then
    raise exception 'dispute_escrow_not_held' using errcode = '23514';
  end if;
  v_claimed := v_dispute.claimed_amount;

  if (p_buyer_refund is not null and p_buyer_refund <> round(p_buyer_refund, 4))
     or (p_seller_payout is not null and p_seller_payout <> round(p_seller_payout, 4))
     or (p_rider_payout is not null and p_rider_payout <> round(p_rider_payout, 4))
     or (p_platform_fee is not null and p_platform_fee <> round(p_platform_fee, 4)) then
    raise exception 'dispute_amount_invalid' using errcode = '22023';
  end if;

  if p_outcome = 'FULL_RELEASE' then
    if p_buyer_refund is not null or p_seller_payout is not null
       or p_rider_payout is not null or p_platform_fee is not null then
      raise exception 'dispute_amount_mismatch' using errcode = '22023';
    end if;
    v_release := v_claimed;
    v_refund := 0;
    v_buyer_refund := 0;
  elsif p_outcome = 'FULL_REFUND' then
    if p_buyer_refund is not null or p_seller_payout is not null
       or p_rider_payout is not null or p_platform_fee is not null then
      raise exception 'dispute_amount_mismatch' using errcode = '22023';
    end if;
    v_release := 0;
    v_refund := v_claimed;
    v_buyer_refund := v_claimed;
  else
    if p_buyer_refund is null or p_seller_payout is null
       or p_rider_payout is null or p_platform_fee is null then
      raise exception 'dispute_split_invalid' using errcode = '22023';
    end if;
    if p_buyer_refund <= 0 or p_buyer_refund >= v_claimed
       or p_seller_payout < 0 or p_rider_payout < 0 or p_platform_fee < 0
       or p_buyer_refund + p_seller_payout + p_rider_payout + p_platform_fee <> v_claimed
       or p_seller_payout + p_rider_payout + p_platform_fee <= 0 then
      raise exception 'dispute_split_invalid' using errcode = '22023';
    end if;
    if v_dispute.activity_id = 'errands.request' and p_seller_payout <> 0 then
      raise exception 'dispute_split_seller_invalid' using errcode = '22023';
    end if;
    if p_seller_payout > 0 and v_settlement.seller_account_id is null then
      raise exception 'dispute_split_payee_missing' using errcode = '22023';
    end if;
    v_buyer_refund := p_buyer_refund;
    v_seller_payout := p_seller_payout;
    v_rider_payout := p_rider_payout;
    v_platform_fee := p_platform_fee;
    v_release := v_claimed - v_buyer_refund;
    v_refund := v_buyer_refund;
  end if;

  if v_dispute.activity_id = 'market.buy' then
    select o.rider_account_id into v_current_rider
      from market.orders o where o.id = v_dispute.activity_ref;
  else
    select e.assigned_provider_account_id into v_current_rider
      from errands.errand_requests e where e.id = v_dispute.activity_ref;
  end if;
  if v_rider_payout > 0
     and v_settlement.rider_account_id is null
     and v_current_rider is null then
    raise exception 'dispute_split_payee_missing' using errcode = '22023';
  end if;

  if exists (
    select 1 from admin.approval_requests ar
     where ar.action_type = 'commerce.dispute_outcome'
       and ar.target_id = p_dispute_id::text
       and ar.status = 'pending'
  ) then
    raise exception 'approval_already_pending' using errcode = '23505';
  end if;

  insert into admin.approval_requests
    (id, reference, action_type, target_type, target_id, amount, currency,
     risk_level, requester_user_id, reason, payload)
  values
    (v_request_id, v_reference, 'commerce.dispute_outcome', 'commerce_dispute',
     p_dispute_id::text, v_claimed, v_dispute.currency, 'high',
     p_actor_user_id, v_reason,
     jsonb_build_object(
       'outcome', p_outcome,
       'buyerRefund', v_buyer_refund,
       'sellerPayout', v_seller_payout,
       'riderPayout', v_rider_payout,
       'platformFee', v_platform_fee,
       'releaseAmount', v_release,
       'refundAmount', v_refund,
       'disputeId', v_dispute.id,
       'caseId', v_dispute.case_id,
       'activityId', v_dispute.activity_id,
       'activityRef', v_dispute.activity_ref,
       'escrowId', v_dispute.escrow_id,
       'deliveryId', v_dispute.delivery_id,
       'currency', v_dispute.currency,
       'buyerAccountId', v_settlement.buyer_account_id,
       'sellerAccountId', v_settlement.seller_account_id,
       'riderAccountId', coalesce(v_settlement.rider_account_id, v_current_rider)
     ));

  insert into admin.approval_steps (request_id, stage, required_permission, status)
  values (v_request_id, 1, 'admin.approval.decide', 'pending');

  insert into admin.case_events (case_id, event_type, actor_user_id, summary)
  values (v_dispute.case_id, 'decision_requested', p_actor_user_id,
          'Outcome requested: ' || p_outcome);

  return query
    select ar.id, ar.reference, ar.action_type, ar.target_type, ar.target_id,
           ar.status, ar.reason, ar.requester_user_id, u.display_name, u.email,
           ar.created_at, ar.decided_at,
           p_outcome, v_buyer_refund, v_seller_payout, v_rider_payout,
           v_platform_fee, v_release, v_refund
      from admin.approval_requests ar
      join identity.users u on u.id = ar.requester_user_id
     where ar.id = v_request_id;
end;
$$;

comment on function admin.request_commerce_dispute_outcome(uuid, uuid, text, numeric, numeric, numeric, numeric, text) is
  'Requests a D-04-06 commerce/errand dispute outcome on the existing approval spine with server-validated amounts; a second administrator must decide it.';

revoke all on function admin.request_commerce_dispute_outcome(uuid, uuid, text, numeric, numeric, numeric, numeric, text) from public;
grant execute on function admin.request_commerce_dispute_outcome(uuid, uuid, text, numeric, numeric, numeric, numeric, text)
  to hivorr_api;

create function admin.decide_commerce_dispute_outcome(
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
  requested_outcome text,
  outcome text,
  buyer_refund numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  release_amount numeric(20, 4),
  refund_amount numeric(20, 4),
  dispute_id uuid,
  dispute_reference text,
  dispute_status text,
  dispute_resolved_at timestamptz,
  case_id uuid,
  case_reference text,
  case_status text,
  activity_id text,
  activity_ref uuid,
  escrow_id uuid,
  delivery_id uuid,
  opened_by_account_id uuid,
  respondent_account_id uuid,
  currency text,
  disputed_amount numeric(20, 4),
  dispute_created_at timestamptz,
  dispute_updated_at timestamptz,
  buyer_account_id uuid,
  seller_account_id uuid,
  rider_account_id uuid,
  requested_by_user_id uuid,
  request_reason text,
  decided_at timestamptz,
  settlement_id uuid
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
  v_case_reference text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_requested_outcome text;
  v_buyer_refund numeric(20, 4);
  v_seller_payout numeric(20, 4);
  v_rider_payout numeric(20, 4);
  v_platform_fee numeric(20, 4);
  v_release numeric(20, 4);
  v_refund numeric(20, 4);
  v_claimed numeric(20, 4);
  v_settlement finance.split_settlements%rowtype;
  v_request_status text;
  v_decided_at timestamptz;
  v_current_rider uuid;
begin
  if platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'commerce_dispute_decide_forbidden' using errcode = '42501';
  end if;
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.approval.decide')
     or not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.case.approve') then
    raise exception 'commerce_dispute_decide_forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'approval_decision_invalid' using errcode = '22023';
  end if;
  if length(v_reason) < 5 or length(v_reason) > 1000 then
    raise exception 'approval_reason_required' using errcode = '22023';
  end if;

  select ar.* into v_request
    from admin.approval_requests ar
   where ar.id = p_request_id
     and ar.action_type = 'commerce.dispute_outcome'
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
     and d.activity_id in ('market.buy', 'errands.request')
   for update;
  if v_dispute.id is null then
    raise exception 'dispute_not_found' using errcode = 'P0002';
  end if;
  select c.status into v_case_status from admin.cases c where c.id = v_dispute.case_id;

  v_requested_outcome := v_request.payload->>'outcome';
  v_buyer_refund := (v_request.payload->>'buyerRefund')::numeric(20, 4);
  v_seller_payout := (v_request.payload->>'sellerPayout')::numeric(20, 4);
  v_rider_payout := (v_request.payload->>'riderPayout')::numeric(20, 4);
  v_platform_fee := (v_request.payload->>'platformFee')::numeric(20, 4);
  v_release := (v_request.payload->>'releaseAmount')::numeric(20, 4);
  v_refund := (v_request.payload->>'refundAmount')::numeric(20, 4);
  if v_requested_outcome is null
     or v_requested_outcome not in ('FULL_RELEASE', 'FULL_REFUND', 'PARTIAL_REFUND')
     or v_buyer_refund is null or v_seller_payout is null
     or v_rider_payout is null or v_platform_fee is null
     or v_release is null or v_refund is null then
    raise exception 'dispute_outcome_invalid' using errcode = '22023';
  end if;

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
    v_request_status := 'rejected';
    v_decided_at := now();
  else
    if v_dispute.outcome is not null or v_case_status in ('DECIDED', 'CLOSED') then
      raise exception 'dispute_already_resolved' using errcode = '23514';
    end if;
    v_claimed := v_dispute.claimed_amount;
    if v_release < 0 or v_refund < 0 or v_release + v_refund <> v_claimed then
      raise exception 'dispute_outcome_invalid' using errcode = '22023';
    end if;
    if v_requested_outcome = 'FULL_RELEASE' then
      if v_release <> v_claimed or v_refund <> 0 then
        raise exception 'dispute_outcome_invalid' using errcode = '22023';
      end if;
    elsif v_requested_outcome = 'FULL_REFUND' then
      if v_release <> 0 or v_refund <> v_claimed
         or v_buyer_refund <> v_claimed
         or v_seller_payout <> 0 or v_rider_payout <> 0 or v_platform_fee <> 0 then
        raise exception 'dispute_outcome_invalid' using errcode = '22023';
      end if;
    else
      if v_buyer_refund <= 0 or v_buyer_refund >= v_claimed
         or v_seller_payout < 0 or v_rider_payout < 0 or v_platform_fee < 0
         or v_buyer_refund + v_seller_payout + v_rider_payout + v_platform_fee <> v_claimed
         or v_seller_payout + v_rider_payout + v_platform_fee <= 0
         or v_release <> v_claimed - v_buyer_refund
         or v_refund <> v_buyer_refund then
        raise exception 'dispute_outcome_invalid' using errcode = '22023';
      end if;
      if v_dispute.activity_id = 'errands.request' and v_seller_payout <> 0 then
        raise exception 'dispute_outcome_invalid' using errcode = '22023';
      end if;
    end if;

    update admin.disputes d
       set outcome = v_requested_outcome,
           release_amount = v_release,
           refund_amount = v_refund,
           resolved_at = now(),
           updated_at = now()
     where d.id = v_dispute.id;

    update admin.cases c
       set status = 'DECIDED',
           outcome = v_requested_outcome,
           closure_reason = v_reason,
           updated_at = now()
     where c.id = v_dispute.case_id;

    insert into admin.case_events (case_id, event_type, actor_user_id, summary)
    values (v_dispute.case_id, 'decision_recorded', p_actor_user_id,
            'Decision recorded: ' || v_requested_outcome);

    update admin.approval_steps s
       set status = 'approved', decided_by = p_actor_user_id,
           decided_at = now(), reason = v_reason
     where s.id = v_step_id;
    update admin.approval_requests ar
       set status = 'approved', decided_at = now(), updated_at = now()
     where ar.id = p_request_id;
    v_request_status := 'approved';
    v_decided_at := now();
  end if;

  select d.* into v_dispute
    from admin.disputes d
   where d.id = v_dispute.id;
  select c.reference, c.status into v_case_reference, v_case_status
    from admin.cases c
   where c.id = v_dispute.case_id;

  select ss.* into v_settlement
    from finance.split_settlements ss
   where ss.activity_id = v_dispute.activity_id
     and ss.activity_ref = v_dispute.activity_ref;
  if v_dispute.activity_id = 'market.buy' then
    select o.rider_account_id into v_current_rider
      from market.orders o where o.id = v_dispute.activity_ref;
  else
    select e.assigned_provider_account_id into v_current_rider
      from errands.errand_requests e where e.id = v_dispute.activity_ref;
  end if;

  return query
    select v_request.id, v_request.reference, v_request_status, p_decision,
           v_requested_outcome, v_dispute.outcome,
           v_buyer_refund, v_seller_payout, v_rider_payout, v_platform_fee,
           v_release, v_refund,
           v_dispute.id, v_dispute.reference, v_dispute.status,
           v_dispute.resolved_at,
           v_dispute.case_id, v_case_reference, v_case_status,
           v_dispute.activity_id, v_dispute.activity_ref, v_dispute.escrow_id,
           v_dispute.delivery_id, v_dispute.opened_by_account_id,
           v_dispute.respondent_account_id, v_dispute.currency,
           v_dispute.claimed_amount::numeric(20, 4),
           v_dispute.created_at, v_dispute.updated_at,
           v_settlement.buyer_account_id, v_settlement.seller_account_id,
           coalesce(v_settlement.rider_account_id, v_current_rider),
           v_request.requester_user_id, v_request.reason, v_decided_at,
           v_settlement.id;
end;
$$;

comment on function admin.decide_commerce_dispute_outcome(uuid, uuid, text, text) is
  'Second-operator decision on a commerce/errand dispute outcome; approval records the D-04-06 outcome on the dispute and case for atomic settlement execution in the same transaction, while rejection moves no money.';

revoke all on function admin.decide_commerce_dispute_outcome(uuid, uuid, text, text) from public;
grant execute on function admin.decide_commerce_dispute_outcome(uuid, uuid, text, text)
  to hivorr_api;

-- --- Open dispute flag excludes resolved records ---------------------------

create or replace function admin.activity_has_open_dispute(
  p_activity_id text,
  p_activity_ref uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from admin.disputes d
     where d.activity_id = p_activity_id
       and d.activity_ref = p_activity_ref
       and d.outcome is null
  )
$$;

comment on function admin.activity_has_open_dispute(text, uuid) is
  'Boolean only: whether an unresolved procedural dispute exists for one activity reference; no dispute detail is exposed.';
