# G4-001 — Runtime Database Role RLS Remediation Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-001` — Runtime database role RLS remediation (Option A) |
| **Register item** | `G4-001` / `C19` / `M-10` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-26 |
| **Executed by** | AI implementation agent under founder approvals `approved` (Option A + preparation) and `execute G4-00` (2026-12-26) |
| **Current status** | `REQUIRES_REVIEW` — staging implementation, direct probes, worker separation, recovery rehearsal, provisioning migration and final combined staging E2E complete; initial specialist findings remediated; focused specialist re-review and founder confirmation pending; `G4-001`/`C19` not marked closed; no production/G4/EP-05 approval |
| **Final verified staging release** | Final combined E2E: `28f583b361c9653fba97dc05de3c67822c44a4c6` (health before/after and exact-digest checks); direct probes observed on `829647325d660687aaf22c2bfa86335783c6fe3f` |
| **Final staging E2E** | **233 PASS / 0 FAIL** + seed **8 PASS / 0 FAIL** on `28f583b…` (`runId my4uczki-4wfe`, workflow run `52000533056`) |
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
7. **Worker credential separation:** PR #387 (`422791a`, merged `187c11ad541d96b6a894857ddb0cebf6e946500f`) changed config/workflow so staging worker requires `WORKER_DATABASE_URL`, rejects a mismatched API `DATABASE_URL`, and receives only the worker-role credential; deploy workflow `51993640322` succeeded. Staging env verification: API has `DATABASE_URL=hivorr_api_login` only; worker has both DB env vars pointing to `hivorr_worker_login` (no API login credential); worker started with evidenceScan/reconciliation/etc and reconciliation completed. CI run `51992910536` all checks passed after a transient GHCR pull retry. See §3.6.
8. **Recovery rehearsal:** a temporary staging-only rehearsal workflow (PR #389, run `51995110267`) rotated both constrained login passwords through the staging `postgres` Session Pooler connection and updated staging GitHub secrets `DATABASE_URL` (`19:11:40Z`) and `WORKER_DATABASE_URL` (`19:11:41Z`). Its immediate in-script verification failed with `password authentication failed`; a subsequent normal staging deploy run `51995295427` using the rotated secrets succeeded (API health ready/config/database ok, worker started), confirming the recovered credentials and path work. Temporary workflow was closed unmerged and temporary secret/helper files removed (see §3.7, §3.9).
9. **Provisioning reproducibility:** PR #390 (`d6bf6bf691455d5197f247b316e9e1944b810a3a`, commits `376c8de`, `fdff727`, `61bd635`) added idempotent password-free migration `20261226000500_roles_create_constrained_logins.sql` with advisory lock and no redundant role rewrites; CI run `51997258695` all checks passed; staging deploy run `51997840277` applied/verified it and succeeded. PR #382 rebased and merged as `28f583b361c9653fba97dc05de3c67822c44a4c6` (CI `51998690415` passed; staging deploy `51999239577` succeeded).
10. **Final combined staging E2E (post-remediation):** temporary staging-only workflow (PR #395, unmerged) prepared fresh synthetic accounts, seeded via staging `MIGRATOR_DATABASE_URL`, and ran the full EP-04 suite on exact digest `28f583b361c9653fba97dc05de3c67822c44a4c6` with worker raised for proof scans; run `52000533056` passed **233 PASS / 0 FAIL** + seed **8 PASS / 0 FAIL** (`runId my4uczki-4wfe`), health ready/config/database ok before (`19:57:47Z`) and after (`20:13:16Z`), worker returned idle `0`. First attempt `52000168394` failed at buyer sign-in because the temporary workflow passed the seed output file without the prepared password (harness mistake, not staging); corrected and rerun. See §3.10.
11. **Still open:** focused specialist re-review and explicit founder confirmation before `G4-001`/`C19` closure (remain open/pending, not relabelled fixed or Met); no production/G4 approval; no EP-05 opening; visual baseline not re-run; dual-control control-host outcome remains disclosed E2E limitation.

## 2. Changes and external state

- **Staging Postgres:** created `hivorr_api_login`, `hivorr_worker_login`; set login passwords through secured in-container operation; memberships: `hivorr_api_login → hivorr_api`, `hivorr_worker_login → hivorr_worker`. No schema/table/policy changes. No ownership by new logins.
- **Staging GitHub environment secrets:** `DATABASE_URL` updated; `WORKER_DATABASE_URL` added/updated (staging only); staging `MIGRATOR_DATABASE_URL` updated after founder rotated staging `postgres` password (Session Pooler URL; direct DB host rejected by migration preflight in run `51986098407` before any migration/deploy occurred).
- **Staging Fly apps:** deployed via normal staging workflow with those secrets; API/worker restarted; worker scaled idle `0` after verification.
- **Repository:** migration `20261226000500_roles_create_constrained_logins.sql` plus role tests and schema baseline (PR #390, merged `d6bf6bf…`); direct probe script `scripts/verify-g4-001-rls.mjs` and stronger login-role membership/privilege assertions (PR #382, rebased and merged `28f583b…`); execution/runbook/task/register docs on docs branch. Worker credential separation changes already merged in PR #387 (`187c11ad…`). No production changes.
- **Staging workflow runs:** `51974555030` (manual deploy under approved secrets; success), `51977778573` (concurrent staging deploy for `bcf67fe…`, automatic; success), `51986098407` (failed at migration preflight due direct DB host in MIGRATOR URL; no migration/deploy changes), `51986589740` (manual deploy under rotated MIGRATOR credential; success), `51995295427` (deploy after recovery rehearsal rotation; success), `51997840277` (deploy `d6bf6bf…` with role provisioning migration; success), `51999239577` (deploy `28f583b…` with merged probe script; success), plus final combined E2E run `52000533056` on `28f583b…` (success; temporary PR #395 closed unmerged).
- **CI runs:** PR #382 initial `51989565555` all checks passed; PR #387 `51992910536` all checks passed after transient GHCR retry; PR #390 first `51995838001` failed only schema baselines (fixed in `fdff727`), second `51996670664` failed worker integration with concurrent `tuple concurrently updated` (fixed with advisory lock/idempotent attribute guard in `61bd635`), final `51997258695` all checks passed; rebased PR #382 final `51998690415` all checks passed.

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

Script: `scripts/verify-g4-001-rls.mjs` (PR #382; rebased commit `4fe60a0`, merged via `28f583b`). Executed inside the running staging API/worker containers using their actual constrained login connections (`hivorr_api_login` / `hivorr_worker_login`), without `SET ROLE`; all probe writes occurred inside rolled-back transactions. Observed staging health before API probe at `18:24:09Z` reported release `829647325d660687aaf22c2bfa86335783c6fe3f`, `status: ready`, `configuration: ok`, `database: ok`.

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

- **Role migration and tests (PR #390, merged `d6bf6bf…`):** `scripts/test-db-migrations.mjs` now requires exactly seven `hivorr_%` roles: the five NOLOGIN group roles plus `hivorr_api_login` and `hivorr_worker_login` (`LOGIN INHERIT`, `rolsuper=false`, `rolbypassrls=false`, no createdb/createrole); asserts single intended group membership, inherited exact member set, API login inherited audit append, worker login cannot read `identity.users`, and API login cannot use worker grants. Final PR CI `51997258695` all checks passed: migration lint (128 migrations), `pnpm test:db`, migration apply/idempotency/history/checksum, schema snapshot/diff (baseline refreshed for the two login roles), identity/tier/governance/EP-04/worker integration suites, typecheck, lint/format, security/secret scan, build, visual regression, seeded-gate proofs.
- **Direct probe script (PR #382, rebased and merged `28f583b…`):** `scripts/verify-g4-001-rls.mjs` plus exact login-role membership/privilege assertions; final rebased PR CI `51998690415` all checks passed. Staging deployment `51999239577` on `28f583b…` succeeded with health `ready`/configuration/database ok at `19:50:55Z`.
- **Staging role migration deployment:** staging deploy `51997840277` on `d6bf6bf…` applied `20261226000500_roles_create_constrained_logins.sql`, verified migration history/checksums and smoke/health; no role attribute weakening or password change occurred from the migration.

### 3.6 Worker credential separation verification

- **Workflow/config:** `.github/workflows/deploy-fly-staging.yml` now requires `WORKER_DATABASE_URL`, runs `scripts/verify-worker-database-role.mjs` in preflight, rejects missing/mismatched worker URL, and sets staging worker secrets to the worker URL only (`DATABASE_URL="$worker_db"` and `WORKER_DATABASE_URL="$worker_db"`; API URL not injected). `server/src/config.ts` requires `WORKER_DATABASE_URL` for worker in staging/production, rejects a differing `DATABASE_URL` on the worker, and ignores `DATABASE_URL` fallback for deployed worker; `config/configuration-contract.json` and tests updated.
- **Staging deploy:** workflow `51993640322` on merge `187c11ad541d96b6a894857ddb0cebf6e946500f` succeeded; API health `ready`/config/database ok.
- **Environment verification (sanitized):**
  - API container: `DATABASE_URL` username `hivorr_api_login.hkswhaltyqfqkgswukfs`; `WORKER_DATABASE_URL` UNSET (`artifacts/e2e/g4-001-worker-separation-api-envmeta.txt`, SHA-256 `f5ea17f6a6f8f7c09828ea520a631fec56ae7f8f15c84d582de9e7f16047cc18`).
  - Worker container: both `DATABASE_URL` and `WORKER_DATABASE_URL` usernames `hivorr_worker_login.hkswhaltyqfqkgswukfs`; no API login URL (`artifacts/e2e/g4-001-worker-separation-worker-envmeta.txt`, SHA-256 `04e8eafe8977bef96a7aeba4041e7b8995f36d11b302c94232c59f06b2edd3e5`).
- **Worker runtime:** worker started (`worker.started`) with `evidenceScan:true`, `reconciliation:true`, `servicesRelease:true`, `autoRelease:true`, `engineeringMonitor:true`, `notifications:true`; reconciliation completed matched; worker returned to idle `0`.
- **Limitation (resolved post-remediation):** full staging E2E was not re-run immediately after worker credential separation; CI integration suites, deploy smoke and worker startup/reconciliation succeeded, and the final combined E2E on `28f583b…` later passed (see §3.10).

### 3.7 Recovery rehearsal (credential rotation through admin path)

- **Procedure:** temporary staging-only rehearsal workflow (PR #389, unmerged) connected with staging `MIGRATOR_DATABASE_URL` as `postgres`, generated random passwords in the secure runner, executed `ALTER ROLE` for `hivorr_api_login`/`hivorr_worker_login`, and updated staging GitHub secrets `DATABASE_URL` and `WORKER_DATABASE_URL`. No passwords/URLs were printed; no new role attributes or `BYPASSRLS` were added.
- **Run `51995110267` (rehearsal workflow):** role password rotation and secret updates succeeded (secret timestamps `2026-12-26T19:11:40Z` / `19:11:41Z`); the workflow's immediate in-script connection verification failed with `password authentication failed for user "hivorr_api_login"` after 5 seconds. The failure is recorded honestly; no rollback of rotation was made.
- **Verification via normal deploy run `51995295427`:** triggered on current staging head `187c11ad…`; succeeded (staging config preflight, migration plan/apply/history with `MIGRATOR_DATABASE_URL`, build once, deploy API/worker, smoke). API `/api/v1/health/ready` returned `ready`, `configuration: ok`, `database: ok` and worker machine started with rotated worker secret. This proves the rotated credentials work and the recovery procedure is viable.
- **Runbook update:** `G4-001-RUNTIME-RLS-REMEDIATION-RUNBOOK.md` §6 documents the verified rotation procedure, role disablement, Session Pooler propagation/retry note and this rehearsal record. Break-glass `postgres` credential remains founder-held in the approved vault, not repository/runtime.
- **Cleanup:** see §3.9 (PR #389 closed unmerged, branch deleted, `G4_SECRET_WRITER` deleted, helper files removed).

### 3.8 Reproducible login-role provisioning migration

- **File:** `supabase/migrations/20261226000500_roles_create_constrained_logins.sql` (PR #390).
- **No passwords:** creates `hivorr_api_login`/`hivorr_worker_login` with `LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION`; grants only `hivorr_api` to API login and `hivorr_worker` to worker login; passwords remain solely in provider/secret manager.
- **Idempotent/concurrent-safe:** transaction-scoped advisory lock serializes concurrent test/database replays; attribute rewrite is skipped when roles already match (initial CI `51996670664` exposed concurrent `tuple concurrently updated` in worker integration, corrected in `61bd635`); schema baseline updated for the two role rows.
- **Applied on staging:** deploy `51997840277` applied the migration and verified history/checksums; deploy `51999239577` on `28f583b…` succeeded; health at `2026-12-26T19:50:55.576Z` remained ready/config/database ok (`artifacts/e2e/g4-001-post-remediation-health.txt`, SHA-256 `b4592e5b41c434f433cf3edd24e01803ca9ce41b94c9b45446d75ec5a17fedc1`).

### 3.9 Cleanup attestation (2026-12-26)

- **Recovery rehearsal artifacts:** PR #389 closed without merge with comment; remote/local branch `chore/g4-001-recovery-rehearsal` deleted; temporary workflow not retained on staging. Temporary repository secret `G4_SECRET_WRITER` deleted and verified absent from repository secret list.
- **Temporary helper files removed:** `set-g4-temp-secret.cjs`, `g4-001-envmeta.mjs`, `g4-001-inspect-worker-grants.mjs`, `g4-001-worker-diagnose.mjs`; in-container `/app/g4-001-envmeta.mjs` deleted from both staging API and worker containers; temporary role/password scripts from initial execution removed earlier as recorded.
- **Raw artifacts:** gitignored `artifacts/e2e/` contains sanitized probe/preflight/health logs, synthetic seed/run logs and outputs; scan for `postgres(ql)://`, `service_role`, JWT-like tokens and `password=`/`secret=` values found no matches. No credentials or connection strings are retained in tracked docs or committed files.
- **Secrets retained:** only approved staging GitHub environment/Fly secrets (`DATABASE_URL` API login, `WORKER_DATABASE_URL` worker login, `MIGRATOR_DATABASE_URL` founder-held admin/break-glass path); runtime never receives `MIGRATOR_DATABASE_URL`.
- **Final E2E workflow artifacts:** temporary PR #395 closed without merge; branch `chore/g4-001-final-e2e` deleted; temporary workflow not retained; staging worker scaled back to idle `0`; sanitized downloaded evidence copied to gitignored `artifacts/e2e/g4-001-final-e2e*` (account files containing synthetic password were never uploaded and were removed in the workflow before artifact upload).

### 3.10 Final combined staging E2E (post-remediation)

- **Digest:** `28f583b361c9653fba97dc05de3c67822c44a4c6`; health before run `2026-12-26T19:57:47.045Z`, after run `2026-12-26T20:13:16.738Z`, both `status: ready`, `configuration: ok`, `database: ok`, `environment: staging`.
- **Execution:** temporary staging-only workflow PR #395 (run `52000533056`, closed unmerged) prepared fresh synthetic accounts, seeded through staging `MIGRATOR_DATABASE_URL` (8 seed checks PASS), merged seed metadata with the prepared credentials file for the runner only, and ran `scripts/e2e-ep04.mjs` with `--expect-release-sha 28f583b…` against `https://staging.hivorr.com`.
- **Result:** **233 PASS / 0 FAIL**, no notes in run JSON beyond disclosed limitation; run JSON limitations: dual-control dispute resolution (control-host operator approvals) not exercised by app-audience runner, covered by repository integration/API/DB tests and requires control-host credentials. Buyer/requester/seller/rider/outsider and deny paths, worker proof-of-delivery scans `CLEAN`, order/errand reconciliation, refunds/disputes, non-party denials and forged-field rejections all passed under constrained runtime roles. Worker scaled idle `0` afterwards.
- **First attempt (not hidden):** run `52000168394` failed at buyer sign-in because the temporary workflow passed the seed output file (which intentionally omits the synthetic password) to the E2E runner; the correction merged seed metadata back into the prepared accounts file in-runner without uploading credentials. This was a harness mistake, not a staging/API failure; fresh accounts were prepared for the successful rerun.
- **Evidence (gitignored locally; sanitized run artifact):** `artifacts/e2e/g4-001-final-e2e.json`, `.log`, `-health-before.json`, `-health-after.json` (hashes in §4).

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
| `artifacts/e2e/g4-001-worker-separation-api-envmeta.txt` | `f5ea17f6a6f8f7c09828ea520a631fec56ae7f8f15c84d582de9e7f16047cc18` |
| `artifacts/e2e/g4-001-worker-separation-worker-envmeta.txt` | `04e8eafe8977bef96a7aeba4041e7b8995f36d11b302c94232c59f06b2edd3e5` |
| `artifacts/e2e/g4-001-post-remediation-health.txt` (`28f583b…`, ready/config/database ok) | `b4592e5b41c434f433cf3edd24e01803ca9ce41b94c9b45446d75ec5a17fedc1` |
| `artifacts/e2e/g4-001-final-e2e.json` (233 PASS / 0 FAIL, `my4uczki-4wfe`) | `efeb06eba51757278eba0e750c92ae174a57eae7fd2800ecccea671da75ac528` |
| `artifacts/e2e/g4-001-final-e2e.log` | `401fb86834908598d17e60ed13ee99123f1c715936e87988497bfdc19d4b8af1` |
| `artifacts/e2e/g4-001-final-e2e-health-before.json` | `a4fa3788a93b9e954753ce1526998e91559a622d899f4b24fbee1d464d6af84c` |
| `artifacts/e2e/g4-001-final-e2e-health-after.json` | `3167dda9933fa34c3fdd7997370904bcf65c64bee9702ba3f411ae4c858ab1b1` |

No passwords, connection strings, tokens or real personal data appear in this record or artifacts listed above. Raw artifacts are gitignored and not committed.

## 5. Rollback and security notes

- Successful verification occurred; staging runtime rollback to a `BYPASSRLS` role was **not** triggered.
- **Credential rotation completed:** founder rotated the staging `postgres` password on 2026-12-26 and updated staging `MIGRATOR_DATABASE_URL` (Session Pooler URL); verification run `51986589740` passed migration plan/apply/history and deployment smoke. A first secret-update attempt using direct DB host failed at migration preflight (`51986098407`) with no change applied. Old `postgres` password was not retained in repository/agent evidence; direct negative authentication with the old password was not performed.
- **Recovery/rollback verified and documented:** runbook §6 defines constrained-role credential rotation through the founder-held staging admin/break-glass path and approved GitHub/Fly secret path, never restoring `BYPASSRLS` as a runtime role. Rehearsal run `51995110267` rotated both login passwords and updated staging secrets; immediate in-script connection verification hit a transient auth failure, but deploy run `51995295427` with the rotated secrets succeeded (API ready/config/database ok, worker started), confirming recovery works. Break-glass/admin credential custody remains with the founder in the approved vault outside repository/runtime secrets.
- **Provisioning reproducible:** migration `20261226000500_roles_create_constrained_logins.sql` (PR #390) creates/converges constrained roles and memberships without passwords, with concurrency-safe idempotency; CI and staging deploy `51997840277` verified application/history/checksums.
- **Cleanup formalized (§3.9):** temporary rehearsal PR/branch/workflow closed, `G4_SECRET_WRITER` deleted, helper/in-container scripts removed; raw artifacts scanned without credential/URL matches. No secret values appear in this record or tracked files.
- No production database, role, secret, worker, API or money movement was touched.

## 6. Remaining requirements before `COMPLETED`/closure

- [x] **Direct runtime RLS probes and repository test evidence** completed: API 21/0, worker 13/0; PR #382 reconciled merged via `28f583b…`, final CI `51998690415` and staging deploy `51999239577` passed.
- [x] **Worker credential separation** completed and verified on staging via PR #387 (worker receives only worker role credential; API URL absent from worker).
- [x] **Recovery/rollback:** documented in runbook §6 and rehearsed on staging 2026-12-26 (rotation run `51995110267`; deploy verification `51995295427`; break-glass custody founder-held; no `BYPASSRLS` runtime restoration); transient immediate verification failure recorded honestly.
- [x] **Provisioning reproducibility:** reviewed password-free migration `20261226000500_roles_create_constrained_logins.sql`, concurrency-safe idempotency, schema baseline and role/privilege tests; PR #390 merged and staging deploy applied/verified it.
- [x] **Cleanup and evidence completeness:** formal cleanup attestation in §3.9; temporary rehearsal PR/branch/workflow, temporary secret and helper/in-container files removed; raw artifacts scanned and hash-listed; probe/test checks remain valid under concurrent deploys via CI integration and advisory-locked migration.
- [ ] **Focused specialist re-review** and founder confirmation before marking `G4-001` closed or changing `C19` (currently accepted **Partial**; register `EVIDENCE PENDING`; final combined E2E 233 PASS / 0 FAIL on `28f583b…` completed).
- [ ] **Focused specialist re-review** and founder confirmation before marking `G4-001` closed or changing `C19` (currently accepted **Partial**; register `EVIDENCE PENDING`).
- [ ] Do not claim production/G4 approval, EP-05 opening, secure/compliant/certified status or independent assurance.
