# G4-009 EP-02-044 - Production Release-Pipeline Hardening (P-1..P-4) Task

| Field | Value |
|---|---|
| **Register item** | `G4-009` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` (EP-02-044 recorded production pre-conditions P-1..P-4) |
| **Task** | Implement P-1..P-4 release-pipeline/observability hardening in repository/CI/workflow/docs only: production worker promotion/verification, Paystack key/mode preflight, production migration-before-deploy gate, production alerts/retention/rollback procedure |
| **Status** | `CLOSED - VERIFIED` under founder explicit disposition `Accept/close P-1..P-4 with residuals (Recommended)` (2027-01-02) with recorded residuals/conditions in `G4-009-EP-02-044-RELEASE-HARDENING-EXECUTION.md` section 4 - authorised by founder instruction `Implement P-1..P-4 release hardening (Recommended)`; review capacity restored per founder selection `Fix review capacity, then review/merge (Recommended)`; PR #550 merged to staging `2c763597f5ee9af112d9717f7eb7d1e03a06dc8b` and staging deploy/worker smoke verified; no production deployment/secrets execution; `G4-009` remains `OPEN` |
| **Date** | 2027-01-02 |
| **Governing references** | `G4-009-EP-02-044-EXECUTION.md` §4 (P-1..P-4), §5; `G4-009-EP-02-044-REPLAY-RUNBOOK.md`; `RELEASE_PIPELINE.md`; `SECRET_MANAGEMENT.md`; `deploy-production.yml`; `deploy-fly-staging.yml`; `PRODUCTION-RELEASES.md`; `Database-Migration-and-Supabase-Data-API-Rules.md`; `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 |

## 1. Objective

Close the repository-side gaps recorded when EP-02-044 closed, without touching production or production secrets:

- **P-1:** promote and verify the production worker on the same staging-built image/release SHA before API promotion, with worker `/health/queue` release/inbox identity smoke.
- **P-2:** preflight production Paystack key/mode consistency (forbid test key in production, require live key for active live mode, forbid live key/mode in staging) and stage the live key to both API and worker when supplied; no key values printed.
- **P-3:** refuse production promotion unless the release migrations are already applied with matching checksums.
- **P-4:** add production worker queue monitoring (scheduled read-only workflow + reusable health policy/check script), inbox storage/threshold reporting, and updated alerting/retention/rollback runbook procedures.

## 2. Requirements

| ID | Requirement |
|---|---|
| R-01 (P-1) | `deploy-production.yml` has `deploy-worker` needing `promote-release`, requires `FLY_API_TOKEN_WORKER` and worker target (default `hivorr-production-worker`), verifies worker DB role/backend target, deploys same `registry.fly.io/hivorr-staging-api:staging-<sha>` image with `fly.production.worker.toml`, stamps `RELEASE_SHA`/optional live Paystack key, and smokes private `/health/queue` with `check-worker-health.mjs --expect-sha <sha> --environment production`. `deploy-api` needs `deploy-worker` so API promotion cannot complete if worker deploy/verification fails. |
| R-02 (P-2) | Add pure `evaluatePaystackKeyPreflight` policy + `verify-paystack-key-mode.mjs` (DB active provider/mode via migrator credential; prints no key values). Production forbids `PAYSTACK_SECRET_KEY_TEST`, active live mode requires `PAYSTACK_SECRET_KEY_LIVE` (`sk_live_`), live key is allowed while mode is test for staged go-live; staging forbids live key/mode. `promote-release` runs preflight; API/worker deploy steps stage `PAYSTACK_SECRET_KEY_LIVE` when supplied to both apps. Export FLY_API_TOKEN_WORKER requirement documented. |
| R-03 (P-3) | `promote-release` verifies release migrations are already applied/checksums via `verify-migration-history.mjs` with production migrator credential (and verifies target) before deploy; pending/drift refuses promotion. |
| R-04 (P-4) | Add pure `evaluateWorkerHealth` policy + `check-worker-health.mjs` CLI (file/url/json; release/environment/dead-letter/oldest-pending thresholds; no payload output); scheduled `.github/workflows/monitor-production-worker.yml` every 15 minutes compares worker release to production API release and alerts by failure on dead-letter/backlog/drift/unreachable; `webhook-inbox-ops.mjs` reports storage rows/bytes and optional `MAX_WEBHOOK_INBOX_BYTES` threshold. Update runbook/RELEASE_PIPELINE/SECRET_MANAGEMENT with alerting, retention, rollback and token/key procedures. |
| R-05 | Static tests in `scripts/test-release-pipeline.mjs` cover policy logic and workflow wiring/order; existing CI/contract/security gates pass; staging deploy workflow smokes worker `/health/queue` release/inbox before scaling to idle; independent specialist reviews and staging CI/deploy verification; no production deployment/secrets, no production/G4 approval. |

## 3. Scope

### Included
- `.github/workflows/deploy-production.yml`, `.github/workflows/deploy-fly-staging.yml`, new `.github/workflows/monitor-production-worker.yml`.
- `scripts/lib/paystack-key-preflight.mjs`, `scripts/verify-paystack-key-mode.mjs`, `scripts/lib/worker-health-policy.mjs`, `scripts/check-worker-health.mjs`, `scripts/webhook-inbox-ops.mjs` storage reporting, `scripts/test-release-pipeline.mjs` tests.
- `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-009-EP-02-044-REPLAY-RUNBOOK.md`, `RELEASE_PIPELINE.md`, `SECRET_MANAGEMENT.md`, task/execution records, register change log.

### Excluded
- Executing any production workflow, production deployment, production secret read/write, Fly production change or production database access; real money movement.
- Changing production topology/apps/billing; new production secrets actually being provisioned (founder/operator action required).
- Any code change to EP-02-044 inbox/runtime behavior beyond operational scripts/docs; `G4-009` acceptance/closure; EP-05 opening; carried `G4-011`/`G4-013`/`G4-014` items.

## 4. Planned verification and review

- `pnpm test:release`, `test:gates`, `test:push-protection`, `test:topology`, `test:main-approval`, `config:check`, `topology:verify`, `lint`, `typecheck`, `format:check`, `docs:check`, `security:secrets`, `test:contracts`, `build:server`; workflow YAML parse; targeted CLI checks for `check-worker-health.mjs`.
- Independent reviews: `devops-platform-engineer` (release/monitoring/rollback/token/secrets correctness and workflow order), `security-auditor` (key handling/preflight, secret exposure, production gating), `code-reviewer` (scripts/workflow correctness/error handling), `test-reviewer` (policy/CLI/workflow-wiring tests and gaps).
- Merge PR to staging, verify staging CI/deploy; staging workflow worker health smoke exercises the new SSH/health check on `hivorr-staging-worker` (no production execution). Ask founder for separate P-1..P-4 completion/closure disposition.

## 5. Current status

| Field | Value |
|---|---|
| **Status** | `CLOSED - VERIFIED` (founder disposition `Accept/close P-1..P-4 with residuals (Recommended)`, 2027-01-02) |
| **Execution record** | `G4-009-EP-02-044-RELEASE-HARDENING-EXECUTION.md` |
| **PR / merge** | PR #550 https://github.com/Oludammy2030/Hivorr/pull/550 merged to `staging` as `2c763597f5ee9af112d9717f7eb7d1e03a06dc8b` (2027-01-02T10:47:06Z) |
| **Reviews** | Final verdicts on `f666bf5`: DevOps APPROVE WITH MINOR; Security APPROVE WITH MINOR; Code APPROVE; Test APPROVE; no blocking findings |
| **Staging evidence** | PR CI `53284403594`/`53285570216`/`53286167907`, merged CI `53286642294`, deployment gate `53286642187`, Fly deployment `53286642183`, protected branch guard `53286642226` all success; worker `/health/queue` smoke passed on `2c76359` (`environment=staging`, expected SHA, `pending=0 deadLettered=0 ignored=0`); staging API `/v1/health/live` returned `releaseSha=2c763597f5ee9af112d9717f7eb7d1e03a06dc8b` |
| **Founder approval** | Implementation/static tests/review/staging CI authorised (`Implement P-1..P-4 release hardening (Recommended)`, 2027-01-02; review capacity per `Fix review capacity, then review/merge (Recommended)`); acceptance/closure granted via explicit disposition `Accept/close P-1..P-4 with residuals (Recommended)` (2027-01-02) with recorded residuals/conditions in execution record section 4; production execution excluded |
