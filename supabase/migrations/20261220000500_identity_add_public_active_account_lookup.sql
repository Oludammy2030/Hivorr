-- Public identity eligibility lookup for deterministic discovery (EP-03-013).
--
-- Discovery must exclude candidates whose owning account is suspended or
-- closed. `identity.accounts` is protected by FORCE ROW LEVEL SECURITY scoped
-- to the caller's own account, so the service layer cannot read candidate
-- account status directly. This narrow security-definer read-model function
-- returns only the active account ids from the supplied candidate set; it
-- never exposes statuses, legal names or other account fields.
--
-- It lives in the owning identity module schema (not an exposed Data API
-- schema), pins an empty search_path, revokes PUBLIC execute and grants execute
-- only to the application roles that read discovery data.

set local lock_timeout = '5s';

create policy accounts_definer_select on identity.accounts
  for select to hivorr_migrator, postgres using (true);

create function identity.public_active_account_ids(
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
  select a.id as account_id
    from identity.accounts a
   where a.id = any(p_account_ids)
     and a.status = 'active'
$$;

comment on function identity.public_active_account_ids(uuid[]) is
  'Discovery eligibility input: returns only the active account ids from the supplied candidate set; no status or account details are exposed.';

revoke all on function identity.public_active_account_ids(uuid[]) from public;
grant execute on function identity.public_active_account_ids(uuid[])
  to hivorr_api, hivorr_readonly;
