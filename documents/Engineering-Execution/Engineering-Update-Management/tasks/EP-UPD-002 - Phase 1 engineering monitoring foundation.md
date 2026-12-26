# EP-UPD-002 — Phase 1 Engineering Monitoring Foundation

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-002` |
| **Task title** | Engineering Update Management Phase 1 monitoring foundation |
| **Parent programme** | Engineering Update Management - Phase 1 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` - new module, schema/RLS, worker external integrations, CI supply-chain gates and Control Portal view |
| **Risk level** | High: new database schema, new external-source adapters, new worker jobs and CI gates |
| **Execution order** | After `EP-UPD-001` |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `test-reviewer`, `database-reviewer`, `devops-platform-engineer`, `product-ux-reviewer` |
| **Selection rationale** | New module/schema and worker architecture require architecture, database and DevOps review; external fetches, RLS, grants and CI tools require security review; tests/RLS/worker need test review; Control Portal UI requires product/UX review. `financial-systems-reviewer`, `ai-systems-reviewer` and `business-domain-reviewer` are not selected: no financial logic, AI runtime/model or business policy/lifecycle is introduced. |

## 2. Objective

Introduce a read-only Phase 1 engineering monitoring foundation: an `engineering` module and schema,
SBOM-backed component inventory, official-source observation of OSV advisories and npm latest
releases through lease-protected worker jobs, a capability-gated read-only Control Portal view, and
pinned CI checks using Syft, OSV-Scanner, Gitleaks and Trivy.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Add `engineering` module and owned PostgreSQL schema with forced RLS and least-privilege API/worker grants. | D-UPD-01, Phase 1 scope |
| R-02 | Ingest CycloneDX SBOM data idempotently into components/current installations with provenance and no version assumptions. | Phase 1 scope |
| R-03 | Fetch official OSV advisory data for npm installations; retain withdrawn status so source lag is not shown as active. | Phase 1 scope |
| R-04 | Fetch official npm registry latest release metadata; show unknown update state when comparison/evidence is missing. | Phase 1 scope |
| R-05 | Run source jobs through lease-protected worker jobs; persist source health, run history and sanitized failures. | Phase 1 scope |
| R-06 | Expose one read-only Control Portal snapshot behind `admin.engineering.read` and control audience. | Phase 1 scope |
| R-07 | Pin Syft, OSV-Scanner, Gitleaks and Trivy by image digest in CI; fail High/Critical OSV, secrets and config findings. | Founder default, 26 December 2026 |
| R-08 | No installation, approval, deployment, Telegram, AI runtime or automatic change action. | Founder scope |

## 4. Scope and exclusions

Included: Phase 1 read-only monitoring foundation listed above; Phase 1 defaults (Founder accountable
for all categories, no automatic deletion).

Excluded: Phase 2 scoring/approval queue; Phase 3 Telegram; Phase 4 deployment/rollback evidence;
container image scanning; automated dependency updates; new paid services.

## 5. Dependencies

`EP-UPD-001` (dependency audit hygiene); clean baseline `ee416f3`; founder approval "approve both"
(26 December 2026); Node 22/pnpm 10.34.9; local disposable PostgreSQL 17 for database tests.

## 6. Implementation plan

1. Add schema/tables/RLS/grants/import function migration and capability seed.
2. Add `engineering` module domain/service/controller and register in API.
3. Add CycloneDX parser, SBOM import CLI, official-source adapters and lease-backed worker.
4. Add Control Portal section and read-only snapshot view.
5. Add OpenAPI contract, boundary/allow-list updates, CI tooling and tests.
6. Run checks, update records, obtain independent reviews and founder completion approval.

## 7. Existing components reused

| Component | Reuse |
|---|---|
| Modular monolith and NestJS/Fastify controller patterns | New `engineering` module and controller |
| `platform.uuidv7`, `platform.audit_log` schema conventions, forced RLS and explicit grants | New schema follows existing database controls |
| Existing worker process and lease/retry patterns | New `EngineeringMonitorWorker` runs beside existing jobs |
| Existing Control Portal shell, `.panel`/`.ops-grid`/table styles and capability-aware nav | New read-only Engineering Update Management section |
| `admin.engineering.read` governance permission model | New permission seeded for founder, governance_admin and auditor |
| Existing pinned action SHAs and `artifacts/` handling | CI steps use digest-pinned tool images and upload the SBOM |

## 8. Expected affected files

New: `supabase/migrations/20261226000400_engineering_create_monitoring_tables.sql`,
`server/src/modules/engineering/{index,engineering,engineering.service}.ts`,
`server/src/api/engineering.controller.ts`,
`server/src/integrations/engineering/{index,sources}.ts`,
`server/src/worker/engineering-monitor-{repository,worker}.ts`,
`apps/control/src/EngineeringUpdatePage.tsx`, `scripts/lib/cyclonedx.mjs`,
`scripts/engineering-sbom-import.mjs`, `scripts/check-engineering-osv.mjs`, `.gitleaks.toml`,
engineering tests and workstream records.

Modified: `server/src/app.module.ts`, `server/src/worker.ts`, `server/src/domain/capabilities.ts`,
`packages/shared/src/capabilities.ts`, `server/src/contracts/schemas.ts`,
`server/src/openapi/{operations,schemas}.ts`, generated OpenAPI/client, `apps/control/src/{App,api,routes}.tsx/ts`,
`package.json`, `scripts/lint-boundaries.mjs`, `scripts/test-db-migrations.mjs`,
`tests/{workspace-contracts,module-boundaries,geo-boundaries,openapi-route-coverage}.test.ts`,
`supabase/schema-baseline.txt`, `.github/workflows/ci.yml`.

## 9. Acceptance criteria

- A fresh PostgreSQL 17 database applies all migrations, all nine `engineering` tables force RLS,
  capability is seeded and worker import succeeds while an unauthorised API identity sees zero rows.
- A CycloneDX SBOM normalises deterministically and `engineering.import_sbom` is idempotent.
- OSV and npm adapters use fixed HTTPS origins, bounded timeouts, no redirects, sanitized error
  codes; withdrawn advisories stay withdrawn.
- Worker leases prevent duplicate jobs; failed source sync updates source health and schedules retry.
- `GET /v1/control/engineering/overview` requires control audience + `admin.engineering.read`, is
  read-only and returns unknown update state explicitly.
- CI contains digest-pinned Syft, OSV-Scanner, Gitleaks and Trivy steps; OSV gate fails High/Critical,
  Gitleaks config is narrowed to synthetic docs/tests/E2E keys, Trivy config scan has no High/Critical
  Dockerfile finding.
- Typecheck, lint, boundaries, tests, migration lint/database tests, build, contract/OpenAPI checks
  pass except recorded pre-existing/flaky baseline failures.

## 10. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | Requirements R-01-R-08 implemented within scope. | Execution record files/tests |
| DoD-02 | Targeted and project checks pass; baseline/flaky results recorded. | Execution record §6 |
| DoD-03 | Independent specialist reviews recorded and findings resolved/handled. | Execution record §8-§10 |
| DoD-04 | Founder completion approval recorded. | Execution record §14 |

## 11. Security and regression considerations

New external-source calls are fixed-origin HTTPS, GET/POST only, redirect-refused, timeout-bound and
never include credentials. Worker errors are stable codes, not upstream bodies. Worker role cannot
read auth/finance tables; API role cannot write engineering tables and RLS repeats the capability
check. `updateAvailable` is nullable and unknown is displayed explicitly. Withdrawn advisories are
retained separately. No money, identity, approval or deployment path is touched.
