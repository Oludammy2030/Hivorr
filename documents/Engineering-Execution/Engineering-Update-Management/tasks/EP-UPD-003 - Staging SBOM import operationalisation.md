# EP-UPD-003 — Staging SBOM import operationalisation

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-003` |
| **Task title** | Staging SBOM import operationalisation |
| **Parent programme** | Engineering Update Management — Phase 1 operationalisation |
| **Priority** | Medium |
| **GOV-09 class** | `[REVIEW]` — adds a manual CI workflow that writes SBOM inventory to the staging database |
| **Risk level** | Standard with security/operations impact (staging-only database write via least-privilege worker role) |
| **Execution order** | After completed `EP-UPD-001`/`EP-UPD-002`; Phase 2 follows separately |
| **Selected specialists** | `code-reviewer` (mandatory), `security-auditor`, `devops-platform-engineer`, `test-reviewer` |
| **Selection rationale** | The change adds a manually dispatched staging workflow using pinned Syft, verifies the database target, and imports a CycloneDX SBOM through the existing least-privilege worker CLI. `code-reviewer` is mandatory; `security-auditor` verifies target isolation, secret use, least-privilege and no production path; `devops-platform-engineer` verifies workflow safety, pinned tooling and operational semantics; `test-reviewer` checks CI contract coverage. `architecture-reviewer`, `database-reviewer`, `product-ux-reviewer`, `financial-systems-reviewer`, `ai-systems-reviewer` and `business-domain-reviewer` are not required: no module/schema/role change, no schema/RLS change, no UI change, no financial/AI/business-policy change. |

## 2. Objective

Provide a manually dispatched, staging-only workflow that generates a CycloneDX SBOM with the already-pinned Syft image and imports it into the staging `engineering` inventory using the existing `engineering:sbom-import` CLI and staging `WORKER_DATABASE_URL`. This operationalises the completed Phase 1 foundation for staging without wiring automatic production ingestion or deployment actions.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Add a `workflow_dispatch` operation on the existing staging deployment workflow that runs only when explicitly requested with `import_sbom=true`. | Phase 1 operationalisation |
| R-02 | Verify the target database belongs to the staging Supabase project before writing. | `verify-backend-target.mjs` / deployment isolation |
| R-03 | Use the same pinned Syft digest and safe container flags as CI; generate the SBOM from the staging commit. | Phase 1 default |
| R-04 | Import only through `pnpm engineering:sbom-import` using `WORKER_DATABASE_URL` with `--environment staging`, current commit SHA and run-scoped source reference. | EP-UPD-002 runbook |
| R-05 | Do not add production ingestion, automatic import on push, installation, approval or deployment actions. | Founder Phase 1 scope |
| R-06 | Update the operations runbook and add CI contract assertions for the workflow guard, staging environment and pinned tool. | Governance hygiene |

## 4. Scope and exclusions

Included: `deploy-fly-staging.yml` manual input/job, `tests/ci-pipeline.test.ts` contract assertion, `OPERATIONS-RUNBOOK.md` operator instructions, task and execution records.

Excluded: production workflow/secrets, automatic ingest on push, migration, schema/RLS/grants change, application code, worker scheduling, Telegram, approval engine, dependency upgrades.

## 5. Dependencies

Completed `EP-UPD-002` and `EP-UPD-001`; staging environment secrets `WORKER_DATABASE_URL` and variables `SUPABASE_PROJECT_REF`/`STAGING_SUPABASE_PROJECT_REF`/`PRODUCTION_SUPABASE_PROJECT_REF`; pinned Syft image digest `sha256:1be4f32a53fdf0e20751603b88a26853044648089a017cc5cad7f5778a9fda03`.

## 6. Implementation and affected files

- `.github/workflows/deploy-fly-staging.yml` — `workflow_dispatch.inputs.import_sbom` boolean; `import-sbom` job (`needs: deploy`, `environment: staging`, manual input guard) that verifies target, runs pinned Syft, and imports the SBOM via CLI.
- `tests/ci-pipeline.test.ts` — asserts the job is dispatch/input gated, targets the staging environment, uses the pinned Syft digest, `verify-backend-target.mjs`, `WORKER_DATABASE_URL`, and `engineering:sbom-import`.
- `documents/Engineering-Execution/Engineering-Update-Management/OPERATIONS-RUNBOOK.md` — operator instructions for the manual staging import.
- Task/execution records under the workstream.

## 7. Acceptance criteria

- No push-triggered change: the import job runs only for `workflow_dispatch` with `inputs.import_sbom == true`; normal staging deploys remain unchanged.
- Target check rejects a non-staging/mismatched database before import; job has no access to production environment secrets and uses only `environment: staging`.
- Syft digest, `no-new-privileges`, `--cap-drop=ALL`, read-only source mount and writable artifacts directory are present.
- CLI uses `WORKER_DATABASE_URL` (never `DATABASE_URL`), `--environment staging`, `$GITHUB_SHA`, run-scoped source reference and a named importer.
- Runbook explains manual dispatch and limitations; CI contract tests pass.
- No production database write or automatic ingestion path is added.

## 8. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01–R06 implemented within scope | Execution record |
| DoD-02 | Focused CI contract tests and repository checks pass | Execution record |
| DoD-03 | Independent specialist reviews recorded; findings resolved/accepted | Execution record |
| DoD-04 | Explicit founder completion approval recorded | Execution record |

## 9. Security and regression considerations

The job is staging-only and manual; uses GitHub `staging` environment secrets; validates the target project before writing; runs `engineering:sbom-import` with `WORKER_DATABASE_URL` and never `DATABASE_URL`; no production environment, auto-import, package install, approval or deployment action is added. SBOM artifact is workspace-local and not uploaded or committed; the container writes only to the staging database through the existing validated function. Operator must still confirm in staging that the migration role can execute `engineering.import_sbom` under forced RLS as recorded in the runbook.
