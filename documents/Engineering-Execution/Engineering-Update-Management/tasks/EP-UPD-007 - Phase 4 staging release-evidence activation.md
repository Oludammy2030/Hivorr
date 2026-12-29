# EP-UPD-007 - Phase 4 staging release-evidence activation

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-007` |
| **Task title** | Phase 4 staging release-evidence activation |
| **Parent programme** | Engineering Update Management - Phase 4 operational activation |
| **Priority** | Medium |
| **GOV-09 class** | `[REVIEW]` - staging deployment workflow secret staging and preflight wiring for read-only GitHub evidence capture |
| **Risk level** | Medium - changes staging deployment workflow secret propagation; no production workflow change, no GitHub write authority |
| **Execution order** | After `EP-UPD-006` |
| **Selected specialists** | `code-reviewer` (mandatory), `security-auditor`, `test-reviewer`, `devops-platform-engineer` |
| **Selection rationale** | Changes staging workflow preflight/secret staging and tests for optional GitHub release-evidence configuration. Security review covers token handling/secrets, DevOps review covers Fly staging activation/recovery, test review covers static workflow assertions; no DB/API/UI/schema change or production activation, so other specialists are not required. |

## 2. Objective

Wire optional `ENGINEERING_GITHUB_*` staging configuration through `deploy-fly-staging.yml` so operator-supplied GitHub `staging` environment secrets/variables can enable the read-only Phase 4 release-evidence worker on `hivorr-staging-worker`, with fail-closed preflight, worker-only staging, documentated activation/deactivation steps and no production or GitHub write authority.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Preflight optional GitHub configuration in staging deploy with valid syntax/ranges and fail closed on partial required trio. | EP-UPD-006 known boundary |
| R-02 | Stage `ENGINEERING_GITHUB_*` values only on `hivorr-staging-worker` when repository, token and founder login are all supplied; never echo token values or place them on the API app. | EP-UPD-006 / security |
| R-03 | Keep disabled-by-default behaviour when values are absent and preserve existing Telegram/staging deployment behaviour. | EP-UPD-006 |
| R-04 | Add workflow regression tests and update runbook/README/records for staging activation, rotation and disabling. | Governance |
| R-05 | No production workflow/secrets activation, no GitHub write/promotion authority, no retention changes. | Scope |

## 4. Scope and exclusions

Included: `.github/workflows/deploy-fly-staging.yml` staging preflight and worker secret staging only, `tests/ci-pipeline.test.ts`, operations runbook, README, task/execution records.

Excluded: production workflow/secret activation, creating or storing the actual GitHub token/secret values in the repo, running production changes, code changes to the Phase 4 worker/adapter/schema, GitHub writes, retention.

## 5. Acceptance criteria

- Staging preflight fails closed when GitHub configuration is partial or malformed and validates optional numeric bounds.
- Staging Fly secret step stages GitHub values on `hivorr-staging-worker` only when all three required values exist, without echoing secrets.
- Absent configuration leaves the worker disabled and does not fail deploy; staging remains scaled to zero until started.
- Workflow tests, lint/boundary/migration/docs/config/typecheck and relevant gates pass; independent reviews have no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings.
- Founder/operator actions to add actual secret values and run the staging smoke test are documented clearly.

## 6. Security and regression considerations

Token remains worker-only, read-only and never logged/echoed. Non-secret repository/founder login and tuning values use environment variables; token uses environment secret. Production workflow is untouched. Deactivation requires removing GitHub values and unsetting stale staged Fly secrets (staging secret staging is snapshot-based). No GitHub write or promotion authority is added.
