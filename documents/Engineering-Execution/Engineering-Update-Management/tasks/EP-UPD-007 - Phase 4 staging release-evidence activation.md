# EP-UPD-007 - Phase 4 staging release-evidence activation

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-007` |
| **Task title** | Phase 4 staging release-evidence activation |
| **Parent programme** | Engineering Update Management - Phase 4 operational activation |
| **Priority** | Medium |
| **GOV-09 class** | `[REVIEW]` - staging deployment workflow secret staging and preflight wiring for read-only GitHub evidence capture |
| **Execution order** | After `EP-UPD-006` |
| **Governing plan** | Engineering Update Management founder-approved Phase 4 scope / staging activation direction 29 December 2026 |
| **Phase record** | `documents/Engineering-Execution/Engineering-Update-Management/Founder-Decisions.md` |
| **Risk level** | Medium - changes staging deployment workflow secret propagation; no production workflow change, no GitHub write authority |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `test-reviewer`, `devops-platform-engineer` (additional) |
| **Selection rationale** | Staging deployment workflow change matches the Infrastructure/Cloudflare/deployment matrix row: `architecture-reviewer` and `security-auditor` are required, with `code-reviewer` for the implementation/workflow change and `test-reviewer` for workflow verification/tests. `devops-platform-engineer` is added for Fly staging secret lifecycle, activation and recovery review. No DB/API/UI/schema change, production activation, financial, AI or business-policy change, so database, UI, financial, AI and business-domain specialists are not required. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope (files, requirements, risk context, revision/diff) | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Mandatory review of staging workflow wiring, tests, docs and scope at reviewed commit(s). | n/a |
| `architecture-reviewer` | Deployment/environment architecture, staging workflow boundary, no-production scope, integration consistency at reviewed commit(s). | n/a |
| `security-auditor` | Token/secrets handling, fail-closed preflight, no secret echo/API exposure, no production/GitHub write expansion at reviewed commit(s). | n/a |
| `test-reviewer` | Static workflow regression tests, validation bounds, secret-leak assertions and coverage at reviewed commit(s). | n/a |
| `devops-platform-engineer` | Additional review: Fly staging `--stage` semantics, scale-to-zero/start path, rotation and deactivation/recovery at reviewed commit(s). | n/a |

Planning consultations are advisory records only and never substitute for post-implementation independent review. No matrix-required specialist is omitted.

## 2. Objective

Wire optional `ENGINEERING_GITHUB_*` staging configuration through `deploy-fly-staging.yml` so operator-supplied GitHub `staging` environment secrets/variables can enable the read-only Phase 4 release-evidence worker on `hivorr-staging-worker`, with fail-closed preflight, worker-only staging, documented activation/deactivation steps and no production or GitHub write authority.

## 3. Background and requirements

Phase 4 `EP-UPD-006` implemented read-only GitHub release-evidence capture but intentionally did not modify deployment workflows. Staging activation is now separately authorised so staging capture can be enabled for verification without granting production activation.

| ID | Requirement | Source |
|---|---|---|
| R-01 | Preflight optional GitHub configuration in staging deploy with valid syntax/ranges and fail closed on partial required trio. | EP-UPD-006 known boundary, founder staging activation direction |
| R-02 | Stage `ENGINEERING_GITHUB_*` values only on `hivorr-staging-worker` when repository, token and founder login are all supplied; never echo token values or place them on the API app. | EP-UPD-006 / security |
| R-03 | Keep disabled-by-default behaviour when values are absent and preserve existing Telegram/staging deployment behaviour. | EP-UPD-006 |
| R-04 | Add workflow regression tests and update runbook/README/records for staging activation, rotation and disabling. | Governance / testing standards |
| R-05 | No production workflow/secrets activation, no GitHub write/promotion authority, no retention changes. | Scope / founder boundary |

## 4. Scope and exclusions

### 4.1 Included

- `.github/workflows/deploy-fly-staging.yml` staging preflight and worker secret staging only.
- `tests/ci-pipeline.test.ts` workflow regression assertions.
- Operations runbook, README, architecture integration note, founder/task/execution records.

### 4.2 Excluded

- Production workflow/secret activation.
- Creating or storing actual GitHub token/secret values in the repository or chat.
- Changes to Phase 4 worker/adapter/schema/API/UI code.
- GitHub writes, promotion/dispatch/deployment authority, retention deletion.

## 5. Dependencies

- **Task dependencies:** `EP-UPD-006` completed/merged (`b2e71ee`, evidence `500284e`); staging workflow currently at `500284e`.
- **Decisions:** Founder authorised staging activation ("let do it") on 29 December 2026; actual GitHub `staging` environment secret/variable values are operator-supplied after workflow merge.
- **Evidence rule:** dependency is satisfied by committed/merged records and workflow history, not a status sentence.

## 6. Implementation plan

1. Read the task document, founder decisions, runbook, existing staging workflow and config schema.
2. Add fail-closed `ENGINEERING_GITHUB_*` preflight validation in `.github/workflows/deploy-fly-staging.yml`.
3. Stage the optional values on `hivorr-staging-worker` only when the required trio is present, without secret echo or API exposure.
4. Add workflow assertions in `tests/ci-pipeline.test.ts` and update runbook/README/architecture/records.
5. Run checks, independent reviews, remediation/second reviews, final verification and founder completion approval.

## 7. Existing components and reusability

| Component | Use or reason not reused |
|---|---|
| `.github/workflows/deploy-fly-staging.yml` preflight/secret staging pattern | Extended existing optional Telegram preflight/staging pattern with GitHub-specific validation and worker-only staging. |
| `server/src/config.ts` and `server/src/integrations/github/github.adapter.ts` | Existing Phase 4 schema/adapter define the validation bounds/patterns mirrored by workflow preflight; no runtime code change needed. |
| `scripts/flyctl-ci.sh`, `scripts/staging-start.ps1`, `scripts/staging-stop.ps1` | Reused existing Fly secret staging and staging worker start/stop tooling. |
| `tests/ci-pipeline.test.ts` | Extended existing static workflow regression suite. |

## 8. Expected affected files

- `.github/workflows/deploy-fly-staging.yml` - GitHub preflight/secret staging wiring.
- `tests/ci-pipeline.test.ts` - workflow regression assertions.
- `documents/Engineering-Execution/Engineering-Update-Management/OPERATIONS-RUNBOOK.md` - staging activation/rotation/disable instructions.
- `documents/Engineering-Execution/Engineering-Update-Management/README.md` - records index.
- `documents/Engineering-Execution/Engineering-Update-Management/Founder-Decisions.md` - staging activation direction/completion.
- `documents/Context/ARCHITECTURE.md` - integration boundary update.
- `documents/Engineering-Execution/Engineering-Update-Management/tasks/EP-UPD-007 - Phase 4 staging release-evidence activation.md` and `execution-records/EP-UPD-007.md` - task/execution records.

## 9. Acceptance criteria

- Staging preflight fails closed when GitHub configuration is partial or malformed and validates optional numeric bounds.
- Staging Fly secret step stages GitHub values on `hivorr-staging-worker` only when all three required values exist, without echoing secrets or staging on the API app.
- Absent configuration leaves the worker disabled and does not fail deploy; staging remains scaled to zero until started.
- Workflow tests, lint/boundary/migration/docs/config/typecheck and relevant gates pass; independent reviews have no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings.
- Operator actions to add actual secret values and run the staging smoke test are clearly documented.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | R-01-R-05 implemented within scope | Execution record summary/diff |
| DoD-02 | Required targeted/full checks pass and results recorded | Command output in execution record |
| DoD-03 | All matrix-required and selected specialists complete independent review on final revision; no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings; LOW/INFO recorded | Specialist reports and verdicts in execution record |
| DoD-04 | Execution record/task status updated and explicit founder completion approval recorded before `COMPLETED` | Approval reference in execution record/Founder-Decisions |

## 11. Testing and verification requirements

- Targeted `pnpm vitest run tests/ci-pipeline.test.ts`.
- `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations`, `pnpm docs:check`, `pnpm config:check`, `pnpm test:gates`, `pnpm security:secrets`, `pnpm format:check`.
- Relevant broader verification gates where workflow/docs changes could affect them (`test:contracts`, topology/release gates, full suite as appropriate for final verification).
- Record actual results, skips and limitations in the execution record.

## 12. Security and regression considerations

Token remains worker-only, read-only and never logged/echoed. Non-secret repository/founder login and tuning values use environment variables; token uses environment secret. Production workflow is untouched. Deactivation requires removing GitHub values and unsetting stale staged Fly secrets (staging secret staging is snapshot-based). No GitHub write or promotion authority is added. `ENGINEERING_GITHUB_FOUNDER_LOGIN` must match `FOUNDER_GITHUB_LOGIN` to keep approval correlation aligned with the release gate.

## 13. Independent specialist review requirements

- Mandatory independent review by `code-reviewer` for every implementation task.
- `architecture-reviewer` and `security-auditor` required by the Infrastructure/Cloudflare/deployment matrix row; `test-reviewer` required for CI/deployment verification/test changes. `devops-platform-engineer` selected as additional operational reviewer.
- Reviews are read-only and bound to the reviewed commit; remediation followed by second/final confirmation from relevant specialists.
- No unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings; LOW/INFO recorded.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `IN_PROGRESS` |
| **Execution date** | 29 December 2026 |
| **Execution record** | `documents/Engineering-Execution/Engineering-Update-Management/execution-records/EP-UPD-007.md` |
| **Specialist review completion** | Initial reviews on `1e9217e` complete: code-reviewer CHANGES REQUIRED, security-auditor PASS, test-reviewer CHANGES REQUIRED, devops-platform-engineer PASS; architecture-reviewer added and pending; remediation in progress |
| **Specialist verdicts** | `code-reviewer`: CHANGES REQUIRED; `security-auditor`: PASS; `architecture-reviewer`: pending; `test-reviewer`: CHANGES REQUIRED; `devops-platform-engineer`: PASS (additional) |
| **Conditions / dispositions** | Remediating code-reviewer/task-doc and test assertions; second/final confirmation pending |
| **Accepted residual risks** | Pending final review/approval |
| **Founder approval** | Direction authorised 29 December 2026 ("let do it"); completion approval pending |
| **Blocked by** | None |
| **Notes** | Actual GitHub staging token/secret/variable values remain operator-supplied after merge |
