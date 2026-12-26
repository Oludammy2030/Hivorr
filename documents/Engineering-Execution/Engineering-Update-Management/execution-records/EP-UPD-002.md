# EP-UPD-002 — Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-002` — Phase 1 engineering monitoring foundation |
| **Programme** | Engineering Update Management - Phase 1 |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-002-engineering-monitoring-foundation`; implementation commit to be recorded after review |
| **Current / final status** | `REQUIRES_REVIEW` — implementation and developer verification complete; independent specialist review pending |
| **Founder approval status** | Implementation scope approved "approve both" on 26 December 2026; completion approval pending |

## 1. Implementation summary

Added the Phase 1 read-only engineering monitoring foundation:

- `engineering` schema (nine tables, forced RLS, API read policies, worker ingest policies, least-privilege grants, `engineering.import_sbom` definer function, `admin.engineering.read` permission seeded to founder/governance_admin/auditor).
- `engineering` Nest module + service + controller exposing `GET /v1/control/engineering/overview`.
- Worker `EngineeringMonitorWorker` + repository: lease-protected `osv_advisories` (4h) and `npm_registry_releases` (24h) jobs, source health and sanitized run history.
- OSV/npm adapters with fixed origins, 10s abort timeout, redirects refused and stable error codes.
- CycloneDX SBOM normaliser, `engineering:sbom-import` CLI and idempotent import function.
- Control Portal "Engineering" nav section and read-only Engineering Update Management view (Overview, Software Inventory, Security Advisories, Monitoring Health).
- Pinned CI tooling: Syft v1.58.0, OSV-Scanner v2.8.1, Gitleaks v8.30.1, Trivy 0.77.0, all by digest; SBOM artifact; OSV High/Critical gate; Gitleaks config; Trivy Dockerfile config gate.
- OpenAPI contract + generated client, boundary linter eleven-module update, schema baseline regeneration, tests.

## 2. Files created or modified

| Action | Path |
|---|---|
| Created | `supabase/migrations/20261226000400_engineering_create_monitoring_tables.sql` |
| Created | `server/src/modules/engineering/index.ts`, `engineering.ts`, `engineering.service.ts` |
| Created | `server/src/api/engineering.controller.ts` |
| Created | `server/src/integrations/engineering/index.ts`, `sources.ts` |
| Created | `server/src/worker/engineering-monitor-repository.ts`, `engineering-monitor-worker.ts` |
| Created | `apps/control/src/EngineeringUpdatePage.tsx` |
| Created | `scripts/lib/cyclonedx.mjs`, `scripts/engineering-sbom-import.mjs`, `scripts/check-engineering-osv.mjs` |
| Created | `.gitleaks.toml` |
| Modified | `server/src/app.module.ts`, `server/src/worker.ts`, `server/src/domain/capabilities.ts`, `packages/shared/src/capabilities.ts` |
| Modified | `server/src/contracts/schemas.ts`, `server/src/openapi/operations.ts`, `server/src/openapi/schemas.ts` |
| Modified | `apps/control/src/App.tsx`, `api.ts`, `routes.ts`; generated `openapi/openapi.json`, `packages/api-client/src/index.ts` |
| Modified | `package.json`, `scripts/lint-boundaries.mjs`, `scripts/test-db-migrations.mjs`, `supabase/schema-baseline.txt`, `.github/workflows/ci.yml` |
| Created tests | `tests/engineering-{domain,cyclonedx,sources,worker,capability,osv-gate}.test.ts` |
| Modified tests | `tests/{workspace-contracts,module-boundaries,geo-boundaries,openapi-route-coverage}.test.ts` |
| Created docs | `documents/Engineering-Execution/Engineering-Update-Management/README.md`, `Founder-Decisions.md`, `EP-UPD-001`/`EP-UPD-002` task and execution records |

## 3. Security, architecture and regression considerations

- API read path requires control audience, authenticated session, `admin.engineering.read` capability and RLS policy; API has SELECT only, worker has DML on engineering tables; worker cannot access other module schemas through this module.
- Source adapters contact only `https://api.osv.dev` and `https://registry.npmjs.org`; redirects are refused, 10s timeout, responses bounded by caps; errors contain stable codes only, not response bodies.
- `admin.engineering.read` is seeded only to founder, governance_admin and auditor.
- `updateAvailable` is computed only for stable numeric semver; unknown/prerelease/missing values return null and UI shows "Update state unknown".
- Withdrawn OSV advisories are stored with `withdrawn` match status and shown as withdrawn, not active.
- No install, approval, deployment, Telegram, AI runtime or financial/identity path was changed.

## 4. Audit-readiness impact note

Adds governance-read permission and monitoring records; no money, identity, personal data or legal obligation classification changed. New read path is capability-gated and RLS-protected. Audit retention not altered; no automatic deletion.

## 5. Specialist selection and review assignments

| Specialist | Required | Rationale | Assignment | Initial verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes - mandatory | Mandatory implementation review | Final diff, requirements R-01-R-08, tests and UI | Pending |
| `architecture-reviewer` | Yes | New module, schema, worker and adapter boundaries | Module/schema/worker/CI architecture | Pending |
| `security-auditor` | Yes | External fetch, RLS/grants, capability, CI tools, secret allowlist | Security boundaries, source/error handling, CI gates | Pending |
| `test-reviewer` | Yes | RLS/worker/adapter/OSV gate tests, DB migration tests | Test strategy and evidence | Pending |
| `database-reviewer` | Yes | New schema, RLS, policies, grants, definer function, baseline | Migration, seed, baseline, imports | Pending |
| `devops-platform-engineer` | Yes | New worker jobs, leases, pinned CI images, SBOM artifact | Worker/CI/container digests | Pending |
| `product-ux-reviewer` | Yes | New Control Portal section/view | Route, truthfulness, usability, responsiveness | Pending |

## 6. Tests, checks and developer verification

| Check | Command | Result |
|---|---|---|
| Migration lint | `pnpm lint:migrations` | Pass — 127 migrations (116 strict, 11 legacy) |
| Fresh PostgreSQL 17 migration/RLS/data suite | `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm test:db` | Pass — all migrations including `20261226000400`; nine engineering tables forced RLS, three role mappings, worker import, API deny and allow verified |
| Schema baseline | disposable DB + `apply-migrations.mjs` + `db-schema-snapshot.mjs --out supabase/schema-baseline.txt` | Regenerated; 340 insertions/9 deletions |
| Typecheck | `pnpm typecheck` | Pass |
| Lint | `pnpm lint` | Pass — 0 baseline/new/stale |
| Boundaries | `pnpm lint:boundaries` | Pass — 11 server modules |
| Targeted tests | `vitest run` engineering tests + workspace/module-boundary/openapi tests | Pass (63 tests at time of run; OSV gate test added after) |
| Full suite | `pnpm test` | One failure: `tests/logistics-tracking-stream-service.test.ts` heartbeat timing; alone immediately re-run **PASS** (5/5), recorded as flaky baseline, unrelated to this diff |
| Build | `pnpm build:all`, `pnpm build:server` | Pass |
| OpenAPI | `pnpm openapi:generate` | Pass — 263 paths; generated client updated |
| Format | `pnpm format:check` | Pass after formatting `scripts/check-engineering-osv.mjs` |
| Secrets/audit | `pnpm security:secrets`, `pnpm security:deps` | Pass — 1851 files clean; 2 moderate findings, no High/Critical |
| Syft | pinned image, dir scan with exclusions | Pass — CycloneDX JSON 823471 bytes, 613 components |
| OSV-Scanner | pinned image, `scan source --lockfile pnpm-lock.yaml --format json` | Exit 1 due 2 Medium `semver` findings; `check-engineering-osv.mjs` PASS (high_or_critical=0) |
| Gitleaks | pinned image, `.gitleaks.toml` allowlist | Pass — no leaks; initial 55 findings were synthetic generic/Stripe keys in tests/docs/ignored E2E artifacts only |
| Trivy config | pinned image, Dockerfile only | Pass — 0 misconfigurations |
| Trivy full repo fs | attempted | Timed out locally; not yet wired as a CI step (only Dockerfile config is gated) |

## 7. Git status and diff summary

Working branch `feat/ep-upd-002-engineering-monitoring-foundation`, based on `chore/ep-upd-001-picomatch-cleanup` at `48944d5`; all changes are in the authorised Phase 1 scope. No push yet.

## 8-10. Independent specialist reports / findings / second review

Pending. Reviews to be requested for the final committed revision. No founder completion approval has been granted.

## 11. Final verification gate

Implementation and developer checks listed above. Independent review pending; no final completion gate passed.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | Phase 1 requirements implemented | Met in working tree |
| DoD-02 | Checks pass, baseline/flaky recorded | Met for run checks; final post-review recheck pending |
| DoD-03 | Independent specialist reviews | Pending |
| DoD-04 | Founder completion approval | Pending |

## 13. Outstanding issues and limitations

- Full-suite heartbeat timing test is flaky under parallel load; passes alone.
- OSV-Scanner reports two pre-existing Medium `semver` findings; not High/Critical and not changed in this task.
- Trivy full-repository filesystem scan timed out locally and is not gated; CI currently runs Trivy Dockerfile misconfiguration scan only. Full image/SBOM vulnerability scanning remains a later enhancement.
- `engineering.import_sbom` CLI requires a database deployment step to populate real inventory; no automatic CI-to-database ingestion is wired yet.
- Schema baseline regenerated from local disposable PostgreSQL 17.
- No Telegram, approval, deployment or scoring workflow exists yet (Phases 2-4).

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (implementation scope approved 26 December 2026, "approve both") |
| Approval scope | Implementation of EP-UPD-002 as scoped above |
| Task status | `REQUIRES_REVIEW` |
| Next authorised action | Independent specialist review, remediation, second review, founder completion decision |
