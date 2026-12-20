-- Services fee application and earnings read model (EP-03-031, BD-D02).
--
-- The fee rate is always read from effective-dated `services.fee_configurations`
-- rows; no row is seeded and no rate is hard-coded. Missing or ambiguous
-- configuration denies the release/fee step. The release ledger entry carries
-- the balanced fee split (professional net + fee revenue = escrow gross), and
-- the append-only earnings projection is recorded by a narrow security-definer
-- function tied uniquely to that ledger entry.
--
-- Also extends `finance.ensure_ledger_account` with the platform `fee_revenue`
-- account kind and grants the release worker only the read/execute surface it
-- needs for fee resolution and earnings recording.

set local lock_timeout = '5s';

-- --- Narrow public reads for fee/earnings eligibility ----------------------

create or replace function identity.public_account_kyc_tier(p_account_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.kyc_tier from identity.accounts a where a.id = p_account_id
$$;

comment on function identity.public_account_kyc_tier(uuid) is
  'Returns the KYC tier for one account id (tier label only) for server-side capability evaluation; no personal or profile fields are exposed.';

revoke all on function identity.public_account_kyc_tier(uuid) from public;
grant execute on function identity.public_account_kyc_tier(uuid)
  to hivorr_api, hivorr_readonly, hivorr_worker;

grant execute on function profile.public_account_service_eligibility(uuid[])
  to hivorr_worker;

-- --- Finance: fee revenue account provisioning and statement fee slot ------

create or replace function finance.ensure_ledger_account(
  p_kind text,
  p_owner_type text,
  p_owner_id uuid,
  p_currency text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if platform.current_account_id() is null then
    raise exception 'ledger_context_missing' using errcode = '42501';
  end if;

  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'ledger_currency_invalid' using errcode = '22023';
  end if;

  if p_kind = 'user_wallet' then
    if p_owner_type <> 'account'
       or p_owner_id is null
       or p_owner_id is distinct from platform.current_account_id() then
      raise exception 'ledger_wallet_owner_invalid' using errcode = '42501';
    end if;
  elsif p_kind in ('payout_payable', 'platform_clearing', 'fee_revenue') then
    if p_owner_type <> 'platform' or p_owner_id is not null then
      raise exception 'ledger_platform_owner_invalid' using errcode = '22023';
    end if;
  else
    raise exception 'ledger_kind_unsupported' using errcode = '22023';
  end if;

  insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
  values (p_kind, p_owner_type, p_owner_id, p_currency)
  on conflict do nothing;

  select la.id into v_id
    from finance.ledger_accounts la
   where la.kind = p_kind
     and la.owner_type = p_owner_type
     and la.owner_id is not distinct from p_owner_id
     and la.currency = p_currency;

  if v_id is null then
    raise exception 'ledger_account_missing' using errcode = 'P0002';
  end if;

  return v_id;
end;
$$;

comment on function finance.ensure_ledger_account(text, text, uuid, text) is
  'Provisions the current account wallet or a platform clearing/payout-payable/fee-revenue account for one currency; no arbitrary account kinds.';

revoke all on function finance.ensure_ledger_account(text, text, uuid, text) from public;
grant execute on function finance.ensure_ledger_account(text, text, uuid, text)
  to hivorr_api, hivorr_worker;

create or replace function finance.activity_escrow_summary(
  p_activity_id text,
  p_activity_refs uuid[]
)
returns table (
  activity_ref uuid,
  escrow_id uuid,
  state text,
  currency text,
  escrow_in numeric(20, 4),
  held numeric(20, 4),
  released numeric(20, 4),
  refunded numeric(20, 4),
  fee_amount numeric(20, 4)
)
language sql
stable
security definer
set search_path = ''
as $$
  select ea.activity_ref,
         ea.id as escrow_id,
         ea.state,
         ea.currency,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_hold'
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
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_release'
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as released,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
            where p.ledger_account_id = ea.ledger_account_id
              and je.kind = 'escrow_refund'
              and p.direction = 'credit'
         ), 0)::numeric(20, 4) as refunded,
         coalesce((
           select sum(p.amount)
             from finance.postings p
             join finance.journal_entries je on je.id = p.entry_id
             join finance.ledger_accounts la on la.id = p.ledger_account_id
            where la.kind = 'fee_revenue'
              and p.direction = 'debit'
              and je.reference in (
                'SVC-FEE-' || ea.activity_ref::text,
                'SVC-REL-' || ea.activity_ref::text
              )
         ), 0)::numeric(20, 4) as fee_amount
    from finance.escrow_accounts ea
   where platform.current_account_id() is not null
     and ea.activity_id = p_activity_id
     and ea.activity_ref = any(p_activity_refs)
$$;

comment on function finance.activity_escrow_summary(text, uuid[]) is
  'Ledger-derived escrow statement rows per activity reference: escrow in, held, released, refunded and platform fee (release-entry or standalone fee posting). Participant visibility is enforced by the calling services service; the function returns no rows without an identity context.';

revoke all on function finance.activity_escrow_summary(text, uuid[]) from public;
grant execute on function finance.activity_escrow_summary(text, uuid[])
  to hivorr_api, hivorr_readonly;

-- --- Services: earnings projection write path ------------------------------

create policy earnings_entries_definer_select on services.earnings_entries
  for select to hivorr_migrator, postgres using (true);
create policy earnings_entries_definer_insert on services.earnings_entries
  for insert to hivorr_migrator, postgres with check (true);

create function services.record_earnings_entry(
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
    select e.id into v_id
      from services.earnings_entries e
     where e.ledger_entry_id = p_ledger_entry_id;
  end if;
  if v_id is null then
    raise exception 'earnings_entry_not_recorded' using errcode = 'P0002';
  end if;

  return v_id;
end;
$$;

comment on function services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric) is
  'Records the append-only earnings projection once per release ledger entry; a replay with identical values returns the existing row, a conflicting payload is refused.';

revoke all on function services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric) from public;
grant execute on function services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric)
  to hivorr_api, hivorr_worker;

grant select on services.fee_configurations to hivorr_worker;
