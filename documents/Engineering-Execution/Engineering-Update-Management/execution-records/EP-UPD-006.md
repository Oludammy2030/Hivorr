# EP-UPD-006 - Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-006` - Phase 4 read-only GitHub release-evidence integration |
| **Programme** | Engineering Update Management - Phase 4 |
| **Execution date** | 29 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-006-release-evidence`, verified code commit `9b55054`, merged to `staging` via PR #426 at merge commit `b2e71ee` on 29 December 2026 (within-place migration revisions on unmerged branch; never applied to shared staging/production before merge) |
| **Current / final status** | `COMPLETED` - founder completion approval recorded 29 December 2026 |
| **Founder approval status** | **APPROVED - 29 December 2026** (`FOUNDER-EP-UPD-006-2026-12-29`) |

## 1. Implementation summary

Implemented the read-only Phase 4 release-evidence slice:

- Added migration `supabase/migrations/20261229000100_engineering_add_release_evidence.sql` with the
  append-only `engineering.release_evidence` table, forced RLS, capability-gated API select policy,
  migration-owner-only definer policy, worker insert-only policy/grant, immutability/truncate guard
  triggers, bounded constraints, evidence-type/environment/founder-status consistency constraints,
  dedupe constraint, and the `engineering_release_evidence` job-lease key.
- Added the fixed-origin (`https://api.github.com`) read-only GitHub adapter with GET-only methods,
  bearer auth, redirect refusal, timeout, 2 MB response bound, validated repositories/workflows and
  stable sanitised errors. No GitHub write method exists.
- Added the release-evidence repository and polling worker. It claims the evidence job lease, reads
  recent staging/production workflow runs, release-candidate issues (newest up to 100 comments via
  bounded last-page pagination) and
  latest canonical founder `/approve-release <sha>` comments (mirroring the founder gate), creates
  fingerprinted evidence drafts for the four evidence categories and appends them with dedupe
  handling. It never writes to GitHub and never logs the token. Evidence environments are `staging`
  (staging verification), `production` (production workflow runs) and `release` (release-candidate
  and founder-approval snapshots). Production runs are truthfully keyed to the observed workflow
  ref commit with `shaBasis: "workflow_ref_head"`/`releaseShaVerified: false` because GitHub REST
  does not expose `workflow_dispatch` inputs.
- Added optional worker-only configuration (`ENGINEERING_GITHUB_REPOSITORY`,
  `ENGINEERING_GITHUB_TOKEN`, `ENGINEERING_GITHUB_FOUNDER_LOGIN`,
  `ENGINEERING_GITHUB_POLL_INTERVAL_MS`, `ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS`,
  `ENGINEERING_GITHUB_RUNS_LIMIT`) to `config.ts`, the configuration contract and `.env.example`.
  Unset/invalid configuration disables only the evidence worker with no GitHub network call; the API
  role never receives the token. Wired the worker into `server/src/worker.ts` start/stop/logging.
- Extended the engineering overview contract, service query, OpenAPI document and generated client
  with bounded (`limit 200`) `releaseEvidence` rows.
- Added a read-only Control Portal **Release evidence** tab with source links, a truthful
  empty-state notice and non-authority wording.
- Added GitHub adapter, release-evidence worker, repository integration, config, service, API and UI
  test coverage; updated DB migration assertions and regenerated `supabase/schema-baseline.txt`.
- Updated Founder decisions, operations runbook, programme README and architecture integration
  record.

No GitHub writes, workflow dispatch, release promotion, deployment, production Telegram activation,
retention deletion, AI runtime or automated change authority were added.

## 2. Files created or modified

New: `supabase/migrations/20261229000100_engineering_add_release_evidence.sql`,
`server/src/integrations/github/{github.adapter.ts,index.ts}`,
`server/src/worker/engineering-release-evidence-{repository,worker}.ts`,
`tests/engineering-github-adapter.test.ts`,
`tests/engineering-release-evidence-worker.test.ts`,
`tests/engineering-release-evidence-repository.test.ts`, and the `EP-UPD-006` task/execution records.

Modified: `server/src/config.ts`, `server/src/worker.ts`, `server/src/contracts/schemas.ts`,
`server/src/openapi/{operations,schemas}.ts`, `server/src/modules/engineering/{engineering.ts,index.ts,engineering.service.ts}`,
`apps/control/src/{api.ts,EngineeringUpdatePage.tsx}`, `config/configuration-contract.json`,
`.env.example`, `openapi/openapi.json`, `packages/api-client/src/index.ts`, `package.json`,
`scripts/test-db-migrations.mjs`, `supabase/schema-baseline.txt`, tests for engineering
service/UI/API/config, `documents/Context/ARCHITECTURE.md`, and the programme
`Founder-Decisions.md`, `OPERATIONS-RUNBOOK.md` and `README.md`.

## 3. Security, architecture and regression considerations

- Read-only GitHub integration only: fixed origin, GET-only adapter, redirects refused, response
  reads bounded to 2 MB, request timeout, sanitised stable error codes and bounded rate-limit retry
  hints. No token in logs/evidence/errors/client code.
- Token is parsed only on the worker role; unset or malformed GitHub configuration disables only
  the evidence worker. Existing engineering monitoring, decisions, Telegram alerting, API and worker
  paths are unchanged apart from additive overview fields.
- `engineering.release_evidence` forces RLS; API read requires `admin.engineering.read`; worker has
  insert-only table access plus execute on the bounded append function; update/delete/truncate are rejected by triggers; duplicate dedupe tuples are
  ignored by repository insertion; payloads are bounded to 16 KB objects; URLs must be GitHub URLs.
- GitHub remains deployment/release authority. Captured evidence is informational correlation only
  and never approves, authorises, promotes, dispatches or deploys anything.
- Production Telegram activation, production GitHub configuration and retention periods remain
  separately authorised. No retention deletion exists.

## 4. Audit-readiness impact note

Adds append-only immutable release evidence bytes with captured/occurred timestamps, source ids,
repository/SHA/environment/type classification and deterministic fingerprints. The worker logs
stable event codes and counts without tokens or raw GitHub payloads. DB migration and test suite
assert RLS, grants, constraints, lease key and immutability. No production data, secrets or release
authority were modified.

## 5. Specialist selection and assignments

| Specialist | Required | Assignment | First verdict | Second verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes - mandatory | GitHub adapter/worker/evidence API/UI and scope | Pending | Pending |
| `architecture-reviewer` | Yes | Read-only GitHub integration, evidence model and module boundaries | Pending | Pending |
| `security-auditor` | Yes | Read-only token handling, fixed origin, RLS/grants, no GitHub write authority | Pending | Pending |
| `database-reviewer` | Yes | Migration, constraints, RLS, immutability, lease, baseline | Pending | Pending |
| `test-reviewer` | Yes | Adapter/worker/config/DB/API/UI/contract tests | Pending | Pending |
| `devops-platform-engineer` | Yes | Worker runtime, GitHub token configuration, runbook, deployment safety | Pending | Pending |

## 6. Tests and checks

Initial pre-review checks on `34ee728`:

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| Targeted adapter/worker/UI/service/API/config/contract tests | Pass - 7 files / 78 tests (then 2 files / 40 tests after token fixture rename) |
| Full Vitest suite with 30s timeout | Pass - 241 files / 2091 tests passed, 43 files / 262 skipped |
| `pnpm test:db` against local migrated database | Pass - 131 migrations applied; 12 engineering tables; policies, grants, lease, constraints, immutability/truncate assertions |
| `pnpm test:worker` against fresh 131-migration database | Pass - 5 files / 30 tests including new release-evidence repository suite |
| `pnpm lint`, `lint:boundaries`, `lint:migrations`, `docs:check`, `config:check` | Pass |
| `pnpm build:server` | Pass |
| `pnpm format:check`, `pnpm security:secrets` | Pass after replacing synthetic token fixtures (625 files formatted; 1951 files scanned) |
| `supabase/schema-baseline.txt` regenerated | Done |

Final verification on `9b55054`:

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `lint:boundaries`, `lint:migrations`, `docs:check`, `config:check` | Pass |
| Targeted adapter/worker/UI/service/API/config/contract tests | Pass - 7 files / 92 tests (reproduced by final reviewers) |
| Full Vitest suite `pnpm exec vitest run --testTimeout=30000` | Pass final - 241 files / 2105 tests passed, 43 files / 265 skipped. Note: a default-timeout parallel `pnpm verify` run hit the known pre-existing subprocess timeout in `tests/api-role-check.test.ts`; a subsequent extended-timeout run hit a timing-sensitive heartbeat flake in `tests/logistics-tracking-stream-service.test.ts`, which passed standalone and in the final full rerun. |
| `pnpm test:db` (disposable fresh database) | Pass - 131 migrations; 12 engineering tables forced RLS; API/definer policies, insert-only worker grant plus append-function execute, append function null/non-array/>200 probes, bounded constraints, immutability/truncate triggers, RLS role probes |
| `pnpm test:worker` (fresh 131-migration database) | Pass final - 5 files / 33 tests including release-evidence lease/expiry, mixed duplicate+new batch dedupe, changed snapshot append and append-function conflict handling |
| `pnpm format:check`, `pnpm security:secrets` | Pass |
| Gates: `check:toolchain`, `agents:check`, `test:contracts`, `test:push-protection`, `test:release`, `test:main-approval`, `test:topology`, `test:gates` | Pass - gates 41/41; contracts 29 tests |
| `pnpm openapi:check`, `pnpm openapi:diff` | Pass - generated document/client in sync; diff gate dormant |
| `pnpm visual:check` | Pass - dormant (no baseline images published) |
| `pnpm build:all`, `pnpm bundles:check`, `pnpm build:server` | Pass - 4 bundles within 200 KB gzip budget |
| `pnpm test:api`, `pnpm test:worker-smoke` | Pass |
| `supabase/schema-baseline.txt` regenerated after final migration function guard | Regenerated; no drift |

## 7. Git status

Branch `feat/ep-upd-006-release-evidence`, based on `staging` at `a3b5b1e`:
`34ee728` initial implementation, `1d782ff` first-review remediation, `b3a7631`
pagination/dedupe hardening, `9b55054` final pagination/append-bound fix, `b3dd90e`
review/verification evidence, `17a9979` founder completion approval record. Pushed
and merged to `staging` via PR #426 at merge commit `b2e71ee` on 29 December 2026
after all required CI checks passed. The migration was edited in place on the
unmerged branch (all DB verification used fresh disposable local databases); no
shared staging/production database applied an earlier revision before merge.

## 8. Initial independent specialist reports on `34ee728`

All six selected specialists returned **CHANGES REQUIRED** with no BLOCKING/CRITICAL findings:

| Specialist | Key findings on `34ee728` |
|---|---|
| `code-reviewer` | HIGH: production evidence attributed to workflow ref `head_sha` rather than dispatch `release_sha`; loose founder approval parsing/supersession. MEDIUM: rate-limit hint ignored/docs mismatch; misleading empty-state and release environment wording. LOW: tone for in-progress runs, malformed record handling, weak token test. |
| `architecture-reviewer` | HIGH: comments read oldest first (first 100 only); rate-limit backoff not implemented. MEDIUM: worker SELECT broader than needed; release/approval environment mislabel; loose approval snapshot/supersession; staging activation not wired by workflow; lease sizing/lease-loss detection. LOW/INFO: unused option, clock/partial failure, schema hardenings. |
| `security-auditor` | MEDIUM: founder approval parser diverges from authoritative gate; repo dot-segment validation; semantic evidence constraints; rate-limit hint; malformed record batch failure; token permission docs. LOW: traversal, semantic constraints, docs. Confirmed token custody, fixed origin/redirect refusal/bounds, RLS/grants, no GitHub write path. |
| `database-reviewer` | MEDIUM: evidence type/environment not cross-constrained; missing DB assertions for oversized object payload, field bounds, API RLS probes and trigger function EXECUTE revocations. LOW: test cleanup transaction, worker trigger-vs-grant test naming, changed-content snapshot semantics. |
| `test-reviewer` | HIGH: repository dot-segment traversal unvalidated/untested. MEDIUM: 16 KB payload bound untested, bounded-list not asserted, vacuous token assertion, secret classification not explicitly asserted, production failure path untested. LOW: lease expiry takeover, weak negative UI assertions, token rejection assertions, dead option, timer lifecycle, list clamping. |
| `devops-platform-engineer` | HIGH: production evidence SHA misattribution. MEDIUM: runbook activation path requires undisclosed workflow change; rate-limit docs mismatch; comment 100-comment gap. LOW: shutdown/lease recovery, malformed tuning diagnostics, duplicated validation patterns, clock skew. Confirmed no production activation/workflow edits in commit. |

## 9. Findings and remediation

Remediation implemented after first review:

- **Production evidence SHA (HIGH):** production rows now clearly describe a workflow run on the
  observed ref commit, include `shaBasis: "workflow_ref_head"` and `releaseShaVerified: false`, and
  documentation explicitly states GitHub REST does not expose `workflow_dispatch` inputs; exact
  release-SHA correlation would need a separately authorised workflow change. Added regression
  tests and UI disclosure.
- **Founder approval semantics (HIGH/MEDIUM):** copied the canonical first-line exact
  `/approve-release <sha>` parser, restricted SHA correlation to issue body references, captured
  only the latest founder command per issue, marked edited comment snapshots, and documented rows
  as point-in-time snapshots. Added tests for later-line/extra-word/quoted/uppercase/title-only
  commands and superseding approvals.
- **Comment pagination (HIGH/MEDIUM):** remediation v1 used unsupported issue-endpoint sort
  parameters; remediation v2 retrieves the newest up to 100 comments via bounded `Link` last-page
  pagination (first, last, and preceding page if needed; up to three requests per issue), matching
  GitHub's ascending issue-comment order; docs and adapter tests corrected.
- **Rate-limit backoff (MEDIUM):** worker now honours bounded `retryAfterSeconds` in the failed-job
  `next_run_at`; docs updated; regression test added.
- **Environment model (MEDIUM):** added `release` environment for release-candidate/founder-approval
  evidence, DB consistency constraint coupling evidence type to environment, founder approval
  status check, and API/OpenAPI/client/UI updates.
- **Least privilege (MEDIUM):** removed worker SELECT policy/grant on `release_evidence`; worker
  append uses the bounded `engineering.append_release_evidence(jsonb)` definer function with
  `ON CONFLICT DO NOTHING` (single statement per batch, max 200 records, worker-only execute); DB
  assertions updated. Added lease-expiry takeover and changed-snapshot append tests; cleanup runs
  in one transaction.
- **Dedupe efficiency (MEDIUM):** replaced per-record duplicate fallback with the bounded append
  function; added mixed duplicate+new batch and function dedupe tests; lease sizing accounts for
  up to three comment requests per issue.
- **Repository validation (HIGH/MEDIUM):** stricter owner/repo pattern shared by config and adapter
  rejecting dot traversal/trailing dots; DB check aligned; negative tests added.
- **DB assertions (MEDIUM):** added oversized 16 KB object payload, summary/source/status/fingerprint/URL
  bounds, consistency constraints, repository traversal, function EXECUTE revocations and API RLS
  role probes.
- **Robustness/ops (LOW/MEDIUM):** URL over-length now becomes null; malformed records skipped;
  lease sized from worst-case request budget (`releaseEvidenceLeaseMs`); lease-loss and completion
  failure logged; unused option removed; next-run uses completion clock; runbook accurately states
  workflow activation boundary, exact token permissions, snapshot semantics and production SHA
  caveat.
- **Tests/contracts (MEDIUM/LOW):** added non-vacuous token-leak error case, explicit
  `ENGINEERING_GITHUB_*` contract/secret-placeholder assertions, bounded list/order assertions,
  `max(200)` schema bound, production failure/in-progress capture, UI tone/release/empty-state
  tests, active lease-loss logging and claim-failure tests.

## 10. Second independent review and final confirmation

Second reviews on `1d782ff`:

| Specialist | Verdict | Remaining findings |
|---|---|---|
| `code-reviewer` | CHANGES REQUIRED | MEDIUM: issue-comment `sort`/`direction` parameters unsupported on issue-scoped endpoint, so newest-100 claim inaccurate. |
| `architecture-reviewer` | CHANGES REQUIRED | HIGH: same comment retrieval defect; MEDIUM: per-row duplicate fallback costly on every steady-state poll. |
| `security-auditor` | PASS | LOW/INFO residuals only; prior findings resolved. |
| `database-reviewer` | PASS | LOW/INFO residuals only; prior findings resolved. |
| `test-reviewer` | CHANGES REQUIRED | MEDIUM: mixed duplicate+new batch dedupe path untested. |
| `devops-platform-engineer` | PASS | LOW residuals only; prior findings resolved/documented. |

Third remediation (`b3a7631`): replaced unsupported comment sort params with bounded `Link`
`rel="last"` last-page pagination using only supported `per_page`/`page` parameters (newest up to
100 comments, max three requests per issue, lease sizing updated); replaced per-record duplicate
fallback with bounded `SECURITY DEFINER` `engineering.append_release_evidence(jsonb)` function
(worker-only execute, max 200 records, `ON CONFLICT DO NOTHING`); added mixed batch and append
function tests.

Final confirmation on `b3a7631`:

| Specialist | Verdict | Remaining finding |
|---|---|---|
| `code-reviewer` | CHANGES REQUIRED | MEDIUM: `lastPage === 2` partial-page branch returned only page 2 for issues with 101-199 comments. |
| `architecture-reviewer` | CHANGES REQUIRED | Same pagination boundary defect (HIGH in architecture classification); all other findings resolved. |
| `security-auditor` | PASS | Pagination boundary defect noted as data-completeness LOW only. |
| `database-reviewer` | PASS | LOW: append function NULL guard/probes missing. |
| `test-reviewer` | CHANGES REQUIRED | MEDIUM: same 101-199 comment boundary bug and missing test. |
| `devops-platform-engineer` | CHANGES REQUIRED | MEDIUM: same 101-199 comment pagination boundary defect. |

Final remediation (`9b55054`): fixed `lastPage === 2` partial-page merge using already-fetched page
1 (no extra request), added single-page and 101-199 comment pagination tests, added append function
NULL/non-array/>200-record DB probes and NULL guard, added UI null-URL test, asserted lease-expiry
test setup row count and removed the vacuous worker token assertion.

Final independent confirmation on final code commit `9b55054`:

| Specialist | Final verdict | Residuals |
|---|---|---|
| `code-reviewer` | **PASS** | LOW/INFO: gate script still reads first 100 comments (out of scope); in-place migration on unmerged branch; direct worker insert grant retained; verified via targeted/static checks. |
| `architecture-reviewer` | **PASS** | LOW/INFO: helper naming; production ref-SHA boundary; 20-SHA cap; snapshot visibility; long worst-case lease; direct insert retained. |
| `security-auditor` | **PASS** | LOW/INFO: direct insert hardening future; in-place migration confirmation; documented boundaries. |
| `database-reviewer` | **PASS** | LOW: cleanup global/owner-dependent in isolated test DB; all prior findings resolved. |
| `test-reviewer` | **PASS** | LOW: worker start/stop and completion-rejection timer branches untested; in-place migration process note. |
| `devops-platform-engineer` | **PASS** | LOW: unbounded in-flight shutdown/no kill_timeout; malformed tuning generic disable reason; completion-clock skew; malformed Link fallback; in-place migration confirmation. |

All six required specialists gave final **PASS** with no unresolved BLOCKING, CRITICAL, HIGH or
MEDIUM findings on final code commit `9b55054`.

## 11. Final verification gate

All final checks on `9b55054` are recorded in Section 6 and passed:

- `pnpm typecheck`, `pnpm lint`, `lint:boundaries`, `lint:migrations`, `docs:check`, `config:check`, `format:check`, `security:secrets`.
- Targeted Vitest 7 files / 92 tests.
- Full Vitest `pnpm exec vitest run --testTimeout=30000`: 241 files / 2105 passed, 43 files / 265 skipped. (Known pre-existing parallel subprocess timing flake documented; passed standalone/final rerun.)
- `pnpm test:db`: 131 migrations, 12 engineering tables, all release-evidence RLS/grant/immutability/constraint/append-function probes passed on a disposable local DB.
- `pnpm test:worker`: 5 files / 33 tests passed against a freshly migrated local DB.
- `check:toolchain`, `agents:check`, `topology:verify`, `test:contracts` (29 tests), `test:push-protection`, `test:release`, `test:main-approval`, `test:topology`, `test:gates` (41/41).
- `openapi:check` passed; `openapi:diff` and `visual:check` dormant.
- `build:all`, `bundles:check` (4 bundles within 200 KB gzip), `build:server`, `test:api`, `test:worker-smoke` passed.

Post-merge evidence (29 December 2026): PR #426 all required CI checks passed;
merged to `staging` at `b2e71ee`. Post-merge `CI`, `Staging deployment gate`,
`Staging Fly deployment` and `Protected branch guard` workflows all completed
successfully.

## 12. DoD verification

| # | Condition | Status |
|---|---|---|
| DoD-01 | R-01-R-07 implemented within scope | Met - execution evidence in Sections 1-4 and 9 |
| DoD-02 | Targeted/full checks and DB migrations pass | Met - Section 6 and 11; one known pre-existing timing flake passed standalone and final rerun |
| DoD-03 | Independent specialist reviews recorded and findings resolved | Met - all six final PASS on `9b55054`, Section 10 |
| DoD-04 | Explicit founder completion approval recorded | Met - **APPROVED** 29 December 2026 (`FOUNDER-EP-UPD-006-2026-12-29`) |

## 13. Outstanding issues and accepted non-blocking conditions

The following non-blocking LOW/INFO residuals were accepted with founder completion approval (`FOUNDER-EP-UPD-006-2026-12-29`):

- Production workflow-run evidence is keyed to the observed workflow ref `head_sha` with explicit
  `shaBasis: "workflow_ref_head"` / `releaseShaVerified: false` and UI/runbook/architecture
  disclosures; exact dispatched `release_sha` correlation needs a separately authorised workflow
  change because GitHub REST does not expose `workflow_dispatch` inputs.
- Evidence worker reads newest up to 100 comments via bounded last-page pagination while the
  existing production release gate script independently fetches the first 100; on issues with more
  than 100 comments evidence may observe a newer founder comment than the gate and must never
  replace the gate. Recorded in runbook.
- Worker retains direct insert-only table grant alongside the bounded append function for
  trusted-worker simplicity and DB probe coverage; both paths are bounded by the same table
  constraints and immutability triggers.
- Operational LOWs: `stop()` awaits in-flight polling without a deadline and Fly configs have no
  `kill_timeout`; malformed optional GitHub tuning variables fail closed with a generic disabled
  reason; completion-clock `next_run_at` has minor DB/worker skew sensitivity; malformed `Link`
  header falls back to oldest page; long worst-case lease recovery documented; worker timer
  lifecycle/`completeJob` rejection branches untested; repository integration cleanup requires an
  isolated test DB and owner role; helper naming/in-place migration process notes.
- Staging/production GitHub configuration is not wired into existing deployment workflows; enabling
  capture requires separately authorised workflow change or manual Fly secret staging/worker start.
  Production Telegram activation, production GitHub activation and retention periods remain
  separately authorised.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | **APPROVED - 29 December 2026** (`FOUNDER-EP-UPD-006-2026-12-29`) - completion approved ("approved") |
| Approval scope | Phase 4 read-only GitHub release-evidence integration, including acceptance of non-blocking LOW/INFO residuals in Section 13 |
| Task status | `COMPLETED` |
| Next authorised action | Push branch and merge verified implementation to `staging` through the required PR/CI process; staging/production GitHub activation, production Telegram activation and retention periods remain separately authorised |
