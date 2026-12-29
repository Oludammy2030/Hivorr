# EP-UPD-006 - Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-006` - Phase 4 read-only GitHub release-evidence integration |
| **Programme** | Engineering Update Management - Phase 4 |
| **Execution date** | 29 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-006-release-evidence`, initial implementation in progress |
| **Current / final status** | `IN_PROGRESS` |
| **Founder approval status** | Phase 4 direction authorised 29 December 2026 ("proceed"); completion approval pending |

## 1. Implementation summary

Implemented the read-only Phase 4 release-evidence slice:

- Added migration `supabase/migrations/20261229000100_engineering_add_release_evidence.sql` with the
  append-only `engineering.release_evidence` table, forced RLS, capability-gated API select policy,
  migration-owner-only definer policy, worker select/insert policies, immutability/truncate guard
  triggers, bounded constraints, dedupe constraint, and the `engineering_release_evidence` job-lease
  key.
- Added the fixed-origin (`https://api.github.com`) read-only GitHub adapter with GET-only methods,
  bearer auth, redirect refusal, timeout, 2 MB response bound, validated repositories/workflows and
  stable sanitised errors. No GitHub write method exists.
- Added the release-evidence repository and polling worker. It claims the evidence job lease, reads
  recent staging/production workflow runs, release-candidate issues and founder
  `/approve-release <sha>` comments, creates fingerprinted evidence drafts for the four evidence
  categories and appends them with dedupe conflict handling. It never writes to GitHub and never logs
  the token.
- Added optional worker-only configuration (`ENGINEERING_GITHUB_REPOSITORY`,
  `ENGINEERING_GITHUB_TOKEN`, `ENGINEERING_GITHUB_FOUNDER_LOGIN`,
  `ENGINEERING_GITHUB_POLL_INTERVAL_MS`, `ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS`,
  `ENGINEERING_GITHUB_RUNS_LIMIT`) to `config.ts`, the configuration contract and `.env.example`.
  Unset/invalid configuration disables only the evidence worker with no GitHub network call; the API
  role never receives the token. Wired the worker into `server/src/worker.ts` start/stop/logging.
- Extended the engineering overview contract, service query, OpenAPI document and generated client
  with bounded (`limit 200`) `releaseEvidence` rows.
- Added a read-only Control Portal **Release evidence** tab with source links, empty/disabled notice
  and truthful non-authority wording.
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
  select/insert only; update/delete/truncate are rejected by triggers; duplicate dedupe tuples are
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

Initial pre-review checks (before commit):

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

Remaining post-commit gates (`openapi:check`, `openapi:diff`, `visual:check`, `bundles:check`,
`test:api`, `test:worker-smoke`, remaining gate scripts) and specialist reviews are still pending.

## 7. Git status

Branch `feat/ep-upd-006-release-evidence`, based on `staging` at `a3b5b1e`. Initial implementation
commit subject: `feat(engineering): add read-only GitHub release evidence`. Reviews and remediation
to follow on this branch; not yet pushed or merged.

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
| Founder approval status | `PENDING` completion approval (Phase 4 direction authorised 29 December 2026) |
| Approval scope | Phase 4 read-only GitHub release-evidence integration |
| Task status | `IN_PROGRESS` |
| Next authorised action | Commit initial implementation, independent specialist reviews, remediation, final verification and founder completion decision |
