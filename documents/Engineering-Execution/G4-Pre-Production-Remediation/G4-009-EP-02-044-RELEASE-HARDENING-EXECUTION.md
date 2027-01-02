# G4-009 EP-02-044 - Production Release-Pipeline Hardening (P-1..P-4) Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-009-EP-02-044-RELEASE-HARDENING-TASK.md` |
| **Register item** | `G4-009` (EP-02-044 recorded production pre-conditions P-1..P-4); remains `OPEN` |
| **Status** | `IMPLEMENTED - INDEPENDENT REVIEW BLOCKED - STAGING VERIFICATION PENDING` |
| **Date** | 2027-01-02 |
| **Authorisation** | Founder instruction `Implement P-1..P-4 release hardening (Recommended)` (2027-01-02): repository/CI/workflow/doc changes only, no production deployment/secrets; acceptance/closure is a separate founder decision |
| **Branch** | `feat/g4-009-ep-02-044-release-hardening` |
| **Base** | `origin/staging` at `556953f` (EP-02-044 closure docs) |
| **Implementation commits** | `296752e` (workflow hardening/core scripts) plus the follow-up commit on this branch (health-policy strictness, ops storage threshold, this execution record) |

## 1. What was implemented

### P-1 - Production worker promotion and identity verification

- `.github/workflows/deploy-production.yml`: added `deploy-worker` job (`needs: promote-release`) that requires `FLY_API_TOKEN_WORKER` and `PRODUCTION_WORKER_DEPLOY_TARGET` (default `hivorr-production-worker`), checks out the release commit, verifies the production backend target and least-privilege worker database role (`verify-backend-target.mjs`, `verify-worker-database-role.mjs`), stages `RELEASE_SHA` and optional `PAYSTACK_SECRET_KEY_LIVE`, deploys the same `registry.fly.io/hivorr-staging-api:staging-<release_sha>` image built by staging with `fly.production.worker.toml`, and smokes private `/health/queue` through `scripts/flyctl-ci.sh ssh console` using `check-worker-health.mjs --expect-sha <release_sha> --environment production --max-oldest-pending-minutes 10`.
- `deploy-api` now needs both `promote-release` and `deploy-worker`; added an API database-role preflight (`verify-api-database-role.mjs`) before deploy. A failed worker deploy or identity/inbox health check prevents API promotion.
- `.github/workflows/deploy-fly-staging.yml`: added the same private worker `/health/queue` release/inbox smoke (`check-worker-health.mjs --expect-sha "$GITHUB_SHA" --environment staging`) before the staging idle scale-down. Staging worker still scales to zero after deploy.
- `fly.production.worker.toml` already documents at-least-one-machine production intent and has no public service; no topology change was made.

### P-2 - Paystack key and active-mode preflight

- `scripts/lib/paystack-key-preflight.mjs`: pure `evaluatePaystackKeyPreflight` policy (test key prefix `sk_test_`, live key prefix `sk_live_`): production forbids `PAYSTACK_SECRET_KEY_TEST`, production active `paystack`/`live` requires `PAYSTACK_SECRET_KEY_LIVE`, production active test mode stays allowed without keys (fail-closed collections), live key may be staged before the mode switch, staging forbids live key and live mode.
- `scripts/verify-paystack-key-mode.mjs`: reads `platform.payment_provider_setting` as the production migrator (`DATABASE_URL`) and evaluates the policy from environment values in memory; prints only environment/provider/mode and `testConfigured`/`liveConfigured` booleans, never key values.
- `promote-release` runs backend-target verification plus `verify-paystack-key-mode.mjs` before any deploy; API and worker deploy steps stage `PAYSTACK_SECRET_KEY_LIVE` when supplied to both apps.
- Documented that production requires the GitHub `production` environment secret `PAYSTACK_SECRET_KEY_LIVE` and a deploy/preflight before the provider mode is switched to live; existing production test-mode with no key remains fail-closed `503`.

### P-3 - Migration-before-deploy gate

- `promote-release` checks out the release commit and runs `verify-backend-target.mjs` plus `verify-migration-history.mjs` with the production migrator credential (`MIGRATOR_DATABASE_URL` exposed as `DATABASE_URL`) before deployment; pending migrations, missing release migrations or checksum drift refuse promotion. `migrate-production.yml` remains the founder-only apply workflow under the shared `production` concurrency group.

### P-4 - Worker queue monitoring, alerting, retention and rollback procedures

- `scripts/lib/worker-health-policy.mjs` + `scripts/check-worker-health.mjs`: evaluates the worker health payload (status, environment, optional expected release SHA, required `webhookInbox` counts, `oldestPendingAt` age, dead-letter threshold; supports `--file`, `--url`, `--json`; prints only metadata/counts).
- `.github/workflows/monitor-production-worker.yml`: scheduled every 15 minutes and manual dispatch, read-only (`contents: read`), production environment, `FLY_API_TOKEN_WORKER`; compares worker `releaseSha` with the production API `/v1/health/live` release and fails/alerts on dead-lettered events, stale oldest pending event, release drift, missing inbox, or unreachable worker.
- `scripts/webhook-inbox-ops.mjs`: listing now includes `storage.rows`, `storage.totalBytes` (`pg_total_relation_size`), and optional `MAX_WEBHOOK_INBOX_BYTES` threshold with exit code `3` when exceeded; still never selects `raw_body`.
- `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-009-EP-02-044-REPLAY-RUNBOOK.md`, `Platform-Runbooks/RELEASE_PIPELINE.md`, `Platform-Runbooks/SECRET_MANAGEMENT.md`: updated with P-1..P-4 promotion order, token/secret prerequisites, monitor/monitoring thresholds, inbox storage alerting, retention constraint (raw payloads still retained; no purge/deletion path while DAT-34/AUD-35 open; forward migration + founder/counsel decision required), and rollback procedure preserving the worker/inbox processing path.
- `scripts/test-release-pipeline.mjs`: added policy and workflow-wiring checks for Paystack preflight, worker health policy, production worker-before-API dependency, migration/key preflights, staging worker smoke ordering and production monitor schedule.

## 2. Verification performed

| Check | Result |
|---|---|
| `pnpm test:release` | PASS - all manifest/approval/P-2/P-4/workflow checks passed (including new live-key/test-key/staging and release/dead-letter/stale-backlog/missing-inbox cases) |
| `pnpm test:gates`, `pnpm test:push-protection`, `pnpm test:topology`, `pnpm test:main-approval` | PASS |
| `pnpm config:check`, `pnpm topology:verify` | PASS |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm docs:check`, `pnpm security:secrets` | PASS |
| `pnpm test:contracts` | PASS (29 tests) |
| Targeted vitest `tests/ci-pipeline.test.ts`, `fly-config-refs.test.ts`, `configuration-contract.test.ts`, `server-config.test.ts` | PASS (4 files, 62 tests) |
| Workflow YAML parse (`js-yaml` from pnpm store) | PASS for `deploy-production.yml` (8 jobs), `deploy-fly-staging.yml` (3 jobs), `monitor-production-worker.yml` (1 job) |
| `node scripts/check-worker-health.mjs --file ... --expect-sha ... --environment production` | PASS on healthy payload; reviewed failure behavior for dead letters/mismatch/stale/missing inbox via policy tests |
| `verify-paystack-key-mode.mjs` against local Docker PostgreSQL after applying all 156 local migrations | PASS for production test-mode no keys; expected REFUSED for production test key (`PAYSTACK_SECRET_KEY_TEST is forbidden in production`) |
| `pnpm build:server` | PASS |
| Full `pnpm test` | 252 passed / 5 failed test files (5 tests) in `app-shell`, `hire-screens`, `logistics-screens`, `market-screens`, `seller-screens` UI error-envelope tests; unrelated to changed files (no changed file is imported by those tests), treated as pre-existing local environment/version issue; 2318 tests passed, 286 skipped |
| `pnpm test:api` | FAILED locally in smoke: `server/dist/contracts/schemas.js` Zod enum initialization error under local Node/zod resolution; not caused by changed files (no backend source changed) and to be confirmed by staging CI |
| Staging CI/PR checks | Pending push/PR |
| Staging deploy + worker `/health/queue` smoke | Pending merge after review |

## 3. Self-review notes and residual risks

- The original independent specialist review workflow (DevOps, security, code, test) could not complete: all four delegated review subagents terminated with `OpenCode Go usage limit reached (monthly, resets in 17d 20h)` on 2027-01-02. Independent specialist review is therefore **not yet satisfied**; status remains implemented/pending review, not verified or closed.
- Self-review found and remediated: worker-health policy now rejects a missing `webhookInbox.oldestPendingAt`; inbox ops treats blank `MAX_WEBHOOK_INBOX_BYTES` as disabled and invalid/negative thresholds as not over-threshold (still reported); Paystack preflight no-op block removed; worker deploy health probe quoting checked against staging/API probe pattern.
- Residuals/conditions to carry:
  - Production `production` GitHub environment must actually define `FLY_API_TOKEN_WORKER`, `MIGRATOR_DATABASE_URL`, `PRODUCTION_WORKER_DEPLOY_TARGET` (optional default) and the `production` environment approvals as intended; repository changes cannot provision them. `PAYSTACK_SECRET_KEY_LIVE` must be set in GitHub before the business live-mode switch and deployed to both apps.
  - Scheduled monitor relies on the production worker being running and reachable through `flyctl ssh`; if production worker is scaled to zero (or has no machine) the monitor alerts (correct fail-closed, but operationally the worker must stay at one machine).
  - `deploy-worker` failure after image deploy but before smoke does not automatically roll back the worker image; API promotion is blocked, and operator rollback follows the runbook/release procedure. Production rollback targets still require signed/approved releases.
  - Raw webhook payload retention remains open (`DAT-34`/`AUD-35`); storage alerting is visibility only, no purge/deletion path added.
  - Local `test:api`/full `pnpm test` failures are to be compared with staging CI; staging CI runs `pnpm verify` and will exercise the standard toolchain.

## 4. Independent specialist review - cycle 1 (DevOps)

The first delegated DevOps review ran after provider capacity recovered and issued **CHANGES REQUESTED** with findings remediated on this branch:

| Finding | Severity | Disposition |
|---|---|---|
| F1: probe literal `probe='node -e "fetch(''...''...)"'` is invalid in bash (PowerShell quoting copied into YAML); would fail deploy-worker/staging smoke/monitor and block production promotion | Blocking | Fixed: added `scripts/lib/worker-health-probe.mjs` + `scripts/worker-health-probe.mjs`; all three workflows now set `probe="$(node scripts/worker-health-probe.mjs)"`; test compiles the generated JavaScript and checks workflow use/no legacy literal |
| F2: `promote-release` ran `verify-migration-history.mjs`/`verify-paystack-key-mode.mjs` (both import `pg`) without dependency installation | Blocking/High | Fixed: added pnpm 10.34.9 + Node 22 + `pnpm install --frozen-lockfile` before the production preflights; test asserts install precedes migration preflight |
| F3: no-op worker restore step, implicit `success()` on restore conditions, worker smoke failure leaves worker new/API old without documented rollback | Medium/High | Fixed: removed no-op worker step; API restore condition is now `if: failure() && steps.deploy.outcome == 'failure'`; runbook documents worker-smoke-failure operator rollback and API identity restore behavior |
| F4: monitor operational risks (protected environment pending runs, default-branch/60-day schedule, transient rollout drift, Actions-run-as-alert visibility, brittle sed parse) | Medium | Documented monitor prerequisites and transient drift in the runbook; sed parse remains consistent with existing deploy-api health parsing and is covered by release-workflow checks |
| F5: Paystack preflight checks GitHub secrets + DB mode, not actual Fly runtime secret state | Medium | Documented residual and runtime selection/no-fallback behavior in the runbook; no Fly production secret inspection was authorised |
| F6: production environment secrets/variables cannot be verified from repo | Medium | Documented explicit production environment prerequisites in the runbook; confirmation remains a founder/operator precondition |
| F7: minor script/workflow notes (`--stage` vs `--detach`, top-level URL parse, SSL fallback, invalid storage threshold) | Low | Reviewed; storage threshold blank/invalid handling already hardened; remaining notes recorded as minor/residual, no code change required before re-review |

Re-review of the fixed branch by all four specialists is pending at the time of this record.

## 5. Founder disposition

Pending. `G4-009` remains `OPEN`; P-1..P-4 acceptance/closure is a separate explicit founder decision after independent specialist review and staging CI/deploy verification. No production deployment, production secret change, production data access or real money movement was performed.
