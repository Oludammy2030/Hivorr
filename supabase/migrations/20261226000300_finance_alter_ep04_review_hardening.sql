-- EP-04-062 phase security/quality review hardening (2026-12-26).
--
-- Forward-only hardening of existing security-definer finance, fee-config and
-- admin commerce-dispute functions identified by the EP-04 phase review:
--   * finance.split_settlement_summary now requires the current account to be
--     a participant (buyer, seller or rider) in addition to a non-null identity;
--   * finance.list_split_settlement_reconciliation and the two fee-config
--     write functions require the supplied actor user id to equal the current
--     session user id (non-null) as well as holding the required permission;
--   * admin.commerce_dispute_view / list_commerce_disputes require the supplied
--     actor user id to equal the current session user id (non-null).
-- Function signatures, security-definer/search_path settings, comments and
-- execute grants are unchanged (CREATE OR REPLACE preserves grants).
-- No data, row, table, column, constraint, trigger, policy or index is changed.

set local lock_timeout = '5s';

create or replace function market.create_delivery_fee_configuration(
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
  if platform.current_user_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'fee_configuration_context_forbidden' using errcode = '42501';
  end if;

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

create or replace function market.create_seller_commission_configuration(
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
  if platform.current_user_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'fee_configuration_context_forbidden' using errcode = '42501';
  end if;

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

create or replace function finance.split_settlement_summary(
  p_activity_id text,
  p_activity_refs uuid[]
)
returns table (
  activity_id text,
  activity_ref uuid,
  settlement_id uuid,
  escrow_id uuid,
  state text,
  currency text,
  status text,
  item_subtotal numeric(20, 4),
  delivery_fee numeric(20, 4),
  buyer_payment numeric(20, 4),
  seller_commission_bps integer,
  rider_share_bps integer,
  seller_commission numeric(20, 4),
  platform_delivery_margin numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  release_trigger text,
  funded_at timestamptz,
  released_at timestamptz,
  funding_entry_id uuid,
  release_entry_id uuid,
  escrow_in numeric(20, 4),
  held numeric(20, 4),
  released numeric(20, 4),
  refunded numeric(20, 4)
)
language sql
stable
security definer
set search_path = ''
as $$
  select ss.activity_id,
         ss.activity_ref,
         ss.id as settlement_id,
         ea.id as escrow_id,
         ea.state,
         ss.currency,
         ss.status,
         ss.item_subtotal,
         ss.delivery_fee,
         ss.buyer_payment,
         ss.seller_commission_bps,
         ss.rider_share_bps,
         coalesce(ss.seller_commission, 0)::numeric(20, 4) as seller_commission,
         coalesce(ss.platform_delivery_margin, 0)::numeric(20, 4) as platform_delivery_margin,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where p.entry_id = ss.release_entry_id
              and p.direction = 'debit'
              and la.kind = 'user_wallet'
              and la.owner_type = 'account'
              and la.owner_id = ss.seller_account_id
         ), 0)::numeric(20, 4) as seller_payout,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where p.entry_id = ss.release_entry_id
              and p.direction = 'debit'
              and la.kind = 'user_wallet'
              and la.owner_type = 'account'
              and la.owner_id = ss.rider_account_id
         ), 0)::numeric(20, 4) as rider_payout,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where p.entry_id = ss.release_entry_id
              and p.direction = 'debit'
              and la.kind = 'fee_revenue'
              and la.owner_type = 'platform'
         ), 0)::numeric(20, 4) as platform_fee,
         ss.release_trigger,
         ss.funded_at,
         ss.released_at,
         ss.funding_entry_id,
         ss.release_entry_id,
         coalesce((
           select sum(p.amount)
             from finance.postings p
            where p.entry_id = ss.funding_entry_id
              and p.ledger_account_id = ea.ledger_account_id
              and p.direction = 'debit'
         ), 0)::numeric(20, 4) as escrow_in,
         coalesce((
           select sum(case p.direction when 'debit' then p.amount else -p.amount end)
             from finance.postings p
            where p.ledger_account_id = ea.ledger_account_id
         ), 0)::numeric(20, 4) as held,
         coalesce((
           select sum(p.amount)
             from finance.postings p
            where p.entry_id = ss.release_entry_id
              and p.ledger_account_id = ea.ledger_account_id
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as released,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_refund'
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as refunded
    from finance.split_settlements ss
    join finance.escrow_accounts ea
      on ea.activity_id = ss.activity_id
     and ea.activity_ref = ss.activity_ref
     and ea.currency = ss.currency
   where platform.current_account_id() is not null
     and (
       ss.buyer_account_id = platform.current_account_id()
       or ss.seller_account_id = platform.current_account_id()
       or ss.rider_account_id = platform.current_account_id()
     )
     and ss.activity_id = p_activity_id
     and ss.activity_ref = any(p_activity_refs)
$$;

create or replace function finance.list_split_settlement_reconciliation(
  p_actor_user_id uuid,
  p_activity_id text,
  p_activity_ref uuid,
  p_limit integer
)
returns table (
  activity_id text,
  activity_ref uuid,
  settlement_id uuid,
  escrow_id uuid,
  state text,
  currency text,
  status text,
  item_subtotal numeric(20, 4),
  delivery_fee numeric(20, 4),
  buyer_payment numeric(20, 4),
  seller_commission_bps integer,
  rider_share_bps integer,
  seller_commission numeric(20, 4),
  platform_delivery_margin numeric(20, 4),
  seller_payout numeric(20, 4),
  rider_payout numeric(20, 4),
  platform_fee numeric(20, 4),
  release_trigger text,
  funded_at timestamptz,
  released_at timestamptz,
  funding_entry_id uuid,
  release_entry_id uuid,
  escrow_in numeric(20, 4),
  held numeric(20, 4),
  released numeric(20, 4),
  refunded numeric(20, 4)
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if platform.current_user_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'split_reconciliation_context_forbidden' using errcode = '42501';
  end if;

  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.report.read') then
    raise exception 'split_reconciliation_read_forbidden' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'split_reconciliation_limit_invalid' using errcode = '22023';
  end if;
  if p_activity_id is not null
     and p_activity_id not in ('market.buy', 'errands.request') then
    raise exception 'split_reconciliation_activity_invalid' using errcode = '22023';
  end if;

  return query
    select ss.activity_id,
           ss.activity_ref,
           ss.id as settlement_id,
           ea.id as escrow_id,
           ea.state,
           ss.currency,
           ss.status,
           ss.item_subtotal,
           ss.delivery_fee,
           ss.buyer_payment,
           ss.seller_commission_bps,
           ss.rider_share_bps,
           coalesce(ss.seller_commission, 0)::numeric(20, 4) as seller_commission,
           coalesce(ss.platform_delivery_margin, 0)::numeric(20, 4) as platform_delivery_margin,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.ledger_accounts la on la.id = p.ledger_account_id
              where p.entry_id = ss.release_entry_id
                and p.direction = 'debit'
                and la.kind = 'user_wallet'
                and la.owner_type = 'account'
                and la.owner_id = ss.seller_account_id
           ), 0)::numeric(20, 4) as seller_payout,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.ledger_accounts la on la.id = p.ledger_account_id
              where p.entry_id = ss.release_entry_id
                and p.direction = 'debit'
                and la.kind = 'user_wallet'
                and la.owner_type = 'account'
                and la.owner_id = ss.rider_account_id
           ), 0)::numeric(20, 4) as rider_payout,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.ledger_accounts la on la.id = p.ledger_account_id
              where p.entry_id = ss.release_entry_id
                and p.direction = 'debit'
                and la.kind = 'fee_revenue'
                and la.owner_type = 'platform'
           ), 0)::numeric(20, 4) as platform_fee,
           ss.release_trigger,
           ss.funded_at,
           ss.released_at,
           ss.funding_entry_id,
           ss.release_entry_id,
           coalesce((
             select sum(p.amount)
               from finance.postings p
              where p.entry_id = ss.funding_entry_id
                and p.ledger_account_id = ea.ledger_account_id
                and p.direction = 'debit'
           ), 0)::numeric(20, 4) as escrow_in,
           coalesce((
             select sum(case p.direction when 'debit' then p.amount else -p.amount end)
               from finance.postings p
              where p.ledger_account_id = ea.ledger_account_id
           ), 0)::numeric(20, 4) as held,
           coalesce((
             select sum(p.amount)
               from finance.postings p
              where p.entry_id = ss.release_entry_id
                and p.ledger_account_id = ea.ledger_account_id
                and p.direction = 'credit'
           ), 0)::numeric(20, 4) as released,
           coalesce((
             select sum(p.amount)
               from finance.postings p
               join finance.journal_entries je on je.id = p.entry_id
              where p.ledger_account_id = ea.ledger_account_id
                and je.kind = 'escrow_refund'
                and p.direction = 'credit'
           ), 0)::numeric(20, 4) as refunded
      from finance.split_settlements ss
      join finance.escrow_accounts ea
        on ea.activity_id = ss.activity_id
       and ea.activity_ref = ss.activity_ref
       and ea.currency = ss.currency
     where (p_activity_id is null or ss.activity_id = p_activity_id)
       and (p_activity_ref is null or ss.activity_ref = p_activity_ref)
     order by ss.funded_at desc, ss.id desc
     limit p_limit;
end;
$$;

create or replace function admin.commerce_dispute_view(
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
  if platform.current_user_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'commerce_dispute_context_forbidden' using errcode = '42501';
  end if;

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

create or replace function admin.list_commerce_disputes(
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
  if platform.current_user_id() is null
     or platform.current_user_id() is distinct from p_actor_user_id then
    raise exception 'commerce_dispute_context_forbidden' using errcode = '42501';
  end if;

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
