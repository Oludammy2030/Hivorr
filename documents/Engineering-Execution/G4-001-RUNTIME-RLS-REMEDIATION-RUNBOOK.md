# G4-001 — Runtime Database Role RLS Remediation Runbook (Option A)

| Field | Value |
|---|---|
| **Runbook** | `documents/Engineering-Execution/G4-001-RUNTIME-RLS-REMEDIATION-RUNBOOK.md` |
| **Task** | `G4-001` — Runtime database role RLS remediation (Option A) |
| **Status** | **Executed on staging 2026-12-26 — evidence pending specialist review/founder confirmation** |
| **Scope** | Staging runtime Postgres login roles and runtime connection secret path; no production change |
| **Prepared** | 2026-12-26 |
| **Executed** | 2026-12-26 — see `documents/Engineering-Execution/G4-001-RUNTIME-RLS-REMEDIATION-EXECUTION.md` |
| **Owner** | Architect (role design) + DevOps/platform (secret/deploy window) + Founder (go-ahead) |
| **Related** | `G4-001-RUNTIME-RLS-REMEDIATION-TASK.md`; `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md`; `STAGING_PROVISIONING.md` §5.1; `BACKEND_ENVIRONMENT_SETUP.md`; `SECRET_MANAGEMENT.md` |

> **Safety and authority.** Do not execute this runbook until the founder/architect have confirmed
> the **execution go-ahead, credential/role owner and staging window**. Never print, paste, log or
> commit connection strings, passwords, tokens or full role-secret values. Use only the staging
> environment (`hivorr-staging-api`, `hivorr-staging-worker`, staging GitHub environment); never
> run these steps against production. This runbook never re-enables `BYPASSRLS` or weakens RLS.

---

## 1. Target state

- Staging **API** PostgreSQL runtime connection authenticates as a constrained login role (candidate
  name `hivorr_api_login`, or the verified staging equivalent) that:
  - has `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOINHERIT` (or explicit safe
    membership configuration) and **`NOBYPASSRLS`**;
  - is a member of the existing `hivorr_api` group role (or receives the exact existing API
    grants directly if membership model differs; decided from preflight evidence);
  - does **not** own application tables/sequences/functions and cannot run DDL.
- Staging **worker** runtime connection (if `WORKER_DATABASE_URL` is distinct and/or the worker has
  its own role) authenticates as a constrained `NOBYPASSRLS` role (candidate
  `hivorr_worker_login` / `hivorr_worker`) with worker-only grants; confirm from preflight.
- Migration/DDL remains exclusively on the separate migrator credential; runtime secrets never
  receive `MIGRATOR_DATABASE_URL`.
- PostgreSQL RLS is enforced on the actual runtime connection, with existing policies/grants and
  safe service-layer filters as intended.

## 2. Preconditions and approvals

- [ ] `G4-001` Option A direction approved (recorded 2026-12-26).
- [ ] Execution go-ahead, staging window, role/credential owner and rollback contact confirmed.
- [ ] Current staging release SHA recorded and health verified before window.
- [ ] Secret values available only in approved secret store/manager; no secrets in shell history
      or temporary files.
- [ ] Rollback secret values/credential path identified and secured before changing anything.
- [ ] Active staging worker understood (scaled 0/1) and scanner state known if E2E will run.

## 3. Read-only preflight audit (no change)

Run through the approved staging operator path using the migrator/admin credential in the secret
store, without echoing connection strings. Save sanitized outputs (no secrets) for evidence.

### 3.1 Inspect actual runtime connection identity and role attributes

Using the current runtime connection (`DATABASE_URL` from staging secret store; never print it):

```sql
select
  current_database() as database,
  current_user as session_runtime_user,
  session_user,
  r.rolname,
  r.rolsuper,
  r.rolbypassrls,
  r.rolcanlogin,
  r.rolcreatedb,
  r.rolcreaterole,
  r.rolinherit
from pg_roles r
where r.rolname in (current_user, session_user);
```

Also run a sanitized role inventory:

```sql
select rolname, rolsuper, rolbypassrls, rolcanlogin, rolcreatedb, rolcreaterole, rolinherit
from pg_roles
where rolname like 'hivorr_%'
order by rolname;
```

Record which role is actually used by the staging API and worker runtime secrets. Do **not** print
`pg_shadow`, passwords or connection URIs.

### 3.2 Inspect memberships, ownership, grants and RLS flags

```sql
-- memberships
select r.rolname as role, m.rolname as member_of
from pg_auth_members am
join pg_roles r on r.oid = am.roleid
join pg_roles m on m.oid = am.member
where m.rolname like 'hivorr_%' or r.rolname like 'hivorr_%'
order by 1, 2;

-- runtime-owned relations/functions (should be none for runtime roles)
select n.nspname, c.relname, c.relkind, pg_get_userbyid(c.relowner) as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where pg_get_userbyid(c.relowner) in ('hivorr_api','hivorr_api_login','hivorr_worker','hivorr_worker_login')
order by 1,2;

-- forced RLS on application tables
select n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r'
  and n.nspname not in ('pg_catalog','information_schema')
  and c.relrowsecurity
order by 1,2;

-- schema usage and representative privileges
select nspname, has_schema_privilege('hivorr_api', nspname, 'USAGE') as api_usage,
       has_schema_privilege('hivorr_worker', nspname, 'USAGE') as worker_usage
from pg_namespace
where nspname in ('platform','identity','profile','finance','admin','market','errands','logistics','messaging','services','private')
order by nspname;

select schemaname, tablename,
       has_table_privilege('hivorr_api', format('%I.%I', schemaname, tablename), 'SELECT') as api_select,
       has_table_privilege('hivorr_api', format('%I.%I', schemaname, tablename), 'INSERT') as api_insert,
       has_table_privilege('hivorr_api', format('%I.%I', schemaname, tablename), 'UPDATE') as api_update,
       has_table_privilege('hivorr_api', format('%I.%I', schemaname, tablename), 'DELETE') as api_delete
from pg_tables
where schemaname in ('platform','identity','profile','finance','admin','market','errands','logistics','messaging','services','private')
order by 1,2;
```

Compare expected grants with existing migrations/probes (do not improvise broad grants). If the
runtime role owns objects or has unexpected privileges, stop and record the finding before making
changes.

### 3.3 Inspect existing login-role candidates

If candidate login roles already exist in staging, inspect them using §3.1/§3.2 queries. If absent,
proceed to step 4.1 only after go-ahead. Record whether existing production-style role names are
already reserved/used in staging.

## 4. Change preparation (no secret values in files/history)

### 4.1 Create/verify constrained role(s)

Perform through the approved managed-Postgres/Supabase role administration path or migrator
credential from the secure secret environment. Example SQL shape (role name/credential supplied
from secret manager; never commit password):

```sql
-- Example shape only; exact role names/membership confirmed from preflight.
create role hivorr_api_login login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant hivorr_api to hivorr_api_login;
-- Worker, only if separate constrained worker role is needed:
-- create role hivorr_worker_login login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
-- grant hivorr_worker to hivorr_worker_login;
```

Security notes:
- Do not grant superuser/`BYPASSRLS`/`CREATEDB`/`CREATEROLE`/object ownership.
- Set the login password only through the provider/secret manager protected channel; never place
  it in a shell command visible to process listings/logs or in repository/evidence. If SQL tooling
  requires a password statement, the credential must be supplied through an approved secure prompt
  and not recorded/replayed.
- Verify membership model: `NOINHERIT` with explicit `SET ROLE` may not suit applications; choose
  the least-privilege configuration validated by tests/privacy boundary. Do not grant membership
  in migrator/admin/privileged roles.
- If existing grants depend on `hivorr_api` membership, verify after creation with §5.1 probes.
- If preflight finds missing grants for existing policies or `hivorr_api` role itself, stop and
  scope a reviewed migration; do not silently broaden permissions.

### 4.2 Verify role attributes/membership before secret switch

Re-run §3.1/§3.2 for the new login role and confirm:
- `rolsuper=false`, `rolbypassrls=false`, `rolcreatedb=false`, `rolcreaterole=false`;
- not owner of application objects;
- membership/grants limited to the intended API/worker group role;
- no public/default privilege surprises (check default privileges in target schemas if granting
  appears unexpectedly broad).

## 5. Staging rollout

1. Record current staging health and recent deployment SHA (no secret):
   `curl.exe -s https://staging.hivorr.com/api/v1/health/ready`.
2. Store prior runtime connection secret values in the approved secure rollback location (never in
   repository/chat/evidence). Confirm current Fly/GitHub secret names match
   `BACKEND_ENVIRONMENT_SETUP.md` / `STAGING_PROVISIONING.md`.
3. Update the **staging** environment secret(s) through the approved GitHub/Fly pipeline path:
   - `DATABASE_URL` = constrained API login connection string (TLS/CA preserved);
   - `WORKER_DATABASE_URL` = constrained worker login connection string if worker uses a distinct
     credential; otherwise verify the shared runtime credential is constrained before proceeding.
   - Do not change `MIGRATOR_DATABASE_URL` to runtime credentials; do not place migrator URL on Fly.
4. Trigger the approved staging deployment/secret rollout via the existing staging workflow or
   founder-approved operational procedure. Do not edit machines by hand outside the approved path.
   Ensure API/worker restart and verify release SHA/health.
5. Verify actual runtime identity using the approved connection check (with runtime secret in
   environment only, not command line):
   - `pnpm db:check --expect-role <constrained-login-role>` or equivalent sanitized query on
     `current_user`, confirming `rolbypassrls=false` and constrained attributes.

### 5.1 Verification suite on exact post-change digest

Run and record actual output/exit status:

- PostgreSQL probes: `pnpm test:db`.
- Integration suites relevant to auth/RLS: `pnpm test:integration:ep04` (and any other database
  suites affected by runtime role change, as determined by diff/architecture review).
- If any migration/test script changed: `pnpm lint:migrations`, targeted tests, `pnpm typecheck`,
  `pnpm lint`, `pnpm format:check`, `pnpm docs:check`, `pnpm security:secrets`, link audits.
- Staging runtime checks:
  - `/api/v1/health/live` and `/api/v1/health/ready` return expected `ready`, `environment:
    staging`, `configuration: ok`, `database: ok`, expected `releaseSha`;
  - worker scan/outbox health (scale worker 1 only for scan verification if needed, then idle 0);
  - synthetic staging E2E with `--expect-release-sha <exact SHA>` and synthetic accounts/test-mode
    data; verify non-party/non-participant deny checks and core Buy/Errand flows;
  - direct SQL RLS probes under actual constrained login connection (not only `SET ROLE
    hivorr_api`) proving outsider/policy denials and owner/participant allows.
- Record exact release SHA, run window/id, pass/fail/note/limit counts and artifact hashes; never
  include raw secrets or real personal data.

## 6. Rollback procedure

Rollback is required on any unexpected failure (API/worker startup, auth/RLS denial of legitimate
flows, worker/outbox/scan failure, security regression) or if verification cannot complete inside
the window.

1. Stop further changes and record failure evidence (sanitized).
2. Restore the prior staging runtime secret value(s) from the secure rollback store through the
   approved pipeline/secret path; redeploy/restart staging to restore the prior working connection.
3. Verify `/api/v1/health/ready` (`ready`, `configuration: ok`, `database: ok`) and run smoke/api
   check; confirm prior role identity.
4. Revoke/disable newly created login role if not in use (`alter role ... nologin`) or disable its
   password/credential through provider path; verify no active sessions/credential remains.
5. Do **not** re-enable `BYPASSRLS` silently as a rollback shortcut. If rollback returns to the
   prior bypassing credential, record that `G4-001` remains open/partial and investigate before
   retry; any compensating-control path requires explicit founder decision.
6. Record rollback time, reason, restored health/digest, role/session checks and follow-up tasks.

## 7. Evidence and closure updates

Record in `G4-001` execution evidence (new execution record or evidence attachment when execution
is authorised) and update G4 register/closure/evidence index:

- Approvals/window/owners; preflight role/attribute/grant/membership outputs (sanitized).
- Role creation/alter actions (no secrets), secret update confirmation (names only), deployment
  run/digest and health.
- Probe/E2E outputs, exact SHA, non-party results, worker/outbox/scan checks, limitations.
- Rollback readiness/execution (if used) and residual state.
- Specialist review verdicts/conditions and founder confirmation.
- `G4-001` may be marked closed/resolved only after evidence + required reviews + explicit founder
  confirmation; `C19` remains Partial until recorded per governing closure rules. Do not relabel
  `C19` Met or claim production/G4/secure/compliant status.

## 8. Open items before execution

- [ ] Confirm exact staging runtime role names and whether API/worker share credentials.
- [ ] Confirm target constrained login role naming and membership/inheritance choice.
- [ ] Confirm role/secret owner, staging window and rollback contact.
- [ ] Confirm whether any missing grant requires a reviewed migration before switch.
- [ ] Obtain execution go-ahead and, if required, advisory consultations; schedule specialist
      post-change reviews.
