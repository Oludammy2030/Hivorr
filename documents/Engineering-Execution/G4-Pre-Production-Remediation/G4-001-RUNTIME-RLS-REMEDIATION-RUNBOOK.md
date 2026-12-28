# G4-001 — Runtime Database Role RLS Remediation Runbook (Option A)

| Field | Value |
|---|---|
| **Runbook** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-001-RUNTIME-RLS-REMEDIATION-RUNBOOK.md` |
| **Task** | `G4-001` — Runtime database role RLS remediation (Option A) |
| **Status** | **Executed on staging 2026-12-26 (provisioning migration, direct probes, worker separation, recovery rehearsal, final combined E2E) and 2026-12-27 (review-condition remediation, round-2 guard/TLS hardening, final TLS-verified probes) — focused specialist re-review complete (no BLOCKING/CRITICAL/HIGH; 2 PASS, 4 PASS WITH CONDITIONS); founder written instruction `approve` 2026-12-27 closed `G4-001` and updated `C19` to Met; recorded follow-ups tracked before production/G4** |
| **Scope** | Staging runtime Postgres login roles and runtime connection secret path; no production change |
| **Prepared** | 2026-12-26 |
| **Executed** | 2026-12-26 (implementation/verification); 2026-12-27 (review-condition remediation, round-2 hardening and final probes on `8a26e10…`) — see `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-001-RUNTIME-RLS-REMEDIATION-EXECUTION.md` |
| **Owner** | Architect (role design) + DevOps/platform (secret/deploy window) + Founder (go-ahead) |
| **Related** | `G4-001-RUNTIME-RLS-REMEDIATION-TASK.md`; `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md`; `STAGING_PROVISIONING.md` §5.1; `BACKEND_ENVIRONMENT_SETUP.md`; `SECRET_MANAGEMENT.md` |

> **Safety and authority.** Do not execute this runbook until the founder/architect have confirmed
> the **execution go-ahead, credential/role owner and staging window**. Never print, paste, log or
> commit connection strings, passwords, tokens or full role-secret values. Use only the staging
> environment (`hivorr-staging-api`, `hivorr-staging-worker`, staging GitHub environment); never
> run these steps against production. This runbook never re-enables `BYPASSRLS` or weakens RLS.

---

## 1. Target state

- Staging **API** PostgreSQL runtime connection authenticates as a constrained login role
  (`hivorr_api_login`, verified on staging) that:
  - has `LOGIN`, `INHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION` and
    **`NOBYPASSRLS`**. The verified staging roles use **`LOGIN INHERIT ... NOBYPASSRLS`**;
    `INHERIT` is required so the login receives the existing `hivorr_api` group-role grants
    without `SET ROLE`. Direct probes verify `SET ROLE` to `hivorr_migrator`, `hivorr_breakglass`
    and other group roles is denied `42501`. Do not change the verified model to `NOINHERIT`
    without re-review;
  - is a member **only** of the existing `hivorr_api` group role (exact single membership,
    verified by tests and direct probes). Supabase's platform also records an admin-only reverse
    membership for `postgres` (`admin_option=true`, `inherit_option=false`, `set_option=false`);
    the probes verify no role can inherit or `SET ROLE` to the runtime login and that reverse
    memberships are limited to that platform `postgres` admin grant;
  - does **not** own application tables/sequences/functions and cannot run DDL.
- Staging **worker** runtime connection authenticates as the constrained `hivorr_worker_login`
  login role with the same `LOGIN INHERIT ... NOBYPASSRLS` attributes, membership only in
  `hivorr_worker`, worker-only grants, and no ownership/DDL. If the worker uses a distinct
  credential it must not receive the API login URL.
- Migration/DDL remains exclusively on the separate migrator credential; runtime secrets never
  receive `MIGRATOR_DATABASE_URL`.
- PostgreSQL RLS is enforced on the actual runtime connection, with existing policies/grants and
  safe service-layer filters as intended.

## 2. Preconditions and approvals

All preconditions below were confirmed for the 2026-12-26 staging execution (see execution record).

- [x] `G4-001` Option A direction approved (recorded 2026-12-26).
- [x] Execution go-ahead, staging window, role/credential owner and rollback contact confirmed
      (2026-12-26).
- [x] Current staging release SHA recorded and health verified before window.
- [x] Secret values available only in approved secret store/manager; no secrets in shell history
      or temporary files.
- [x] Rollback secret values/credential path identified and secured before changing anything.
- [x] Active staging worker understood (scaled 0/1) and scanner state known if E2E will run.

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
-- memberships (record options so the platform postgres admin-only grant is distinguishable)
select r.rolname as role, m.rolname as member_of,
       am.admin_option, am.inherit_option, am.set_option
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

**Applied migration is immutable; membership drift handling.** Never edit
`20261226000500_roles_create_constrained_logins.sql` (or any other applied migration) once it has
been applied — migration history/checksums would no longer match. The migration converges role
attributes and the intended membership only; it does not purge unrelated memberships that may
later drift in. Exact membership drift is detected by `scripts/test-db-migrations.mjs` (asserts the
complete `pg_auth_members` edge set touching `hivorr_%`, allowing only the two constrained login
grants plus the harness's deliberate `hivorr_api→postgres` SET fixture edge; any other edge or
reverse membership into a login role fails) and by the direct probes (single expected group
membership; no role can inherit/`SET ROLE` to the runtime login; reverse memberships limited to the
platform `postgres` admin-only grant). Remediate drift only through the approved admin/migrator
path by revoking the unintended role (`REVOKE <role> FROM <login>`; see §6.2), then re-run
tests/probes. Never re-edit the applied migration or grant compensating extra roles.

Set each login password only through the provider/protected secret-manager channel after the
migration. Do not grant superuser/`BYPASSRLS`/`CREATEDB`/`CREATEROLE`/object ownership, and do not
grant membership in migrator/admin/privileged roles.

- Verify membership model: `INHERIT` is required so the login receives the existing group role's
  grants without `SET ROLE`; the direct probes (§5.1) check that `SET ROLE` to other roles is denied.
- If preflight finds missing grants for existing policies or `hivorr_api` role itself, stop and
  scope a reviewed migration; do not silently broaden permissions.

### 4.2 Verify role attributes/membership before secret switch

Re-run §3.1/§3.2 for the new login role and confirm:
- `rolsuper=false`, `rolbypassrls=false`, `rolcreatedb=false`, `rolcreaterole=false`,
  `rolreplication=false`;
- not owner of application objects;
- membership/grants limited to the intended API/worker group role: `pg_auth_members` for each
  login contains exactly the one expected group role (no unrelated role memberships; checked by
  `pnpm test:db` and the direct probes). The platform's admin-only `postgres` reverse membership
  (`admin_option=true`, `inherit_option=false`, `set_option=false`) is expected to be the only
  reverse edge; any role able to inherit or `SET ROLE` to a runtime login, or any other reverse
  membership, is drift. Revoke unintended memberships through the admin path (§6.2);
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
   - `WORKER_DATABASE_URL` = constrained worker login connection string (distinct credential);
   - Supabase Session Pooler URLs must be tenant-qualified, strict URLs: `postgres://` or
     `postgresql://` only, host `*.pooler.supabase.com`, port `5432`, username exactly
     `<role>.<project-ref>` (staging: `hivorr_api_login.hkswhaltyqfqkgswukfs` /
     `hivorr_worker_login.hkswhaltyqfqkgswukfs`), and **no query string, fragment, whitespace or
     invalid escapes**. `pg` would otherwise let query parameters (`?user=postgres`, `?host=`,
     `?password=`, `?sslmode=`) override the parsed authority; the shared guard
     (`scripts/lib/database-role-guard.mjs`) refuses any of these;
   - Do not change `MIGRATOR_DATABASE_URL` to runtime credentials; do not place migrator URL on Fly.
   - The normal staging deploy preflight runs `node scripts/verify-backend-target.mjs` and then
     `node scripts/verify-worker-database-role.mjs` and `node scripts/verify-api-database-role.mjs`
     (with `HIVORR_ENV`, `BACKEND_ENVIRONMENT`, `SUPABASE_PROJECT_REF`,
     `EXPECTED_SUPABASE_PROJECT_REF` supplied) before staging runtime secrets are set. Both role
     guards use the strict shared guard, refuse anything other than the exact
     `<role>.<project-ref>` pooler URL (and the workflow refuses identical API/worker URLs), and
     print only the parsed host and role.
4. Trigger the approved staging deployment/secret rollout via the existing staging workflow or
   founder-approved operational procedure. Do not edit machines by hand outside the approved path.
   Ensure API/worker restart and verify release SHA/health.
5. Verify actual runtime identity using the approved connection check (with runtime secret in
   environment only, not command line):
   - `pnpm db:check --expect-role <constrained-login-role>` or equivalent sanitized query on
     `current_user`, confirming `rolbypassrls=false` and constrained attributes.

### 5.1 Verification suite on exact post-change digest

Run and record actual output/exit status:

- PostgreSQL probes: `pnpm test:db` (includes the seven-role schema/attribute assertions and the
  complete `pg_auth_members` membership check for both login roles; any extra membership fails).
- Integration suites relevant to auth/RLS: `pnpm test:integration:ep04` (and any other database
  suites affected by runtime role change, as determined by diff/architecture review).
- If any migration/test script changed: `pnpm lint:migrations`, targeted tests, `pnpm typecheck`,
  `pnpm lint`, `pnpm format:check`, `pnpm docs:check`, `pnpm security:secrets`, link audits.
- Pre-deploy role guards: `node scripts/verify-backend-target.mjs`,
  `node scripts/verify-api-database-role.mjs` and `node scripts/verify-worker-database-role.mjs`
  accept only the exact tenant-qualified constrained login pooler URL for the expected project
  (no query/fragment/whitespace) and report only parsed host/role (never password or full URL).
  Targeted regression tests: `tests/api-role-check.test.ts`, `tests/worker-role-check.test.ts`,
  `tests/probe-connection.test.ts`, `tests/ci-pipeline.test.ts`.
- Staging runtime checks:
  - `/api/v1/health/live` and `/api/v1/health/ready` return expected `ready`, `environment:
    staging`, `configuration: ok`, `database: ok`, expected `releaseSha`;
  - worker scan/outbox health (scale worker 1 only for scan verification if needed, then idle 0);
  - direct SQL RLS probes under the actual constrained login connection (not only `SET ROLE
    hivorr_api`) proving outsider/policy denials and owner/participant allows.
    `scripts/verify-g4-001-rls.mjs` builds its client through `scripts/lib/probe-connection.mjs`
    (explicit config, no `connectionString`, query/fragment overrides refused) with
    `rejectUnauthorized: true` and optional `DATABASE_SSL_CA`. On a Supabase Session Pooler the
    client TLS terminates at the pooler while the backend `pg_stat_ssl` describes the
    pooler→Postgres link and reports `ssl=false`; `evaluateProbeTls` therefore derives
    `tls.certificateVerification` from effective `ConnectionParameters.ssl.rejectUnauthorized ===
    true` plus the observed client `TLSSocket` (`encrypted`, `authorized`, `protocol`, `cipher`)
    and records backend `pg_stat_ssl` separately (`tls.observed.client`/`tls.observed.backend`).
    The probe also records `reverseMemberships` and asserts no role can inherit/`SET ROLE` to the
    runtime login and reverse memberships are limited to the platform `postgres` admin-only grant
    (`admin_option=true`, `inherit_option=false`, `set_option=false`). Where staging lacks
    configured `DATABASE_SSL_CA` (current residual `F-08`), supply the public Supabase Root 2021 CA
    via `DATABASE_SSL_CA` for the probe window only and remove it afterwards; never cite
    `rejectUnauthorized: false` or backend `pg_stat_ssl` as acceptance evidence. Final counts on
    staging HEAD `8a26e10…`: API 26 PASS / 0 FAIL, worker 18 PASS / 0 FAIL;
  - synthetic staging E2E **with no concurrent staging deployment, merge or worker-scale change
    during the run window**: raise the worker for scan checks, bind the exact 40-hex release SHA
    via `--expect-release-sha <40-hex>`, verify `/api/v1/health/ready` reports the same
    `releaseSha` before and after the run, and discard/rerun if staging advances mid-run (as
    happened with run16). Verify non-party/non-participant deny checks and core Buy/Errand flows;
    return worker to idle 0;
  - privileged fixture seeding (`scripts/e2e-ep04-seed.mjs`) cannot run as the constrained runtime
    roles; it uses the staging `MIGRATOR_DATABASE_URL` only in the temporary workflow/runner
    environment (never injected into Fly runtime). Formalizing/approving this privileged
    fixture-seeding procedure is a recorded follow-up, not a reason to weaken runtime roles;
  - retain sanitized seed output (the 8 PASS/0 FAIL lines plus `e2e-ep04-seed: OK`) with its
    workflow run provenance and SHA-256 alongside the E2E JSON/log artifacts.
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
3. Rotate via the approved admin path (through `MIGRATOR_DATABASE_URL`; the staging pooler admin
   username is tenant-qualified, e.g. `postgres.<staging-project-ref>` — never print it with its
   password):
   ```sql
   alter role hivorr_api_login password '<generated-in-secure-tool>';
   alter role hivorr_worker_login password '<generated-in-secure-tool>';
   ```
   Never print or echo the password or resulting connection string.
4. Update staging environment secrets through the approved GitHub environment path:
   `DATABASE_URL` = API login URL (`hivorr_api_login.<staging-project-ref>` on Session Pooler),
   `WORKER_DATABASE_URL` = worker login URL (`hivorr_worker_login.<staging-project-ref>` on Session
   Pooler). Supabase Session Pooler usernames **must** use the tenant-qualified
   `<role>.<project-ref>` form; a bare role username is refused. Do not place `MIGRATOR_DATABASE_URL`
   on Fly and do not inject the API URL into the worker.
5. Trigger the normal staging deployment workflow so API/worker restart with the new secrets and
   staging migrations re-verify. Do not hand-edit machines.
6. Verify `/api/v1/health/ready` (`ready`, `configuration: ok`, `database: ok`, expected release
   SHA), deploy smoke/worker start and worker reconciliation; verify actual `current_user` and
   `rolbypassrls=false` using the sanitized probes.
7. If immediate post-rotation verification fails with `password authentication failed`, the exact
   cause is **unproven** — do not attribute it definitively to Session Pooler propagation. Possible
   causes include a pooler propagation delay, a stale pooled backend session, or a username format
   issue. Diagnostic before any further rotation:
   - confirm the runtime URL username is tenant-qualified `<role>.<staging-project-ref>` using the
     preflight guards (`node scripts/verify-api-database-role.mjs`,
     `node scripts/verify-worker-database-role.mjs`) or `pnpm db:check --expect-role <role>`
     (these print only parsed host/role, never password or URL);
   - re-trigger the normal staging deployment/health verification and allow a short retry window.
   In the 2026-12-26 rehearsal, the immediate in-script connection after `ALTER ROLE` failed with
   `password authentication failed for user "hivorr_api_login"`, while the subsequent normal
   staging deployment (`51995295427`) with the same rotated secrets succeeded (API health
   ready/database ok, worker started). **Do not roll back the rotation on that transient auth
   symptom and never restore a `BYPASSRLS` runtime role; retry verification/deploy first.** Only
   rotate again if the retry still fails after the username diagnostic.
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
4. **Membership drift containment:** if a runtime login gains an unintended role membership, or a
   role gains inherit/`SET ROLE` access to a runtime login (reverse membership beyond the
   platform's admin-only `postgres` grant), revoke it through the approved admin path
   (`REVOKE <unexpected-role> FROM <login>` / `REVOKE <login> FROM <member>`) and record the
   changed role names (no secrets). Do not edit the applied provisioning migration and do not grant
   compensating roles; re-run `pnpm test:db` and the direct probes to confirm the single expected
   membership and reverse-membership limits.

### 6.3 Verified rehearsal record

- Rehearsal rotation was executed through a temporary, unmerged workflow (PR #389, run
  `51995110267`): it connected as the staging pooler admin, rotated both login passwords, and
  updated staging GitHub secrets `DATABASE_URL` (timestamp `2026-12-26T19:11:40Z`) and
  `WORKER_DATABASE_URL` (`19:11:41Z`). The workflow's immediate self-verification connection failed
  with `password authentication failed for user "hivorr_api_login"`; the exact cause is unproven
  (Session Pooler propagation delay, stale pooled backend session, or username format were not
  distinguished).
- A subsequent normal staging deployment run `51995295427` on release `187c11ad…` using those
  updated secrets succeeded (migration plan/apply/history, deploy API/worker, smoke), and health
  reported ready/config/database ok; this confirmed the rotated credentials and recovery path work.
  It supports the §6.1 rule: diagnose the tenant-qualified username and retry the normal deploy
  before treating a transient auth symptom as rollback; never restore `BYPASSRLS`.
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
  confirmation. That confirmation was recorded 2026-12-27 (founder written instruction `approve`):
  `G4-001` is `CLOSED — VERIFIED`, `C19` is **Met** (current EP-04 tally 23 Met / 1 Partial
  (`C18`) / 0 N/A / 0 Unmet; `EP-04-G5-CLOSURE.md` §9), and recorded follow-ups remain tracked
  before production/G4. Do not claim production/G4/secure/compliant status or open EP-05.

## 8. Execution checklist

- [x] Confirm exact staging runtime role names (`hivorr_api_login`, `hivorr_worker_login`) and
      distinct API/worker credentials.
- [x] Confirm constrained login role naming and membership/inheritance (`LOGIN INHERIT`,
      `NOBYPASSRLS`, single group membership).
- [x] Confirm role/secret owner, staging window and rollback/break-glass custody.
- [x] Confirm no missing grant requires a schema migration; reviewed role-provisioning migration
      `20261226000500_roles_create_constrained_logins.sql` applied via staging deployment
      (applied migration not edited; membership drift handled via tests/probes and admin revoke).
- [x] Obtain execution go-ahead and complete direct probes, worker separation and credential
      recovery rehearsal.
- [x] Final combined staging E2E on the post-remediation digest `28f583b…` (233 PASS / 0 FAIL;
      seed 8 PASS / 0 FAIL; sanitized seed output retained and hashed; no concurrent deployment).
- [x] Review-condition remediation (2026-12-27): API runtime role preflight guard
      (`scripts/verify-api-database-role.mjs`) and deploy wiring, TLS certificate verification in
      `scripts/verify-g4-001-rls.mjs`, full-membership drift assertion in
      `scripts/test-db-migrations.mjs`, tests, TLS-verified direct probes on `28f583b…` (API
      21 PASS / 0 FAIL; worker 13 PASS / 0 FAIL), and corrected runbook/record wording.
- [x] Round-2 hardening (2026-12-27): strict shared role guard
      (`scripts/lib/database-role-guard.mjs`) refusing query/fragment/whitespace and requiring the
      exact `<role>.<project-ref>` pooler URL, `verify-backend-target.mjs` wiring and
      `SUPABASE_PROJECT_REF` in staging preflight (PR #399, merged `451da11…`), explicit probe
      connection config, client-TLS observation/derived verification and reverse-membership
      assertions (PR #401, merged `9319a88…`), `rolreplication=false` and complete membership-edge
      tests; final probes on staging HEAD `8a26e10…` API **26 PASS / 0 FAIL**, worker
      **18 PASS / 0 FAIL**, both TLS client-verified (`TLSv1.3`), worker probe machine destroyed
      and app scaled idle `0`.
- [x] Focused specialist re-review complete on final revision `9319a88…`/`8a26e10…`: no
      BLOCKING/CRITICAL/HIGH; `code-reviewer`/`database-reviewer` PASS; 4 specialists PASS WITH
      CONDITIONS (conditions are founder decisions/recorded follow-ups). Verdicts recorded in
      execution record §7 and task §14.
- [x] Founder completion confirmation (written instruction `approve` 2026-12-27) recorded: `G4-001`
      closed / `CLOSED — VERIFIED`, `C19` **Met**, E2E runtime-equivalence on `28f583b…` accepted
      for G4-001's tooling-only diff, recorded follow-ups tracked before production/G4; no
      production/G4 approval; no EP-05 opening.

Recorded follow-ups (tracked before production/G4; do not weaken runtime roles; not waived):

- [ ] Formalize/approve the privileged fixture-seeding procedure for `e2e-ep04-seed` using staging
      `MIGRATOR_DATABASE_URL` in a temporary runner only (never injected into Fly runtime).
- [ ] Set staging `DATABASE_SSL_CA` (existing residual `F-08`) so staging TLS certificate
      verification can use the configured public CA instead of a probe-time supplied CA.
- [ ] Harden the runtime pool (`server/src/db/pool.ts`) so URL `sslmode`/query parameters cannot
      override the explicit runtime TLS settings.
- [ ] Add equivalent strict runtime role guards/verification to the production deployment workflow
      (current strict guards are wired to the staging workflow only).
- [ ] Refresh E2E and visual evidence for any future G4 candidate digest after the unrelated
      EP-UPD-004 changes landed on staging (`8a26e10…`).
