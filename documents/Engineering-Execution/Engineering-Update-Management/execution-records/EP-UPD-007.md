# EP-UPD-007 - Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-007` - Phase 4 staging release-evidence activation |
| **Programme** | Engineering Update Management - Phase 4 operational activation |
| **Execution date** | 29 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-007-staging-github-activation`, implementation in progress |
| **Current / final status** | `IN_PROGRESS` |
| **Founder approval status** | Staging activation direction authorised 29 December 2026 ("let do it"); completion approval pending |

## 1. Implementation summary

- Updated `.github/workflows/deploy-fly-staging.yml` to preflight optional worker-only
  `ENGINEERING_GITHUB_*` configuration: repository/token/founder login must be supplied together with
  valid repository/token/login syntax, and poll interval, request timeout and runs limit must be
  within the application bounds. Absent configuration stays valid/disabled.
- Staged `ENGINEERING_GITHUB_*` values only on `hivorr-staging-worker` when repository, token and
  founder login are all present; no values are staged on the API app, and secrets are passed via
  secret/var env mappings without echo. When absent, staging deploys remain valid and the evidence
  worker stays disabled until configured.
- Added static workflow regression tests in `tests/ci-pipeline.test.ts`.
- Updated `OPERATIONS-RUNBOOK.md` with the staging GitHub `staging` environment secret/variable
  setup, activation/smoke-test steps, rotation and disabling guidance; updated README, architecture
  integration note and Founder decisions.
- No production workflow, production activation, GitHub write authority or Phase 4 worker/adapter/
  schema code was changed.

## 2. Files created or modified

New: `documents/Engineering-Execution/Engineering-Update-Management/tasks/EP-UPD-007 - Phase 4 staging release-evidence activation.md`, `documents/Engineering-Execution/Engineering-Update-Management/execution-records/EP-UPD-007.md`.

Modified: `.github/workflows/deploy-fly-staging.yml`, `tests/ci-pipeline.test.ts`,
`documents/Engineering-Execution/Engineering-Update-Management/OPERATIONS-RUNBOOK.md`,
`documents/Engineering-Execution/Engineering-Update-Management/README.md`,
`documents/Engineering-Execution/Engineering-Update-Management/Founder-Decisions.md`,
`documents/Context/ARCHITECTURE.md`.

## 3. Security, architecture and regression considerations

Token remains worker-only, read-only and only referenced through the staging environment secret; no
token value is logged/echoed or placed on the API app. Partial/malformed GitHub configuration fails
closed at staging preflight, while absent configuration leaves existing staging deploy and
Telegram/worker behaviour unchanged. Staging secret staging uses Fly `--stage` for the next worker
deploy as with Telegram; staging deploy still scales the worker to zero until `scripts/staging-start.ps1`
is run. Production workflow and production activation remain untouched/separately authorised.

## 4. Audit-readiness impact note

Adds explicit fail-closed staging configuration validation and worker-only secret propagation for
read-only GitHub evidence capture, with workflow regression assertions and runbook activation/
rotation/disable instructions. No production or release-authority change.

## 5. Specialist selection and assignments

| Specialist | Required | Assignment | First verdict | Second verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes - mandatory | Staging workflow wiring, tests and scope | Pending | Pending |
| `security-auditor` | Yes | Token/secrets handling, fail-closed preflight, no secret echo, no production/GitHub write expansion | Pending | Pending |
| `test-reviewer` | Yes | Workflow regression tests and validation coverage | Pending | Pending |
| `devops-platform-engineer` | Yes | Staging Fly secret staging, operator activation/deactivation, worker scale-to-zero | Pending | Pending |

## 6. Tests and checks

Initial checks on implementation commit (before review):

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm vitest run tests/ci-pipeline.test.ts` | Pass - 14 tests |
| `pnpm lint`, `lint:boundaries`, `lint:migrations`, `docs:check`, `config:check` | Pass |
| `pnpm test:gates` | Pass - 41/41 proofs |
| `pnpm format`, `pnpm security:secrets` | Pass |

Remaining gates and specialist reviews are pending.

## 7. Git status

Branch `feat/ep-upd-007-staging-github-activation`, based on `staging` at `500284e`; initial
implementation commit to be created, not yet pushed or merged.

## 8. Initial independent specialist reports

Pending initial commit.

## 9. Findings and remediation

Pending.

## 10. Second independent review and final confirmation

Pending.

## 11. Final verification gate

Pending.

## 12. DoD verification

Pending.

## 13. Outstanding issues and accepted non-blocking conditions

Pending.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (staging activation direction authorised 29 December 2026) |
| Approval scope | Phase 4 staging release-evidence workflow activation wiring |
| Task status | `IN_PROGRESS` |
| Next authorised action | Commit initial implementation, independent specialist reviews, verification and founder completion decision |
