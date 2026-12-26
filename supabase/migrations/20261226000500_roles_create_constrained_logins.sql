-- Constrained runtime login roles for the API and worker.
--
-- The login roles inherit only the existing least-privilege group roles and
-- can never bypass RLS, create roles/databases, or act as superuser. Passwords
-- are never stored in the repository: the managed provider/secret store sets
-- them through the protected credential path after this migration.
--
-- Idempotent so an existing environment converges on the same attributes
-- without changing passwords or memberships outside the intended group roles.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'hivorr_api_login') then
    create role hivorr_api_login login;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'hivorr_worker_login') then
    create role hivorr_worker_login login;
  end if;
end;
$$;

alter role hivorr_api_login
  login inherit nosuperuser nocreatedb nocreaterole nobypassrls noreplication;
alter role hivorr_worker_login
  login inherit nosuperuser nocreatedb nocreaterole nobypassrls noreplication;

grant hivorr_api to hivorr_api_login;
grant hivorr_worker to hivorr_worker_login;
