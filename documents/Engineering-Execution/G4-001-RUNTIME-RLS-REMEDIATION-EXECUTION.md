# G4-001 — Runtime Database Role RLS Remediation Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-001` — Runtime database role RLS remediation (Option A) |
| **Register item** | `G4-001` / `C19` / `M-10` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-26 |
| **Executed by** | AI implementation agent under founder approvals `approved` (Option A + preparation) and `execute G4-00` (2026-12-26) |
| **Current status** | `REQUIRES_REVIEW` — staging implementation, direct runtime RLS probes, credential rotation and verification complete; initial specialist reviews completed with conditions/FAIL findings; remediation and focused re-review pending; `G4-001`/`C19` not marked closed; no production/G4/EP-05 approval |
| **Final verified staging release** | E2E: `bcf67fe89a889ae1b14534b033f1c07b15775734`; direct probes observed on `829647325d660687aaf22c2bfa86335783c6fe3f` |
| **Final staging E2E** | **233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT** + seed **8 PASS / 0 FAIL** (`runId my4noe3z-jiyq`) |
| **Direct PostgreSQL probes** | API **21 PASS / 0 FAIL** (`2026-12-26T18:24:51.996Z`); worker **13 PASS / 0 FAIL** (`2026-12-26T18:23:18.856Z`) |
| **Production impact** | **None** — staging only; no production credential, role, database, deployment or money movement |

---

## 1. Summary

1. **Preflight (read-only, staging API container):** runtime connection authenticated as `postgres` with `rolbypassrls = true`, `rolcreatedb = true`, `rolcreaterole = true`, and memberships in `hivorr_api`, `hivorr_breakglass`, `hivorr_migrator`, `hivorr_readonly`, `hivorr_worker`. Existing group roles (`hivorr_api`, `hivorr_worker`, etc.) had `rolbypassrls = false`; RLS summary: 134 tables, 128 RLS-enabled, 114 forced; runtime `postgres` owned no relations.
2. **Created constrained staging login roles:** `hivorr_api_login` (member of `hivorr_api`) and `hivorr_worker_login` (member of `hivorr_worker`) with `LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`; both owned no relations. Passwords generated cryptographically inside the staging container and never written to repository, logs or output.
3. **Updated staging secrets via approved GitHub/Fly path:** set staging environment secrets `DATABASE_URL` (new API login URL) and `WORKER_DATABASE_URL` (new worker login URL); deployed through normal staging workflow. Initial worker machine created from stale staged secret env; after confirming Fly secrets deployed and recycling worker scale `0 → 1`, worker env showed the constrained `hivorr_worker_login` URL.
4. **Final verification on `bcf67fe…`:** API runtime `current_user = hivorr_api_login` (`rolbypassrls=false`, non-superuser, non-owner); worker runtime `current_user = hivorr_worker_login` (`rolbypassrls=false`, non-superuser, non-owner); health `ready`, `configuration: ok`, `database: ok`; fresh staging E2E run17 passed **233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT** + seed **8 PASS / 0 FAIL**; worker returned to idle `0`.
5. **Direct PostgreSQL runtime RLS probes (added `scripts/verify-g4-001-rls.mjs`):** executed inside staging containers using actual runtime logins without `SET ROLE`; API **21 PASS / 0 FAIL**, worker **13 PASS / 0 FAIL** (see §3.4). `scripts/test-db-migrations.mjs` updated to accept optional constrained `hivorr_api_login`/`hivorr_worker_login` roles while retaining five NOLOGIN group-role assertions; CI run `51989565555` passed (all checks including `database migrations` job running `pnpm test:db`, migrations apply/verify, identity/tier/governance/EP-04 integration and worker tests; unit/contract/policy 234 files / 2009 passed + 29 contract tests). Changes published in PR #382 (commit `5194348`).
6. **Credential rotation:** founder rotated the staging `postgres` password and updated staging `MIGRATOR_DATABASE_URL` to the Supabase Session Pooler URL; verified by successful staging deployment workflow `51986589740` (migration plan/apply/history/deploy/smoke PASS; health ready/config/database ok).
7. **Still open:** initial specialist reviews completed with conditions/FAIL findings (see §6); remediation of those findings and focused re-review pending; `G4-001`/`C19` remain open/pending (not relabelled fixed or Met); no production/G4 approval; no EP-05 opening; visual baseline not re-run; dual-control control-host outcome remains disclosed E2E limitation.

## 2. Changes and external state

- **Staging Postgres:** created `hivorr_api_login`, `hivorr_worker_login`; set login passwords through secured in-container operation; memberships: `hivorr_api_login → hivorr_api`, `hivorr_worker_login → hivorr_worker`. No schema/table/policy changes. No ownership by new logins.
- **Staging GitHub environment secrets:** `DATABASE_URL` updated; `WORKER_DATABASE_URL` added/updated (staging only); staging `MIGRATOR_DATABASE_URL` updated after founder rotated staging `postgres` password (Session Pooler URL; direct DB host rejected by migration preflight in run `51986098407` before any migration/deploy occurred).
- **Staging Fly apps:** deployed via normal staging workflow with those secrets; API/worker restarted; worker scaled idle `0` after verification.
- **Repository:** this execution record, task/runbook status/evidence updates and register status update on docs branch; direct probe script/test updates and constrained-login role assertions in `scripts/verify-g4-001-rls.mjs` and `scripts/test-db-migrations.mjs` on PR #382 commit `5194348` (no application/schema changes).
- **Staging workflow runs:** `51974555030` (manual deploy under approved secrets; success), `51977778573` (concurrent staging deploy for `bcf67fe…`, automatic; success), `51986098407` (failed at migration preflight due direct DB host in MIGRATOR URL; no migration/deploy changes), `51986589740` (manual deploy under rotated MIGRATOR credential; success), plus final release health at `2026-12-26T17:10:48.964Z`.
- **CI run:** PR #382 CI `51989565555` — all checks passed (database migrations, typecheck, lint/format, unit/contract/policy, visual regression, build, security/secret scan, seeded gates).

## 3. Staging verification evidence

### 3.1 Role identity/attributes (sanitized)

| Runtime | Actual login | attrs | membership | observations |
|---|---|---|---|---|
| API | `hivorr_api_login` | `rolsuper=false`, `rolbypassrls=false`, `rolcanlogin=true`, `rolcreatedb=false`, `rolcreaterole=false`, `rolinherit=true` | `hivorr_api` | API v1 health ready; all API/E2E flows passed under this login |
| Worker | `hivorr_worker_login` | `rolsuper=false`, `rolbypassrls=false`, `rolcanlogin=true`, `rolcreatedb=false`, `rolcreaterole=false`, `rolinherit=true` | `hivorr_worker` | Worker started with `evidenceScan:true`, `reconciliation:true`, `servicesRelease:true`, `autoRelease:true`, `notifications:true`; E2E scans needed CLEAN state and passed |
| Before (historical) | `postgres` | `rolsuper=false`, `rolbypassrls=true`, `rolcreatedb=true`, `rolcreaterole=true` | `hivorr_api`, `hivorr_breakglass`, `hivorr_migrator`, `hivorr_readonly`, `hivorr_worker` | pre-change preflight evidence only |

### 3.2 Final staging E2E (`run17`)

- **Digest:** `bcf67fe89a889ae1b14534b033f1c07b15775734` (`environment: staging`, `status: ready`, `configuration: ok`, `database: ok`, checked `2026-12-26T16:54:40.164Z`)
- **Run window:** `2026-12-26T16:54:37.507Z` → `2026-12-26T17:09:17.528Z`
- **Run id:** `my4noe3z-jiyq`
- **Counts:** 233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT; 46 deny entries; 15 forged-field probes rejected `400 VALIDATION_FAILED`.
- **Buy reconciliation:** order `01a2b348-f0c9-76dd-bb34-7ce94436b41f`, settlement `01a2b349-2142-7d91-a806-cbba455b8afd`: escrowIn/released `20500.0000`, held `0.0000`, refunded `0.0000`, sellerPayout `19000.0000`, riderPayout `400.0000`, platformFee `1100.0000`, `holds: true`.
- **Errand reconciliation:** errand `01a2b34c-937a-7a43-9091-184c455cbf17`, settlement `01a2b34c-fc2c-7b79-ad5f-837d4fe2bbef`: buyerPayment/deliveryFee `500.0000`, riderPayout `400.0000`, platformFee `100.0000`, sellerPayout `0.0000`, `holds: true`.
- **Failure-path evidence:** pre-dispatch refund/cancellation replay, post-assignment dispute-only hold, non-party deny reads/writes, unapproved/tier_0 gates, worker proof scans `CLEAN`, worker dispatch/outbox/notifications all passed under constrained runtime roles.
- **Disclosed limit (1):** control-host dual-control dispute outcome resolution not exercised by app-audience runner; requires control-host credentials and remains covered by repository tests.

### 3.3 Failed/intermediate runs (not hidden)

- **E2E run16 (`artifacts/e2e/ep04-staging-run-16.json`) failed 5 checks** while a concurrent staging deployment advanced staging and scaled the worker to `0` mid-run (proof scan stayed `PENDING`, offers/messages stalled). It was **not** treated as a role failure or pass. A fresh seeded account set (run17) was prepared and the suite was rerun on the stable `bcf67fe…` deploy with worker raised for scanning; run17 passed all 233 checks.
- **Role provisioning intermediate failures (corrected record):** the first role-application script run created both login roles with target attributes/memberships, then failed output verification with `ENOIDENTIFIER` because generated pooler URLs omitted the Supabase tenant suffix. A second idempotent attempt failed at `ALTER ROLE` with `permission denied to alter role`; the archived `g4-001-apply-roles-output.txt` shows that second failure (pre-change identity + failure only) and is **not** proof of successful role creation. A password-reset/verification script then reset login passwords with corrected `<role>.<project-ref>` URLs; final preflights confirm final attributes/memberships. No role attribute was weakened.
- Seed under constrained runtime role could not perform privileged fixture seeding (RLS hid the admin account); manual staging E2E seeding was executed once via a temporary local connection using the pre-change admin runtime credential, before that credential was rotated/removed from staging secrets. The seed script itself was not modified and no runtime secret was written to repo/logs. This confirms future `e2e-ep04-seed` operations need a separately approved privileged/migrator path (follow-up note for test harness operations).

### 3.4 Direct PostgreSQL runtime RLS probes

Script: `scripts/verify-g4-001-rls.mjs` (PR #382 commit `5194348`). Executed inside the running staging API/worker containers using their actual constrained login connections (`hivorr_api_login` / `hivorr_worker_login`), without `SET ROLE`; all probe writes occurred inside rolled-back transactions. Observed staging health before API probe at `18:24:09Z` reported release `829647325d660687aaf22c2bfa86335783c6fe3f`, `status: ready`, `configuration: ok`, `database: ok`.

- **API probe:** captured `2026-12-26T18:24:51.996Z`, **21 PASS / 0 FAIL**:
  - identity/attributes: `current_user=hivorr_api_login`, non-superuser, `NOBYPASSRLS`, no createdb/createrole, only membership `hivorr_api`;
  - DDL `create table` denied `42501`; `SET ROLE hivorr_migrator`, `hivorr_breakglass`, and `hivorr_worker` all denied `42501`;
  - outsider context: cannot read buyer account/user/order (0 rows), cannot update buyer order (0 rows), cart insert for buyer rejected with RLS violation `42501`;
  - buyer context: can read own account/user/order;
  - unset identity context: `identity.accounts` and `market.orders` fail closed (0 rows);
  - API login cannot execute worker-only `platform.outbox_health()`.
- **Worker probe:** captured `2026-12-26T18:23:18.856Z`, **13 PASS / 0 FAIL**:
  - identity/attributes: `current_user=hivorr_worker_login`, non-superuser, `NOBYPASSRLS`, no createdb/createrole, only membership `hivorr_worker`;
  - worker can execute allowed read-only `platform.outbox_health()`;
  - worker has no direct `market.stores`/`finance.ledger_accounts` SELECT, no `platform.outbox` INSERT, no `market` CREATE;
  - DDL denied `42501`; `SET ROLE hivorr_migrator`/`hivorr_breakglass`/`hivorr_api` all denied `42501`;
  - direct table read on `identity.accounts` denied `42501`.
- Raw sanitized outputs: `artifacts/e2e/g4-001-direct-api-probe.txt`, `artifacts/e2e/g4-001-direct-worker-probe.txt`.

### 3.5 Repository/CI verification

`scripts/test-db-migrations.mjs` role assertions updated to allow optional constrained login roles (`hivorr_api_login`, `hivorr_worker_login`) while continuing to require the five `hivorr_%` group roles as `NOLOGIN`/constrained and verifying login-role membership only in the intended group. PR #382 CI run **`51989565555`** — **all checks passed**:
- `database migrations` job PASS: `pnpm lint:migrations`, `pnpm test:db`, migration apply/idempotency/history/checksum, `pnpm db:check --expect-major 17`, identity/tier/governance/EP-04/worker-window integration suites;
- `lint and format check`, `typecheck`, `secret and dependency scan`, `seeded-failure gate proofs`, `openapi diff`, `visual regression`, `build`, and `ci-complete` all PASS;
- `unit, contract and policy tests` job PASS (234 test files / 2009 tests passed with 41 files / 253 skipped in local DB-less mode; contract tests 29 passed).

## 4. Artifact hashes (gitignored raw evidence)

| Local artifact | SHA-256 |
|---|---|
| `artifacts/e2e/g4-001-apply-roles-output.txt` (pre-change identity + second-attempt permission failure; not role-creation proof) | `3e0d2579b0cf5dba6bd4f58baaf0d90022510484a7bdd93e7fd5231397c32cab` |
| `artifacts/e2e/g4-001-reset-passwords-output.txt` (sanitized role verification) | `3090e65266d72d25cbea44a39048758e8d48703335592ac25b0fa995aa4e5eb6` |
| `artifacts/e2e/g4-001-final-api-preflight.txt` | `b6ae43fb552fe2db1b10a2121bdae3c423dcc262e8efe66a326ea25fb915507a` |
| `artifacts/e2e/g4-001-final-worker-preflight.txt` | `4d1192c3606d3968084b61dc8de2ecf5efb73fae0302559d9f7aaefd722f2748` |
| `artifacts/e2e/ep04-staging-run-16.json` (failed due concurrent worker stop) | `6d9a13387b9fc356f5db5c021487da0d5cfd311e894880adabb75f2dad1fcbb3` |
| `artifacts/e2e/ep04-staging-run-17.json` (final PASS) | `586830ee6d4bcac8e30dbdba291b40b6bd7c943a288056b1fb5ef0c083b31d56` |
| `artifacts/e2e/ep04-staging-run-17.log` | `309dc6af103a771f9cd7d4d96a05d6c8c436f8b9f8a0c84d1a75f03ab51f0516` |
| `artifacts/e2e/ep04-seed-run17-local.log` | `622adef5377aca9b0aeee3e5dcd29788f19eb90569333326f3da69b46e1ad306` |
| `artifacts/e2e/g4-001-direct-api-probe.txt` (21 PASS / 0 FAIL) | `a756f70d49a1965eefe71336479b06d46dfc655c1162f6fe53c1691dc18451e6` |
| `artifacts/e2e/g4-001-direct-worker-probe.txt` (13 PASS / 0 FAIL) | `c6131d87fcf46c77b3869cd80565a2bedf17eb2a7ee9ac56c00f2db7794c7f7c` |

No passwords, connection strings, tokens or real personal data appear in this record or artifacts listed above. Raw artifacts are gitignored and not committed.

## 5. Rollback and security notes

- Successful verification occurred; staging runtime rollback was **not** triggered.
- **Credential rotation completed:** founder rotated the staging `postgres` password on 2026-12-26 and updated staging `MIGRATOR_DATABASE_URL` (Session Pooler URL); verification run `51986589740` passed migration plan/apply/history and deployment smoke. A first secret-update attempt using direct DB host failed at migration preflight (`51986098407`) with no change applied. Old `postgres` password was not retained in repository/agent evidence; direct negative authentication with the old password was not performed.
- **Recovery/rollback readiness still requires a verified constrained-role recovery procedure and rehearsal/disposition:** future recovery should rotate constrained login credentials through managed-Postgres admin/break-glass approval and the approved secret path; do not silently restore a `BYPASSRLS` runtime role. Break-glass/admin credential custody must remain in the approved vault outside repository/runtime secrets.
- Secrets were transmitted through approved GitHub/Fly secret paths plus temporary in-container/local URL files that were deleted after verification; cleanup attestation remains to be formalized (local helper scripts were removed during review follow-up). No secret values appear in this record.
- No production database, role, secret, worker, API or money movement was touched.

## 6. Remaining requirements before `COMPLETED`/closure

- [ ] **Focused/second specialist re-review** of corrected evidence and remediation changes; initial reviews completed (`code-reviewer` FAIL, `database-reviewer` FAIL, `devops-platform-engineer` FAIL, `architecture-reviewer`/`security-auditor`/`test-reviewer` PASS WITH CONDITIONS). No unresolved `BLOCKING`/`CRITICAL`/`HIGH` before closure.
- [ ] **Worker credential separation:** deploy workflow still injects API `DATABASE_URL` into worker alongside `WORKER_DATABASE_URL`; make worker receive only worker credential, fail closed if missing/mismatched, update config/tests, re-verify worker.
- [ ] **Recovery/rollback:** document and verify constrained-role credential recovery/rehearsal (or founder-approved disposition); confirm break-glass credential storage and access controls.
- [ ] **Provisioning reproducibility:** add reviewed migration/bootstrap/IaC for login-role attributes/memberships (no passwords), update schema/role tests; correct successful role-creation provenance (first attempt created roles then failed URL verification; captured apply artifact was second permission-denied alter).
- [ ] **Cleanup and evidence completeness:** record formal cleanup attestation for temporary URL/seed files, include remaining artifacts/run metadata, ensure staging-safe probe/test checks remain valid under concurrent deploy drift.
- [ ] **Founder confirmation** that `G4-001` may be marked closed/resolved and `C19` status updated accordingly; `G4-001` register state currently `EVIDENCE PENDING`, and `C19` remains accepted **Partial** until recorded per governing closure rules.
- [ ] Do not claim production/G4 approval, EP-05 opening, secure/compliant/certified status or independent assurance.
