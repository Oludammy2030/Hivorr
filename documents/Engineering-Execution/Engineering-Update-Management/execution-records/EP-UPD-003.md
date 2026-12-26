# EP-UPD-003 — Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-003` — Staging SBOM import operationalisation |
| **Programme** | Engineering Update Management — Phase 1 operationalisation |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-003-staging-sbom-import` at `38617d1`; merged to `staging` via PR #383 at `7c2f4f5`; staging import workflow run `51991639097` succeeded |
| **Current / final status** | `COMPLETED` — implementation, independent reviews, checks, merge and first staging SBOM import verified 26 December 2026 |
| **Founder approval status** | **APPROVED** 26 December 2026 (`FOUNDER-EP-UPD-003-2026-12-26`) — completion approved; implementation direction "good now let move forward" 26 December 2026 |

## 1. Implementation summary

Added a manually dispatched staging-only `import-sbom` job to the existing `Staging Fly deployment` workflow. The job runs only for `workflow_dispatch` with `import_sbom=true`, validates `WORKER_DATABASE_URL` against the configured staging Supabase project, generates a CycloneDX SBOM with the pinned Syft digest, and imports it into the staging engineering inventory through `pnpm engineering:sbom-import` using `--environment staging`, the staging commit SHA and a run-scoped source reference. Normal push-based staging deploys are unchanged and never import an SBOM.

Added CI contract assertions and staging operator instructions in `OPERATIONS-RUNBOOK.md`. No application, schema, RLS, grant, dependency, production or automatic-ingestion change was made.

## 2. Files created or modified

| Action | Path |
|---|---|
| Modified | `.github/workflows/deploy-fly-staging.yml` — `workflow_dispatch.inputs.import_sbom` plus manual `import-sbom` job (`environment: staging`, `refs/heads/staging` guard, no deploy dependency); deploy jobs skip on import-only dispatch |
| Modified | `.github/workflows/ci.yml` — Syft container hardening aligned (`--network none`, `SYFT_CHECK_FOR_APP_UPDATE=false`) |
| Modified | `tests/ci-pipeline.test.ts` — job-scoped assertions for trigger/input, stage-only guards, ordering, secret mapping, Syft digest/flags, CLI args and artifact retention |
| Created | `scripts/verify-worker-database-role.mjs` — refuses non-`hivorr_worker_login` credentials without echoing secrets |
| Created | `tests/worker-role-check.test.ts` — accepts worker login role, refuses missing/owner/API roles and checks secret non-disclosure |
| Modified | `documents/Engineering-Execution/Engineering-Update-Management/OPERATIONS-RUNBOOK.md` — manual staging import instructions, guard/role preconditions and retained artifact |
| Created | `documents/Engineering-Execution/Engineering-Update-Management/tasks/EP-UPD-003 - Staging SBOM import operationalisation.md` |
| Created | `documents/Engineering-Execution/Engineering-Update-Management/execution-records/EP-UPD-003.md` |

## 3. Security, architecture and regression considerations

- Job is manual and import-only: `if: github.event_name == 'workflow_dispatch' && inputs.import_sbom == true && github.ref == 'refs/heads/staging'`, `environment: staging`, job `permissions: contents: read`, checkout `persist-credentials: false`; `verify-pr` and `deploy` jobs are skipped for an import dispatch, so no migration/build/deploy/Fly secret staging runs and no production path exists.
- Target check runs `scripts/verify-backend-target.mjs` with `HIVORR_ENV=staging`, `BACKEND_ENVIRONMENT=staging`, staging project variable and `WORKER_DATABASE_URL` before any write; a second guard `scripts/verify-worker-database-role.mjs` refuses any credential not using the least-privilege `hivorr_worker_login` role and never prints the password or full URL.
- Syft uses the same pinned digest as CI (`anchore/syft:v1.58.0@sha256:1be4f32...`), `--network none`, `SYFT_CHECK_FOR_APP_UPDATE=false`, `--cap-drop=ALL`, `no-new-privileges`, read-only source mount and a writable artifacts directory.
- Import uses only least-privilege `WORKER_DATABASE_URL` (never `DATABASE_URL`) via the existing validated `engineering.import_sbom` CLI with `--environment staging` and commit SHA; generated SBOM/checksum retained as a 30-day artifact. No browser/UI, approval or deployment action is introduced.
- Residual operational precondition: confirm the staging migration/definer owner can execute `engineering.import_sbom` under forced RLS before first import (recorded in runbook).

## 4. Audit-readiness impact note

Adds a manual staging operational workflow only; no permission, retention, production authority or policy change. Workflow run log will provide the import id/component count evidence.

## 5. Specialist selection and review assignments

| Specialist | Required | Rationale | Assignment | Verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes — mandatory | Implementation and scope review | `94c5338`, `de2ca6f`, final `193ac59` | **PASS** — all prior conditions resolved |
| `security-auditor` | Yes | Staging isolation, secret use, least privilege, no production path | `94c5338`, `de2ca6f` | **PASS** — F-01–F-06 resolved; informational residuals only |
| `devops-platform-engineer` | Yes | Workflow trigger, container hardening, operational safety | `94c5338`, `de2ca6f`, final `193ac59` | **PASS WITH CONDITIONS** — code conditions resolved; accepted LOW residuals and operational preconditions |
| `test-reviewer` | Yes | CI contract assertions and evidence | `94c5338` FAIL, `de2ca6f`, final `193ac59` | **PASS** — all test conditions resolved |

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| CI contract tests | `pnpm exec vitest run tests/ci-pipeline.test.ts tests/worker-role-check.test.ts` | Pass — 12 tests |
| Full suite | `pnpm test` | Pass — 235 files passed / 41 skipped (276), 2012 tests passed / 253 skipped (2265) |
| Format | `pnpm format:check` | Pass — 599 changed files |
| Typecheck | `pnpm typecheck` | Pass |
| Lint | `pnpm lint` | Pass — 0 baseline/new/stale |
| Seeded gates | `pnpm test:gates` | Pass — 41/41 |
| Agent governance | `pnpm agents:check` | Pass — 10 specialists, 5 AGL documents |
| Docs governance | `pnpm docs:check` | Pass — 5 phase plans, 159 identifiers |
| Syft offline hardening | pinned Syft with `--network none` + `SYFT_CHECK_FOR_APP_UPDATE=false` locally | Pass — CycloneDX JSON generated (823471 bytes) with only expected directory-source warning |
| Staging manual SBOM import | `gh workflow run deploy-fly-staging.yml --ref staging -f import_sbom=true` (run `51991639097`, commit `7c2f4f5`) | Pass — `verify-pr` and `deploy` skipped; `import-sbom` success: `verify-backend-target` OK `staging`/`hkswhaltyqfqkgswukfs`; `verify-worker-role` OK `hivorr_worker_login.hkswhaltyqfqkgswukfs`; offline pinned Syft succeeded; `engineering-sbom-import: OK — import=01a2b3ad-2d16-7bdd-9b53-76ea479684fc components=584`; artifact `engineering-staging-sbom-7c2f4f5...` uploaded |
| Push staging deployment | PR #383 merge run `51991623057` | Pass — normal push deploy path succeeded alongside import-only dispatch |

Workflow executed on staging; production remains untouched. Definer-role/forced-RLS precondition is empirically passed on staging by the successful import above.

## 7. Git status

Merged to `staging` via PR #383 (`7c2f4f5`); local `staging` clean and synced with `origin/staging`. Staging SBOM import workflow `51991639097` completed successfully.

## 8. Initial independent specialist reports

- `code-reviewer` (`94c5338`): PASS WITH CONDITIONS. MEDIUM: runbook did not disclose dispatch coupling to `verify-pr`/`deploy`; LOW: weak whole-file contract test, `SUPABASE_PROJECT_REF` variable prerequisite, unused checksum/artifact, README index missing.
- `security-auditor` (`94c5338`): PASS WITH CONDITIONS. Potential exposures: dispatch ref not pinned to `staging`; target check did not assert `hivorr_worker_login` role; recommended hardening: job-scoped tests, offline Syft network, job permissions/persist-credentials, runbook prerequisites.
- `devops-platform-engineer` (`94c5338`): PASS WITH CONDITIONS. MEDIUM: import dispatch also ran full deploy/migration path; import job did not enforce staging ref/current staging SHA. LOW: non-job-scoped test, unused checksum/artifact, container/checkout hardening residuals, GitHub Free approval limitation.
- `test-reviewer` (`94c5338`): FAIL. New contract test was vacuous for `environment: staging` and `WORKER_DATABASE_URL` because existing deploy job satisfied the assertions; target verification ordering, hardening flags, digest equality and CLI arguments were not guarded.

### Remediation commit `de2ca6f`

Decoupled `import-sbom` from `deploy`/`verify-pr` on import dispatch; added `refs/heads/staging` guards; added `scripts/verify-worker-database-role.mjs` (accepts only `hivorr_worker_login` role); added `--network none`/`SYFT_CHECK_FOR_APP_UPDATE=false` to Syft in staging and CI; job-scoped contract test rewrite; worker-role tests; artifact upload (30-day retention); runbook prerequisites and GitHub Free limitation; README/task/execution updates. Second reviews: security PASS; code/devops/test PASS WITH CONDITIONS with only LOW task-document/test-tightening and accepted residuals (import-only dispatch skips merged-PR verification; `chmod 0777` on ephemeral workspace; operational preconditions). Final follow-up updates task document and tightens test slicing/assertions.

## 9. Findings and remediation

| Finding | Class | Resolution |
|---|---|---|
| Dispatch coupling to deploy/migrations | MEDIUM | `de2ca6f` — `verify-pr`/`deploy` skip when `import_sbom == true`; import job has no deploy dependency |
| Dispatch ref not pinned to staging | MEDIUM | `de2ca6f` — `refs/heads/staging` guard on import and deploy-path jobs |
| Vacuous whole-file contract test | HIGH (test quality) | `de2ca6f` — job-scoped input/import blocks and full assertions; final commit adds job splitting, `SUPABASE_PROJECT_REF` and shell guard assertions |
| Target check did not assert worker role | LOW/potential exposure | `de2ca6f` — worker-role guard script and tests |
| Syft network / checkout credential residual | LOW hardening | `de2ca6f` — `--network none`, `SYFT_CHECK_FOR_APP_UPDATE=false`, `persist-credentials: false`, job `permissions: contents: read` |
| Checksum/artifact unused | LOW | `de2ca6f` — SBOM and SHA-256 uploaded as `engineering-staging-sbom-<sha>` for 30 days, documented in runbook |
| Task doc stale / README index | LOW | Final follow-up and `de2ca6f` |
| Import-only dispatch skips `verify-pr` | LOW accepted | Accepted residual: enforced `refs/heads/staging` guard; staging inventory only, no deploy/migration/production path |
| `chmod 0777 artifacts` on ephemeral runner | LOW accepted | Matches CI baseline; container still read-only source mount, `--network none`, `--cap-drop=ALL`, `no-new-privileges` |

- `test-reviewer` (`de2ca6f`/`193ac59`): **PASS** — prior FAIL conditions and LOW items resolved.
- `code-reviewer` (`193ac59`): **PASS** — no BLOCKING/CRITICAL/HIGH/MEDIUM remains; founder-owned operational steps only.
- `devops-platform-engineer` (`193ac59`): **PASS WITH CONDITIONS** — accepted LOW residuals (import-only dispatch skips `verify-pr`, `chmod 0777` ephemeral artifact directory), operational staging configuration confirmation, and separate pre-existing deploy-path target-check follow-up.
- `security-auditor` (`de2ca6f`): **PASS** — all conditions resolved; informational residuals only.

## 11. Final verification gate

Developer-focused checks pass on `193ac59`, and independent reviews are complete with no remaining BLOCKING/CRITICAL/HIGH/MEDIUM code finding. Remaining items are documented accepted residuals and staging operational preconditions. Staging workflow execution is pending merge and founder completion approval.

### Accepted residuals / operational preconditions before first staging run

- Import-only dispatch uses the enforced `refs/heads/staging` guard and intentionally skips `verify-pr` merged-PR verification; impact is limited to staging inventory and no deploy/migration/Fly/production path runs.
- `chmod 0777 artifacts` on the ephemeral runner; container otherwise hardened (`--network none`, `SYFT_CHECK_FOR_APP_UPDATE=false`, `--cap-drop=ALL`, `no-new-privileges`, read-only source mount, `persist-credentials: false`, job `permissions: contents: read`).
- Confirm staging environment `WORKER_DATABASE_URL` uses `hivorr_worker_login` and `SUPABASE_PROJECT_REF` equals `hkswhaltyqfqkgswukfs`; missing/wrong values fail closed.
- Confirm staging migration/definer owner can execute `engineering.import_sbom` under forced RLS before first import.
- Pre-existing separate follow-up: the normal push/deploy path in `deploy-fly-staging.yml` still lacks `verify-backend-target` (EP-04-066); import-only dispatch no longer exercises that path.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | R-01–R06 implemented within scope | Met in branch |
| DoD-02 | Focused CI contract tests and checks pass | Met — see §6 |
| DoD-03 | Independent specialist reviews recorded | Met — code PASS, security PASS, test PASS, devops PASS WITH CONDITIONS (accepted LOW residuals/operational preconditions) |
| DoD-04 | Founder completion approval | **Met** — founder "approved" 26 December 2026 (`FOUNDER-EP-UPD-003-2026-12-26`) |

## 13. Outstanding issues

- Founder completion approved 26 December 2026; merged via PR #383 and first staging import verified (`import=01a2b3ad-2d16-7bdd-9b53-76ea479684fc`, `components=584`).
- Staging environment `WORKER_DATABASE_URL` (`hivorr_worker_login.hkswhaltyqfqkgswukfs`) and `SUPABASE_PROJECT_REF` (`hkswhaltyqfqkgswukfs`) verified by the successful run; staging definer execution under forced RLS empirically passed.
- Production SBOM import and retention periods remain separately authorised. Start the staging worker if live source health/advisory population is desired.
- Pre-existing staging deploy-path `verify-backend-target` gap (EP-04-066) separate follow-up.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | **APPROVED — 26 December 2026** (`FOUNDER-EP-UPD-003-2026-12-26`) |
| Approval scope | Staging operationalisation of Phase 1 SBOM import and recorded accepted residuals/preconditions |
| Task status | `COMPLETED` |
| Next authorised action | Start staging worker for live source sync; Phase 2 or further work only under separate founder authorisation |
