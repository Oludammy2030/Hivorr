# G4-009 EP-02-044 - Production Release-Pipeline Hardening (P-1..P-4) Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-009-EP-02-044-RELEASE-HARDENING-TASK.md` |
| **Register item** | `G4-009` (EP-02-044 recorded production pre-conditions P-1..P-4); remains `OPEN` |
| **Status** | `CLOSED - VERIFIED` - founder explicit disposition `Accept/close P-1..P-4 with residuals (Recommended)` recorded 2027-01-02 |
| **Date** | 2027-01-02 |
| **Authorisation** | Founder instruction `Implement P-1..P-4 release hardening (Recommended)` (2027-01-02): repository/CI/workflow/doc changes only, no production deployment/secrets; after provider usage limits affected initial review capacity, founder selected `Fix review capacity, then review/merge (Recommended)`; acceptance/closure is a separate founder decision |
| **Branch** | `feat/g4-009-ep-02-044-release-hardening` |
| **Base** | `origin/staging` at `556953f` (EP-02-044 closure docs) |
| **Implementation commits** | `296752e` (release-pipeline hardening core), `4f01767` (health-policy strictness, ops storage threshold, execution record), `de19f1a` (worker health probe helper, promotion dependencies, rollback wiring), `f666bf5` (fail-closed worker health validation/CLI/storage threshold, workflow dependency tests) |
| **Merge** | PR #550 merged to `staging` as `2c763597f5ee9af112d9717f7eb7d1e03a06dc8b` at 2027-01-02T10:47:06Z |
| **Documentation commits** | `18903ce` (PR #552 merged staging `0bdc60519c7812b41c9fb5b5c22a6f311ca6bc81`): this record, task record, policy dispositions, register `0.43`; founder acceptance/closure records merged via follow-up docs PR |
| **Founder disposition** | `Accept/close P-1..P-4 with residuals (Recommended)` (2027-01-02): P-1..P-4 accepted/closed as `CLOSED - VERIFIED` with section 4 residuals/conditions carried; `G4-009` remains `OPEN`; no production/G4 approval; EP-05 not opened |

## 1. What was implemented

### P-1 - Production worker promotion and identity verification

- `.github/workflows/deploy-production.yml`: added `deploy-worker` job (`needs: promote-release`) that requires `FLY_API_TOKEN_WORKER` and `PRODUCTION_WORKER_DEPLOY_TARGET` (default `hivorr-production-worker`), checks out the release commit, verifies the production backend target and least-privilege worker database role (`verify-backend-target.mjs`, `verify-worker-database-role.mjs`), stages `RELEASE_SHA` and optional `PAYSTACK_SECRET_KEY_LIVE`, deploys the same `registry.fly.io/hivorr-staging-api:staging-<release_sha>` image built by staging with `fly.production.worker.toml`, and smokes private `/health/queue` through `scripts/flyctl-ci.sh ssh console` using `check-worker-health.mjs --expect-sha <release_sha> --environment production --max-oldest-pending-minutes 10`.
- `deploy-api` now needs both `promote-release` and `deploy-worker`; added an API database-role preflight (`verify-api-database-role.mjs`) before deploy. A failed worker deploy or identity/inbox health check prevents API promotion.
- `.github/workflows/deploy-fly-staging.yml`: added the same private worker `/health/queue` release/inbox smoke (`check-worker-health.mjs --expect-sha "$GITHUB_SHA" --environment staging`) before the staging idle scale-down. Staging worker still scales to zero after deploy.
- `fly.production.worker.toml` already documents at-least-one-machine production intent and has no public service; no topology change was made.

### P-2 - Paystack key and active-mode preflight

- `scripts/lib/paystack-key-preflight.mjs`: pure `evaluatePaystackKeyPreflight` policy (test key prefix `sk_test_`, live key prefix `sk_live_`): production forbids `PAYSTACK_SECRET_KEY_TEST`, production active `paystack`/`live` requires `PAYSTACK_SECRET_KEY_LIVE`, production active test mode stays allowed without keys (fail-closed collections), live key may be staged before the mode switch, staging forbids live key and live mode.
- `scripts/verify-paystack-key-mode.mjs`: reads `platform.payment_provider_setting` as the production migrator (`DATABASE_URL`) and evaluates the policy from environment values in memory; prints only environment/provider/mode and `testConfigured`/`liveConfigured` booleans, never key values. Malformed `DATABASE_URL` is refused with a fixed message.
- `promote-release` runs backend-target verification plus `verify-paystack-key-mode.mjs` before any deploy; API and worker deploy steps stage `PAYSTACK_SECRET_KEY_LIVE` when supplied to both apps.
- Documented that production requires the GitHub `production` environment secret `PAYSTACK_SECRET_KEY_LIVE` and a deploy/preflight before the provider mode is switched to live; existing production test-mode with no key remains fail-closed `503`.

### P-3 - Migration-before-deploy gate

- `promote-release` checks out the release commit and runs `verify-backend-target.mjs` plus `verify-migration-history.mjs` with the production migrator credential (`MIGRATOR_DATABASE_URL` exposed as `DATABASE_URL`) before deployment; pending migrations, missing release migrations or checksum drift refuse promotion. `migrate-production.yml` remains the founder-only apply workflow under the shared `production` concurrency group.

### P-4 - Worker queue monitoring, alerting, retention and rollback procedures

- `scripts/lib/worker-health-policy.mjs` + `scripts/check-worker-health.mjs`: evaluates the worker health payload (status, environment, optional expected release SHA, required `webhookInbox` counts, `oldestPendingAt` age, dead-letter threshold; supports `--file`, `--url`, `--json`; prints only metadata/counts). Fail-closed validation: `pending > 0` with null `oldestPendingAt`, missing/invalid `--now` when staleness checking is enabled, missing/invalid thresholds, dangling/empty flags all refused.
- `.github/workflows/monitor-production-worker.yml`: scheduled every 15 minutes (`cron: "*/15 * * * *"`) and manual dispatch, read-only (`contents: read`), production environment, `FLY_API_TOKEN_WORKER`; compares worker `releaseSha` with the production API `/v1/health/live` release and fails/alerts on dead-lettered events, stale oldest pending event, release drift, missing inbox, or unreachable worker.
- `scripts/lib/worker-health-probe.mjs` + `scripts/worker-health-probe.mjs`: tested POSIX-quoted probe command for the private `/health/queue` fetch, used by production deploy, staging smoke and production monitor.
- `scripts/webhook-inbox-ops.mjs`: listing now includes `storage.rows`, `storage.totalBytes` (`pg_total_relation_size`), and optional `MAX_WEBHOOK_INBOX_BYTES` threshold with exit code `3` when exceeded and exit code `2` when the configured threshold is invalid (never silently disabled); still never selects `raw_body`.
- `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-009-EP-02-044-REPLAY-RUNBOOK.md`, `Platform-Runbooks/RELEASE_PIPELINE.md`, `Platform-Runbooks/SECRET_MANAGEMENT.md`: updated with P-1..P-4 promotion order, token/secret prerequisites, monitor/monitoring thresholds, inbox storage alerting, retention constraint (raw payloads still retained; no purge/deletion path while DAT-34/AUD-35 open; forward migration + founder/counsel decision required), and rollback procedure preserving the worker/inbox processing path (including worker smoke-failure operator rollback and API restore verification).
- `scripts/test-release-pipeline.mjs`: 67 checks covering Paystack preflight branches, worker health policy branches, CLI validation/exit codes, probe command quoting/JS compilation, and workflow wiring (worker/API `needs`, install-before-preflight, preflight placement, staging smoke order, monitor schedule/drift check).

## 2. Verification performed

| Check | Result |
|---|---|
| `pnpm test:release` | PASS - 67 checks pass after final fixes |
| `pnpm test:gates`, `pnpm test:push-protection`, `pnpm test:topology`, `pnpm test:main-approval`, `pnpm test:gates` | PASS |
| `pnpm config:check`, `pnpm topology:verify` | PASS |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm docs:check`, `pnpm security:secrets` | PASS |
| `pnpm test:contracts` | PASS |
| Targeted vitest `tests/ci-pipeline.test.ts`, `fly-config-refs.test.ts`, `configuration-contract.test.ts`, `server-config.test.ts` | PASS |
| Workflow YAML parse (`js-yaml`) | PASS for `deploy-production.yml` (8 jobs), `deploy-fly-staging.yml` (3 jobs), `monitor-production-worker.yml` (1 job) |
| `verify-paystack-key-mode.mjs` against local Docker PostgreSQL after applying all 156 migrations | PASS for production test-mode no keys; expected REFUSED for production test key; live-mode/staging branches covered by policy tests |
| `pnpm build:server` | PASS |
| Full `pnpm test` (local Windows) | 252 passed / 5 failed test files (5 tests): `app-shell`, `hire-screens`, `logistics-screens`, `market-screens`, `seller-screens` UI error-envelope tests; no changed file is imported by those tests; 2318 passed, 286 skipped. Treated as pre-existing local environment issue; staging CI unit/contract/policy/visual jobs passed |
| `pnpm test:api` (local) | FAILED in smoke: `server/dist/contracts/schemas.js` Zod enum initialization error under local shared node_modules resolution; no backend source was changed. Staging CI `build` smoke tests of compiled API/worker passed |
| PR #550 CI (`53284403594`, `53285570216`, `53286167907`) | All required gates PASS on final commit `f666bf5` |
| Merged staging CI `53286642294` | PASS |
| Staging deployment gate `53286642187` | PASS |
| Staging Fly deployment `53286642183` | PASS - migration preflight/apply/verify, API deploy, worker deploy, worker `/health/queue` smoke, API smoke, idle scale-down all succeeded |
| Protected branch guard `53286642226` | PASS |
| Staging worker health smoke on `2c76359` | PASS - `check-worker-health: OK - environment=staging releaseSha=2c763597f5ee9af112d9717f7eb7d1e03a06dc8b workerId=hivorr-worker-staging-80ee95dbe51d38-592 pending=0 deadLettered=0 ignored=0`; workflow logged `Staging worker is healthy on 2c763597...` |
| Staging API health (`https://hivorr-staging-api.fly.dev/v1/health/live`) | PASS - `status=ok`, `environment=staging`, `releaseSha=2c763597f5ee9af112d9717f7eb7d1e03a06dc8b` |

## 3. Independent specialist review

### Cycle 1 - initial findings (commit `4f01767`) and remediation (`de19f1a`/`f666bf5`)

All four independent specialist reviews ran after provider capacity recovered.

| Reviewer | Initial verdict | Blocking/findings | Disposition |
|---|---|---|---|
| `devops-platform-engineer` | CHANGES REQUESTED | F1 invalid bash probe quoting (Blocking); F2 missing pnpm install before `pg`-based preflights (Blocking/High); F3 no-op worker restore/implicit `success()`/undocumented worker-smoke failure rollback; F4-F7 monitor/env/Paystack runtime/residual notes | Fixed F1-F3 (probe helper `${...}` workflow usage, pnpm install before preflights, removed no-op worker restore, `failure() && steps.deploy.outcome == 'failure'`, runbook caveats); F4-F7 documented as prerequisites/residuals |
| `security-auditor` | APPROVE WITH MINOR | SEC-1 no automatic worker `RELEASE_SHA` rollback (Medium); SEC-2 preflight checks GitHub secrets/DB mode, not Fly runtime secret state (Medium); SEC-3 TLS `rejectUnauthorized: false` fallback + URL parse outside try; SEC-4 invalid `MAX_WEBHOOK_INBOX_BYTES` silently disables threshold | SEC-3 URL parse fixed, SEC-4 now exit 2, TLS CA fallback recorded as low residual; SEC-1 worker `--stage`/operator rollback documented, SEC-2 recorded as residual and runbook prerequisite; token scoping/flyctl digest pin noted |
| `code-reviewer` | APPROVE WITH MINOR | 1 invalid `--now` silently disables staleness check; 2 dangling/empty flags skip checks; 3 invalid storage threshold not reported; 4 URL parse outside try; 5 inbox ops TLS/timeout/last_error notes | 1-4 fixed in `f666bf5`; 5 documented as operational/low residual (last_error scope and no timeout/TLS configuration) |
| `test-reviewer` | APPROVE WITH MINOR | H1 job ordering asserted by text order not `needs`; H2 `pending > 0` with null `oldestPendingAt` passes; M1-M5 test gaps (environment mismatch, fresh/stale symmetric, CLI validation, Paystack branches, workflow assertions); LOW probe escaping/rollback assertions | H1 (`needs` block assertions) and H2 (policy fail-closed + test) fixed; M1-M4 test branches and probe escaping added; M5 workflow assertions strengthened (install/preflight placement, staging smoke after deploy, monitor cron/drift, empty-prev warning); remaining LOW notes accepted |

### Cycle 2 - re-review verdicts (final commit `f666bf5`)

| Reviewer | Verdict | Notes |
|---|---|---|
| `devops-platform-engineer` | APPROVE WITH MINOR | Confirmed F1-F7 resolved/documented; LOW-1 `--detach` restore effectiveness and LOW-2 empty-previous-SHA warning addressed in `f666bf5`/runbook; remaining INFO monitor operational assumptions documented, pre-existing hardcoded API smoke host noted |
| `security-auditor` | APPROVE WITH MINOR | Confirmed SEC-3 URL parse and SEC-4 fail-closed storage threshold resolved; SEC-1/SEC-2 remain documented residuals/conditions; no blocking security issue |
| `code-reviewer` | APPROVE | Confirmed findings 1-4 fixed with tests, no regressions |
| `test-reviewer` | APPROVE | Confirmed H1/H2 resolved, 67 checks pass, CI wiring confirmed (`ci.yml` runs `pnpm test:release`) |

No blocking findings remain. Residuals are recorded in section 4 and require founder disposition.

## 4. Residual conditions for founder disposition

These are non-blocking implementation residuals/operational conditions carried with P-1..P-4; none was exercised against production:

- **Production environment prerequisites (cannot be provisioned from repo):** GitHub `production` environment must define `FLY_API_TOKEN_API`, `FLY_API_TOKEN_WORKER`, `MIGRATOR_DATABASE_URL`, `WORKER_DATABASE_URL` (worker login), `DATABASE_URL` (API login), `PRODUCTION_DEPLOY_TARGET`, `PRODUCTION_SUPABASE_PROJECT_REF`, and `PAYSTACK_SECRET_KEY_LIVE` before the live-mode switch; confirm both Fly tokens are app-scoped and not shared; prefer pinning `flyio/flyctl` by digest rather than mutable tag (pre-existing pattern).
- **Monitor operational assumptions:** schedule runs from default branch; production environment must not require manual approval/wait-timer that would leave scheduled runs pending; an operator/notification path must watch failed Actions runs (a failed run does not send an external message); production worker must stay running/reachable; transient release drift between worker-before-API rollout and API deploy is expected and cleared by the next successful API promotion.
- **Paystack runtime secret state:** preflight checks GitHub secrets + DB active mode, not the actual Fly apps' secret set; stray `PAYSTACK_SECRET_KEY_TEST` on production Fly apps is not inspected (inert at runtime because selection is mode-based with no fallback); verify manually at go-live/rotation. `verify-paystack-key-mode.mjs` retains `rejectUnauthorized: false` fallback when `DATABASE_SSL_CA` is unset (consistent with pre-existing `verify-migration-history.mjs`); TLS CA enforcement is a low follow-up.
- **Rollback boundaries:** worker deploy uses `--stage`; failed worker deploy leaves the previous identity; successful worker deploy + failed smoke leaves worker on new image and requires manual operator rollback (no auto worker rollback). API deploy failure restores previous `RELEASE_SHA` via `--detach`; verify `/v1/health/live` and `/ready` and restart/manual rollback if restore did not take effect; empty previous SHA emits `::warning::` and requires manual verification; smoke failure after successful API deploy is operator-handled.
- **Inbox retention/ops tooling:** `webhook-inbox-ops.mjs` listing emits `last_error` (provider-supplied text) and has no explicit TLS/timeout configuration; listing requires migrator/owner credential; raw payload retention/no purge remains open (`DAT-34`/`AUD-35`); storage threshold is visibility/alert only.
- **Minor CLI nits:** empty-string numeric flags may parse as 0 (thresholds then fail validation); unknown/duplicate CLI flags are ignored; `buildWorkerHealthProbeCommand` default URL is fixed to `http://127.0.0.1:3001/health/queue`.
- **EP-02-044 residuals carried:** S-1 staging worker async runtime proof (real test-mode webhook through async inbox to posted deposit; requires Fly access/founder-held test key), raw payload retention/no purge, pre-signature provider read, post-buffer rate limit, replay actor audit via runbook, deposit-user vs system audit correlation, unrefreshed batch lease, shared retry budget, health aggregate cost.

## 5. Founder disposition

Founder explicit disposition **`Accept/close P-1..P-4 with residuals (Recommended)`** recorded 2027-01-02: P-1..P-4 accepted/closed as **`CLOSED - VERIFIED`** with the section 4 residuals/conditions carried as pre-production prerequisites/conditions. No production deployment, production secret change, production data access or real money movement was performed; no production/G4 approval; EP-05 not opened; `G4-009` remains `OPEN`/carried; EP-04 remains Closed through G5 with tally 24 Met / 0 Partial / 0 N/A / 0 Unmet.
