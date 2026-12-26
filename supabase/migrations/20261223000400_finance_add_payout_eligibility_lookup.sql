-- Public verified-payout-destination lookup for deterministic dispatch
-- (EP-04-020, D-04-02/TG-03).
--
-- Candidate evaluation needs to know which supplied accounts have a verified
-- bound payout destination, without exposing bank details, account numbers,
-- names or ciphertext. finance.payout_accounts is owner-scoped by RLS, so this
-- narrow security-definer read model returns only matching account ids for the
-- supplied candidate set.
--
-- It lives in the owning finance schema, pins an empty search_path, revokes
-- PUBLIC execute and grants execute only to the API role.

set local lock_timeout = '5s';

create function finance.public_verified_payout_account_ids(
  p_account_ids uuid[]
)
returns table (
  account_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct pa.account_id
    from finance.payout_accounts pa
   where pa.account_id = any(p_account_ids)
     and pa.status = 'verified'
   order by pa.account_id
$$;

comment on function finance.public_verified_payout_account_ids(uuid[]) is
  'Dispatch/acceptance eligibility input: returns only account ids from the supplied set that have at least one verified bound payout destination; no payout details.';

revoke all on function finance.public_verified_payout_account_ids(uuid[]) from public;
grant execute on function finance.public_verified_payout_account_ids(uuid[])
  to hivorr_api;
