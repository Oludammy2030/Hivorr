-- G4-009 Wave B (EP-03 M-02): release-time and discovery eligibility must
-- reject accounts/users that are suspended or closed.
--
-- Forward-only replacement of profile.public_account_service_eligibility with
-- the same signature/return columns. The flags now require an active account
-- and at least one active user on that account in addition to the activity and
-- verification checks. Evaluation relies on the existing definer select
-- policies on identity.accounts and identity.users (accounts_definer_select
-- and users_definer_select) so the owning definer can read status without
-- exposing user rows.

set local lock_timeout = '5s';

create or replace function profile.public_account_service_eligibility(
  p_account_ids uuid[]
)
returns table (
  account_id uuid,
  offer_active boolean,
  hire_active boolean,
  identity_approved boolean,
  trade_approved boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.account_id,
         (
           a.account_active
           and a.has_active_user
           and exists (
             select 1
               from profile.activity_activations aa
              where aa.account_id = a.account_id
                and aa.activity_id = 'services.offer'
                and aa.state = 'ACTIVE'
           )
         ) as offer_active,
         (
           a.account_active
           and a.has_active_user
           and exists (
             select 1
               from profile.activity_activations ah
              where ah.account_id = a.account_id
                and ah.activity_id = 'services.hire'
                and ah.state = 'ACTIVE'
           )
         ) as hire_active,
         (
           a.account_active
           and a.has_active_user
           and exists (
             select 1
               from profile.verification_cases vi
              where vi.account_id = a.account_id
                and vi.lane = 'identity'
                and vi.state = 'APPROVED'
           )
         ) as identity_approved,
         (
           a.account_active
           and a.has_active_user
           and exists (
             select 1
               from profile.verification_cases vt
              where vt.account_id = a.account_id
                and vt.lane = 'trade'
                and vt.state = 'APPROVED'
           )
         ) as trade_approved
    from (
      select ids.account_id,
             exists (
               select 1
                 from identity.accounts acc
                where acc.id = ids.account_id
                  and acc.status = 'active'
             ) as account_active,
             exists (
               select 1
                 from identity.users usr
                where usr.account_id = ids.account_id
                  and usr.status = 'active'
             ) as has_active_user
        from unnest(p_account_ids) as ids(account_id)
    ) a
$$;

comment on function profile.public_account_service_eligibility(uuid[]) is
  'Discovery/release eligibility inputs: active services.offer/services.hire activity flags and approved identity/trade lane flags for supplied candidate accounts, false when the account is suspended/closed or has no active user; boolean flags only.';

revoke all on function profile.public_account_service_eligibility(uuid[]) from public;
grant execute on function profile.public_account_service_eligibility(uuid[])
  to hivorr_api, hivorr_readonly, hivorr_worker;
