# EP-UPD-007 - Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-007` - Phase 4 staging release-evidence activation |
| **Programme** | Engineering Update Management - Phase 4 operational activation |
| **Execution date** | 29 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-007-staging-github-activation`; initial commit `1e9217e`, first-review remediation in progress |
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
| `code-reviewer` | Yes - mandatory | Staging workflow wiring, tests and scope | CHANGES REQUIRED - MEDIUM F-01 missing matrix-required architecture reviewer; MEDIUM F-02 task doc missing template sections; LOW test/doc items | Pending |
| `architecture-reviewer` | Yes - matrix Infrastructure/deployment row | Deployment/environment architecture, staging workflow boundary, no-production scope, integration consistency | Added after review selection finding; pending | Pending |
| `security-auditor` | Yes | Token/secrets handling, fail-closed preflight, no secret echo, no production/GitHub write expansion | PASS - no BLOCKING/CRITICAL/HIGH/MEDIUM; LOW/INFO residuals | Pending |
| `test-reviewer` | Yes | Workflow regression tests and validation coverage | CHANGES REQUIRED - MEDIUM echo regex, staging assertions, preflight/bounds structural assertions; LOW doc/test items | Pending |
| `devops-platform-engineer` | Yes (additional operational reviewer) | Staging Fly secret staging, operator activation/deactivation, worker scale-to-zero | PASS - no BLOCKING/CRITICAL/HIGH/MEDIUM; LOW/INFO residuals | Pending |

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

Initial reviews on `1e9217e`:

| Specialist | Verdict | Summary |
|---|---|---|
| `security-auditor` | PASS | Confirmed fail-closed partial/invalid preflight, worker-only staging, no echo/API exposure, disabled default, no production workflow or GitHub write authority. LOW residuals: documented manual unset of stale Fly secrets; test echo regex hardening; pre-existing shared preflight env exposure; token arg on ephemeral runner; manual post-activation verification. |
| `devops-platform-engineer` | PASS | Confirmed staging workflow ordering, Fly `--stage` semantics, scale-to-zero/start path and deactivation docs, no production activation; LOW docs items (README Phase 3 mention, founder-login matching note, deactivation unset ordering) and INFO. |
| `code-reviewer` | CHANGES REQUIRED | MEDIUM F-01: matrix-required `architecture-reviewer` omitted from selection without founder-approved omission. MEDIUM F-02: task document missing mandatory template sections/DoD. LOW F-03-F-06: bounds-equivalence tests, stronger regression assertions, record binding, typo. |
| `test-reviewer` | CHANGES REQUIRED | MEDIUM-01: echo regex misses braced/preflight forms. MEDIUM-02: staging test omits two tuning keys and stage-step env mappings. MEDIUM-03: validation assertions do not check structural conditions/bounds. LOW: API R2 exposure assertion, block bound, doc typo. |

## 9. Findings and remediation

Remediation after initial reviews:

- **Specialist selection (MEDIUM F-01):** added `architecture-reviewer` to selected specialists and task/execution assignment tables; initial architecture review requested on the remediation commit.
- **Task documentation (MEDIUM F-02):** rewrote task document with dependencies, implementation plan, existing components/reusability, expected affected files, DoD, testing/verification, security, independent review requirements and current status; fixed typo.
- **Workflow test hardening (MEDIUM test-01/02/03, LOW):** assertions now cover exact fail-closed trio conditions, exact repository/token/login checks, exact `check_github_range` defaults/bounds and ordering before verification scripts; stage-step env mappings for all six keys; exact full GitHub conditional; all six `secrets set` assignments; API script exposure across the whole pre-GitHub stage script (including R2 block); braced/printf/preflight secret-echo patterns; `set -x` absence; preflight-before-stage ordering.
- **Workflow comment:** noted that workflow validation bounds/patterns must stay in sync with server config/adapter.
- **Docs (LOW):** restored Phase 3 alerting mention in README runbook index; documented `ENGINEERING_GITHUB_FOUNDER_LOGIN` must match `FOUNDER_GITHUB_LOGIN`; added `fly logs` verification hint; clarified unset-before-start and GitHub environment-secret wording.
- **Security/DevOps LOW residuals:** accepted/recorded (documented manual Fly secret unset because staging secret staging is snapshot-based; pre-existing shared preflight env pattern; token passed as masked flyctl argument on ephemeral runner; manual post-activation log check). No code defect existed in implementation.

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
