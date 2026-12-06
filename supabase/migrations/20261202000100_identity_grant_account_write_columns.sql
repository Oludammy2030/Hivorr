-- Column-scoped writes and the audited hold path (EP-02-014 DB gates).
--
-- Found by the tier-gate integration suite: `hivorr_api` held a table-wide
-- UPDATE and INSERT grant on identity.accounts, and the RLS policies are
-- row-level only. A session could therefore write its own account row
-- directly — `update identity.accounts set kyc_tier = 'tier_3'` succeeded
-- with no verifier permission and no audit row, an insert naming `kyc_tier`
-- planted a tier_3 account outright, and `set financial_hold_reason = null`
-- lifted the KYC-upgrade hold a verifier was supposed to clear. RLS cannot
-- be column-aware and a column grant cannot tell "set the hold" from
-- "clear the hold", so the application role now has no direct account-row
-- UPDATE at all.
--
-- The application keeps exactly one direct write: the registration insert,
-- which names only `id`. Everything else moves behind SECURITY DEFINER
-- functions that check the actor or can only tighten:
--   * `identity.set_kyc_tier` — permission-checked, audited by the caller,
--     clears the hold only when the tier actually changes;
--   * `identity.set_kyc_upgrade_hold` — sets the KYC-upgrade hold, refuses
--     to touch a row that already holds one, has no way to clear.
--
-- Proven by tests/tier-gates-integration.test.ts, which runs these writes
-- as `hivorr_api` (via `set local role`) before and after this change.

set local lock_timeout = '5s';

revoke insert, update on identity.accounts from hivorr_api;

grant insert (id) on identity.accounts to hivorr_api;

create or replace function identity.set_kyc_upgrade_hold(
  p_account_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update identity.accounts
     set financial_hold_reason = 'kyc_upgrade_required',
         financial_hold_at = now(),
         updated_at = now()
   where id = p_account_id
     and financial_hold_reason is null;
end;
$$;

revoke all on function identity.set_kyc_upgrade_hold(uuid) from public;
grant execute on function identity.set_kyc_upgrade_hold(uuid) to hivorr_api;
