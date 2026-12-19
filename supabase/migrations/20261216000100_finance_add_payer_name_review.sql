-- Deposit payer-name match and manual review (EP-02-051).
--
-- Founder decision 7 (2026-12-16) makes the verified legal name in
-- `identity.accounts.legal_name` the only source for a deposit payer match. A
-- deposit credits the wallet only when the provider's payer name and that legal
-- name normalise to the same token multiset. A missing payer name, a missing
-- legal name or a mismatch credits nothing and opens one manual-review case.
--
-- The provider reference keeps what the provider sent and what the rule
-- compared: `payer_name_raw` is the exact provider value, and
-- `payer_name_normalized` is the sorted normalised token form. `failure_reason`
-- records why the deposit did not post. All three are written once; the
-- application role may fill them but cannot rewrite the money-defining columns.
--
-- `queue_deposit_review` is security definer because the account has no table
-- access to the admin case spine. It locks the reference, verifies the caller's
-- account owns it, marks it failed, and reuses the existing financial-exception
-- case for the same reference so a replay creates no second case, event or link.

set local lock_timeout = '5s';

alter table finance.provider_references
  add column payer_name_raw text,
  add column payer_name_normalized text,
  add column failure_reason text;

comment on column finance.provider_references.payer_name_raw is
  'The provider payer name exactly as received; null when the provider supplied none.';
comment on column finance.provider_references.payer_name_normalized is
  'Sorted, normalised payer-name tokens used for the exact match; null when absent or blank.';
comment on column finance.provider_references.failure_reason is
  'Why a deposit reference is failed: a KYC/limit block or a payer-name review reason.';

alter table finance.provider_references
  add constraint provider_references_failure_reason_check
  check (
    failure_reason is null
    or failure_reason in (
      'kyc_upgrade_required',
      'kyc_required',
      'not_configured',
      'payer_name_mismatch',
      'legal_name_missing',
      'payer_name_missing'
    )
  );

alter table finance.provider_references
  add constraint provider_references_failure_status_check
  check (failure_reason is null or status = 'failed');

-- The existing table grant stays update-free. The three new columns are the
-- only additions the posting path may write; status, journal link and timestamp
-- keep their earlier narrow grants.
grant update (payer_name_raw, payer_name_normalized, failure_reason)
  on finance.provider_references to hivorr_api;

-- One financial-exception case per provider reference. The function below finds
-- the case first; this index keeps a concurrent writer from creating a second.
create unique index cases_provider_reference_exception_unique
  on admin.cases (subject_type, subject_id)
  where case_type = 'financial_exception'
    and subject_type = 'provider_reference';

comment on index admin.cases_provider_reference_exception_unique is
  'A provider reference has at most one financial-exception case, so a replay queues one review.';

create function finance.queue_deposit_review(
  p_provider_reference_id uuid,
  p_reason text,
  p_raw_payer_name text,
  p_normalized_payer_name text,
  p_normalized_legal_name text
)
returns table (
  case_id uuid,
  case_reference text,
  created boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_account_id uuid := platform.current_account_id();
  v_reference record;
  v_case_id uuid;
  v_case_reference text;
  v_created boolean := false;
begin
  if p_provider_reference_id is null then
    raise exception 'deposit_review_reference_required' using errcode = '22023';
  end if;

  if p_reason is null
     or p_reason not in ('payer_name_mismatch', 'legal_name_missing', 'payer_name_missing') then
    raise exception 'deposit_review_reason_invalid: %', coalesce(p_reason, 'null')
      using errcode = '22023';
  end if;

  select pr.id, pr.account_id, pr.provider, pr.provider_reference, pr.direction,
         pr.status, pr.failure_reason
    into v_reference
    from finance.provider_references pr
   where pr.id = p_provider_reference_id
   for update;

  if v_reference.id is null then
    raise exception 'deposit_review_reference_not_found' using errcode = 'P0002';
  end if;

  if v_account_id is null or v_account_id <> v_reference.account_id then
    raise exception 'deposit_review_reference_not_found' using errcode = 'P0002';
  end if;

  if v_reference.direction <> 'deposit'
     or v_reference.status in ('posted', 'reversed') then
    raise exception 'deposit_review_reference_not_reviewable' using errcode = '23514';
  end if;

  if v_reference.failure_reason is not null
     and v_reference.failure_reason <> p_reason then
    raise exception 'deposit_review_reason_conflict: %', v_reference.failure_reason
      using errcode = '23514';
  end if;

  update finance.provider_references pr
     set status = 'failed',
         failure_reason = p_reason,
         payer_name_raw = coalesce(pr.payer_name_raw, p_raw_payer_name),
         payer_name_normalized = coalesce(pr.payer_name_normalized, p_normalized_payer_name),
         updated_at = now()
   where pr.id = p_provider_reference_id;

  select c.id, c.reference
    into v_case_id, v_case_reference
    from admin.cases c
   where c.case_type = 'financial_exception'
     and c.subject_type = 'provider_reference'
     and c.subject_id = p_provider_reference_id::text
   limit 1;

  if v_case_id is null then
    v_case_id := platform.uuidv7();
    v_case_reference := 'CASE-' || upper(substr(replace(platform.uuidv7()::text, '-', ''), 24, 9));

    insert into admin.cases
      (id, reference, case_type, category, title, description, source, priority,
       severity, sensitivity, status, subject_type, subject_id, queue_key, created_by)
    values
      (v_case_id, v_case_reference, 'financial_exception', 'deposit_payer_name_review',
       'Deposit payer-name manual review',
       'A provider deposit could not be matched to the account legal name and was not credited.',
       'provider_event', 'high', 'high', 'sensitive', 'OPEN',
       'provider_reference', p_provider_reference_id::text,
       'finance.deposit_review', null);

    insert into admin.case_events
      (case_id, event_type, actor_user_id, summary, detail)
    values
      (v_case_id, 'created', null,
       'Deposit queued for manual payer-name review',
       jsonb_build_object(
         'reason', p_reason,
         'provider', v_reference.provider,
         'provider_reference', v_reference.provider_reference,
         'provider_reference_id', v_reference.id,
         'payer_name_raw', p_raw_payer_name,
         'payer_name_normalized', p_normalized_payer_name,
         'legal_name_normalized', p_normalized_legal_name
       ));

    insert into admin.case_links (case_id, entity_type, entity_id, link_role)
    values
      (v_case_id, 'provider_reference', v_reference.id::text, 'subject'),
      (v_case_id, 'account', v_reference.account_id::text, 'payer_account');

    v_created := true;
  end if;

  return query select v_case_id, v_case_reference, v_created;
end;
$$;

comment on function finance.queue_deposit_review(uuid, text, text, text, text) is
  'Fails one deposit reference for manual payer-name review and returns the single financial-exception case for it. A replay returns the same case with created=false.';

revoke all on function finance.queue_deposit_review(uuid, text, text, text, text) from public;
grant execute on function finance.queue_deposit_review(uuid, text, text, text, text) to hivorr_api;
