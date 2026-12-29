# EP-UPD-006 - Phase 4 read-only GitHub release-evidence integration

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-006` |
| **Task title** | Phase 4 read-only GitHub release-evidence integration |
| **Parent programme** | Engineering Update Management - Phase 4 |
| **Priority** | Medium |
| **GOV-09 class** | `[REVIEW]` - new read-only external GitHub integration, schema/RLS/grants, worker scheduling, API/OpenAPI and Control Portal evidence surface |
| **Risk level** | Medium - reads GitHub release/deployment evidence using a scoped read-only token; no GitHub write, promotion or deployment authority |
| **Execution order** | After `EP-UPD-001`-`EP-UPD-005` |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer` |
| **Selection rationale** | New GitHub API client and worker configuration require code, architecture, security, test and DevOps review; new table/RLS/grants/lease require database review. No new Control Portal form or visual identity change beyond a read-only evidence tab, so `ui-ux-product-experience-specialist` is not required; no financial, AI or business-policy change, so financial/AI/business reviewers are not required. |

## 2. Objective

Capture bounded, immutable, read-only evidence from GitHub release/deployment activity and surface it in Control Portal so release decisions can be correlated with GitHub's deployment authority. GitHub remains the production deployment authority; this task adds no promotion, approval, dispatch, deployment or automated-change action.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Add `engineering.release_evidence` with forced RLS, least-privilege API/worker grants and immutable append-only evidence rows bounded to 16 KB payload. | D-UPD-02, database rules |
| R-02 | Add an optional read-only GitHub client/worker job `engineering_release_evidence` configured by worker-only GitHub repository, read-only token and founder login secrets/vars; unset configuration disables the worker without affecting API/other workers. | D-UPD-04 |
| R-03 | Capture bounded evidence for successful staging deployment gate runs, release-candidate issues, matching founder `/approve-release <sha>` comments and production deployment runs; never write to GitHub. | D-UPD-04 |
| R-04 | Surface bounded release-evidence rows in the engineering overview API/OpenAPI/client and a read-only Control Portal Release evidence tab with truthful no-promotion wording. | D-UPD-04 |
| R-05 | Do not add GitHub writes, release promotion, workflow dispatch, production Telegram activation, retention deletion, AI, or automated update/install/deploy authority. | Phase 4 scope |
| R-06 | Update operations runbook, architecture/API-19 integration record, founder decisions/README and task/execution records. | Governance |
| R-07 | Add adapter/worker/config/DB/API/UI/contract tests covering disabled mode, fixed origin/auth safety, correlation/dedupe, RLS/grants/immutability and bounded lists. | Engineering standards |

## 4. Scope and exclusions

Included: migration `supabase/migrations/20261229000100_engineering_add_release_evidence.sql`, GitHub read-only adapter, release-evidence repository/worker, config/contract/`.env.example`, worker bootstrap, overview API/contracts/OpenAPI/client, Control Portal Release evidence tab, DB assertions, tests, schema baseline, docs and records.

Excluded: GitHub writes, dispatching workflows, modifying release/production workflows, production Telegram activation or its secrets, production deployment, retention periods, dependency upgrades, AI runtime and any installation/automation authority.

## 5. Dependencies

Completed `EP-UPD-001`-`EP-UPD-005`; GitHub REST API `https://api.github.com`; optional worker-only `ENGINEERING_GITHUB_TOKEN`, `ENGINEERING_GITHUB_REPOSITORY`, `ENGINEERING_GITHUB_FOUNDER_LOGIN` configuration; existing staging/production release workflow names and release-candidate issue label.

## 6. Affected files

New: migration `20261229000100_engineering_add_release_evidence.sql`, `server/src/integrations/github/*`, `server/src/worker/engineering-release-evidence-{repository,worker}.ts`, tests for GitHub adapter/worker repository/worker.

Modified: `server/src/config.ts`, `server/src/worker.ts`, `package.json`, `config/configuration-contract.json`, `.env.example`, engineering service/controller/contracts/openapi/client, `apps/control/src/{api,EngineeringUpdatePage}.tsx/ts`, `supabase/schema-baseline.txt`, `scripts/test-db-migrations.mjs`, operations runbook, architecture, founder decisions, README, task/execution records.

## 7. Acceptance criteria

- Unconfigured GitHub repository/token/founder login disables only the release-evidence worker; no GitHub network call is made.
- With configuration, the worker claims the `engineering_release_evidence` lease, reads fixed-origin GitHub endpoints, captures the four evidence categories with deterministic dedupe and immutable bounded rows, and never logs/saves the token.
- Overview API returns bounded recent release evidence; Control Portal shows a read-only Release evidence tab with source links and truthful read-only wording.
- Forced RLS, least-privilege grants, immutability trigger, bounded constraints and job lease are asserted by DB tests.
- No GitHub write/promotion/deploy authority is added.
- Full checks pass and independent specialist reviews have no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings.

## 8. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01-R-07 implemented within scope | Execution record |
| DoD-02 | Targeted/full checks and DB migrations pass | Execution record |
| DoD-03 | Independent specialist reviews recorded and findings resolved | Execution record |
| DoD-04 | Explicit founder completion approval recorded | Execution record |

## 9. Security and regression considerations

The GitHub integration is read-only. Token is worker-only, fixed `https://api.github.com` origin, redirects refused, response reads bounded, token never logged or stored in evidence/DB. GitHub payloads are sanitised into bounded evidence rows (no raw token, no unbounded API bodies). API evidence read requires `admin.engineering.read`; worker has insert-only access plus the bounded append function on `release_evidence`; no update/delete grant; rows immutable. No changes to release/production workflows or existing monitoring/decision/Telegram paths.
