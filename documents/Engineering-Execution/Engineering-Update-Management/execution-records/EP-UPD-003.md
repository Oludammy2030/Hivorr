# EP-UPD-003 — Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-003` — Staging SBOM import operationalisation |
| **Programme** | Engineering Update Management — Phase 1 operationalisation |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-003-staging-sbom-import`; initial implementation commit recorded in Git history |
| **Current / final status** | `REQUIRES_REVIEW` — implementation and developer checks complete; independent specialist review pending |
| **Founder approval status** | Implementation authorised by founder "good now let move forward" 26 December 2026; completion approval pending |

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
| `code-reviewer` | Yes — mandatory | Implementation and scope review | `94c5338`, second review `de2ca6f` | PASS WITH CONDITIONS — conditions resolved; LOW task doc synced; operational preconditions accepted |
| `security-auditor` | Yes | Staging isolation, secret use, least privilege, no production path | Same revisions | PASS — all prior conditions resolved |
| `devops-platform-engineer` | Yes | Workflow trigger, container hardening, operational safety | Same revisions | PASS WITH CONDITIONS — conditions resolved; import-only dispatch skips verify-pr/ref verification and chmod 0777 accepted residuals |
| `test-reviewer` | Yes | CI contract assertions and evidence | `94c5338` FAIL (vacuous test), `de2ca6f` | PASS WITH CONDITIONS — prior FAIL conditions resolved; LOW test/doc items addressed in final commit |

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| CI contract tests | `pnpm exec vitest run tests/ci-pipeline.test.ts tests/worker-role-check.test.ts` | Pass — 12 tests |
| Format | `pnpm format:check` | Pass — 599 changed files |
| Typecheck | `pnpm typecheck` | Pass |
| Lint | `pnpm lint` | Pass — 0 baseline/new/stale |
| Seeded gates | `pnpm test:gates` | Pass — 41/41 |
| Agent governance | `pnpm agents:check` | Pass — 10 specialists, 5 AGL documents |
| Docs governance | `pnpm docs:check` | Pass — 5 phase plans, 159 identifiers |
| Syft offline hardening | pinned Syft with `--network none` + `SYFT_CHECK_FOR_APP_UPDATE=false` locally | Pass — CycloneDX JSON generated (823471 bytes) with only expected directory-source warning |

Workflow execution on staging is pending founder completion approval and merge; not run locally.

## 7. Git status

Branch `feat/ep-upd-003-staging-sbom-import`, based on `staging` at `8296473`; initial implementation committed; no push/PR/merge.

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

## 10. Second independent review

- `security-auditor` (`de2ca6f`): **PASS** — all F-01–F-06 resolved; remaining informational only.
- `code-reviewer` (`de2ca6f`): PASS WITH CONDITIONS — task document sync and operational configuration acceptance items.
- `devops-platform-engineer` (`de2ca6f`): PASS WITH CONDITIONS — C-01..C-04 resolved; LOW accepted residuals and operational config checks.
- `test-reviewer` (`de2ca6f`): PASS WITH CONDITIONS — prior FAIL conditions resolved; LOW task-doc/test assertions addressed; staging execution remains founder-approved operational step.

## 11. Final verification gate

Developer-focused checks pass on the implementation; independent reviews complete with no remaining BLOCKING/CRITICAL/HIGH/MEDIUM code finding. Import-only dispatch residual and operational staging configuration checks are documented for founder acceptance. Staging workflow execution is pending merge and founder completion approval.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | R-01–R06 implemented within scope | Met in branch |
| DoD-02 | Focused CI contract tests and checks pass | Met — see §6 |
| DoD-03 | Independent specialist reviews recorded | Pending |
| DoD-04 | Founder completion approval | Pending |

## 13. Outstanding issues

- Independent reviews pending.
- Manual staging workflow execution pending merge and founder approval.
- Production SBOM import and retention periods remain separately authorised.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (implementation direction 26 December 2026: "good now let move forward") |
| Approval scope | Staging operationalisation of Phase 1 SBOM import only |
| Task status | `REQUIRES_REVIEW` |
| Next authorised action | Independent specialist review, remediation if needed, founder completion decision |
