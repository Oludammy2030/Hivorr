# G4-001 — Runtime Database Role RLS Remediation Runbook (Option A)

| Field | Value |
|---|---|
| **Runbook** | `documents/Engineering-Execution/G4-001-RUNTIME-RLS-REMEDIATION-RUNBOOK.md` |
| **Task** | `G4-001` — Runtime database role RLS remediation (Option A) |
| **Status** | **Executed on staging 2026-12-26 — provisioning migration, direct probes, worker separation and recovery rehearsal complete; focused specialist re-review/founder confirmation pending** |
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

Use the reviewed, idempotent, password-free migration
`supabase/migrations/20261226000500_roles_create_constrained_logins.sql` through the normal migrator
path. It creates/converges `hivorr_api_login` and `hivorr_worker_login` with
`LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION` and grants only
`hivorr_api → hivorr_api_login` and `hivorr_worker → hivorr_worker_login`. Passwords are never in
migration/repository files.

The migration uses a transaction-scoped advisory lock and only rewrites role attributes when they
do not already match, so concurrent test/database replays and existing staging roles converge
without race failures. The normal CI `database migrations` job applies it from an empty database,
verifies idempotency, and asserts the attributes, memberships and inherited privileges.

Set each login password only through the provider/protected secret-manager channel after the
migration. Do not grant superuser/`BYPASSRLS`/`CREATEDB`/`CREATEROLE`/object ownership, and do not
grant membership in migrator/admin/privileged roles.

- Verify membership model: `INHERIT` is required so the login receives the existing group role's
  grants without `SET ROLE`; the direct probes (§5.1) check that `SET ROLE` to other roles is denied.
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

## 6. Recovery and rollback procedure

Rollback is required on any unexpected failure (API/worker startup, auth/RLS denial of legitimate
flows, worker/outbox/scan failure, security regression) or if verification cannot complete inside
the window.

### 6.1 Credential recovery / rotation (verified on staging 2026-12-26)

Use when a constrained runtime credential is compromised, lost, or needs recovery; this is the
approved rollback/recovery path and never restores a `BYPASSRLS` runtime role.

1. Stop further changes and record failure evidence (sanitized).
2. Connect with the staging admin/migrator credential held in the approved vault/GitHub secret
   (`MIGRATOR_DATABASE_URL`, Session Pooler URL; `postgres` break-glass role). Never place the
   password or URL in shell history, logs, repository or chat. Generate new strong random passwords
   for `hivorr_api_login` and `hivorr_worker_login` inside the secure environment.
3. Rotate via the approved admin path:
   ```sql
   alter role hivorr_api_login password '<generated-in-secure-tool>';
   alter role hivorr_worker_login password '<generated-in-secure-tool>';
   ```
   Never print or echo the password or resulting connection string.
4. Update staging environment secrets through the approved GitHub environment path:
   `DATABASE_URL` = API login URL (`hivorr_api_login.<staging-project-ref>` on Session Pooler),
   `WORKER_DATABASE_URL` = worker login URL (`hivorr_worker_login.<staging-project-ref>` on Session
   Pooler). Do not place `MIGRATOR_DATABASE_URL` on Fly and do not inject the API URL into the
   worker.
5. Trigger the normal staging deployment workflow so API/worker restart with the new secrets and
   staging migrations re-verify. Do not hand-edit machines.
6. Verify `/api/v1/health/ready` (`ready`, `configuration: ok`, `database: ok`, expected release
   SHA), deploy smoke/worker start and worker reconciliation; verify actual `current_user` and
   `rolbypassrls=false` using the sanitized probes.
7. If the exchange happens through the Supabase Session Pooler, allow a short propagation window
   and verify through the deployment/health path: in the 2026-12-26 rehearsal, the immediate
   in-script connection after `ALTER ROLE` failed with `password authentication failed`, while the
   subsequent staging deployment (`51995295427`) with the same rotated secrets succeeded (API
   health ready/database ok, worker started). Do not roll back the rotation on that transient
   symptom; retry verification or deploy.
8. Record rotation time, reason, secret-name update timestamps only, deployment run/digest,
   restored health and role checks.

### 6.2 Role disablement (if a login role must be disabled)

1. After replacing the runtime credential or during containment, `alter role <login> nologin` (or
   remove its password through the provider path) via the admin credential; terminate active
   sessions for that role if needed.
2. Confirm no runtime secret points at the disabled login, then deploy the replacement through the
   normal staging path.
3. Do **not** re-enable `BYPASSRLS` silently as a rollback shortcut. If returning to a prior
   bypassing credential, record that `G4-001` remains open/partial and investigate before retry;
   any compensating-control path requires explicit founder decision.

### 6.3 Verified rehearsal record

- Rehearsal rotation was executed through a temporary, unmerged workflow (PR #389, run
  `51995110267`): it connected as `postgres`, rotated both login passwords, and updated staging
  GitHub secrets `DATABASE_URL` (timestamp `2026-12-26T19:11:40Z`) and `WORKER_DATABASE_URL`
  (`19:11:41Z`). The workflow's immediate self-verification connection failed with
  `password authentication failed for user "hivorr_api_login"`.
- A subsequent normal staging deployment run `51995295427` on release `187c11ad…` using those
  updated secrets succeeded (migration plan/apply/history, deploy API/worker, smoke), and health
  reported ready/config/database ok; this confirmed the rotated credentials and recovery path work.
- Temporary rehearsal workflow PR #389 was closed without merge, its branch deleted, repository
  secret `G4_SECRET_WRITER` deleted, and helper files/in-container scripts removed (see execution
  record cleanup attestation). No `BYPASSRLS` runtime role was restored.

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

## 8. Execution checklist

- [x] Confirm exact staging runtime role names (`hivorr_api_login`, `hivorr_worker_login`) and
      distinct API/worker credentials.
- [x] Confirm constrained login role naming and membership/inheritance (`LOGIN INHERIT`,
      `NOBYPASSRLS`, single group membership).
- [x] Confirm role/secret owner, staging window and rollback/break-glass custody.
- [x] Confirm no missing grant requires a schema migration; reviewed role-provisioning migration
      `20261226000500_roles_create_constrained_logins.sql` applied via staging deployment.
- [x] Obtain execution go-ahead and complete direct probes, worker separation and credential
      recovery rehearsal.
- [x] Final combined staging E2E on the post-remediation digest `28f583b…` (233 PASS / 0 FAIL).
- [ ] Focused specialist re-review and founder completion confirmation before marking `G4-001`
      closed / updating `C19`.
