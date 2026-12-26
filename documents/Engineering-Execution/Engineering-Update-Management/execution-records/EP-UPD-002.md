# EP-UPD-002 — Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-002` — Phase 1 engineering monitoring foundation |
| **Programme** | Engineering Update Management - Phase 1 |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-002-engineering-monitoring-foundation`; code commits `c3eb0cc` (initial), `596c91e`, `884cb66`, `8e57447`, `43398ca`, `b2751e2` (final code), records `412fe32`; merged to `staging` via PR #376 at `50fa5f1`; CI permission follow-up `08e38be` merged via PR #378 at `d6d0a92`; baseline `ee416f3` |
| **Current / final status** | `COMPLETED` — independent reviews recorded, CI and staging deployment green, founder completion approval recorded 26 December 2026 |
| **Founder approval status** | **APPROVED** 26 December 2026 (`FOUNDER-EP-UPD-2026-12-26`) — completion and recorded acceptance items approved; implementation scope originally approved "approve both" on 26 December 2026 |

## 1. Implementation summary

Added the Phase 1 read-only engineering monitoring foundation:

- `engineering` schema (9 tables, forced RLS, capability-gated API read policies, least-privilege worker grants, `engineering.import_sbom` definer function with per-environment advisory lock, `admin.engineering.read` permission seeded to founder/governance_admin/auditor, bounded target cursor and cycle failure state).
- `engineering` Nest module + service + controller exposing `GET /v1/control/engineering/overview`; controller loads platform authority (`loadAdminAuthority` + `withPlatformAuthority`) before capability check and appends an `engineering.overview_read` audit record inside that transaction.
- Worker `EngineeringMonitorWorker` + repository: lease-protected `osv_advisories` (4h) and `npm_registry_releases` (24h) jobs, 30-minute lease vs 20-minute run deadline, stale-run reaping, cursor-paged 200-target batches with ~1-minute continuation runs, cycle failure state (`cycle_has_failures`), source health and sanitized run history.
- OSV/npm adapters with fixed origins, redirects refused, streamed 2 MB response cap, 10s request timeout, bounded 429 retry, OSV 100-target chunks, per-target/per-package failure isolation and stable error codes without upstream body leakage.
- CycloneDX SBOM normalizer, `engineering:sbom-import` CLI requiring least-privilege `WORKER_DATABASE_URL`, idempotent import preserving original `imported_by`, multi-version support, no automatic retention deletion of historical advisories (current-scoped read models).
- Control Portal "Engineering" nav section and read-only Engineering Update Management view (Overview, Software inventory with search/filters, Security advisories, Monitoring health) with truthful unknown/withdrawn/failure states, focus management, live regions, accessible table names and keyboard-accessible table scroll regions.
- Pinned CI tooling: Syft v1.58.0, OSV-Scanner v2.8.1, Gitleaks v8.30.1, Trivy 0.77.0 by digest; SBOM artifact/checksum and `if: always()` upload; High/Critical/unknown-severity OSV gate accepting clean `{"results":[]}`; Gitleaks allowlist limited to 13 named tracked test/doc files; Trivy Dockerfile configuration gate.
- OpenAPI contract + generated client, boundary linter eleven-module update, schema baseline regeneration, operations runbook and tests.

## 2. Files created or modified

| Action | Path |
|---|---|
| Created | `supabase/migrations/20261226000400_engineering_create_monitoring_tables.sql` |
| Created | `server/src/modules/engineering/index.ts`, `engineering.ts`, `engineering.service.ts` |
| Created | `server/src/api/engineering.controller.ts` |
| Created | `server/src/integrations/engineering/index.ts`, `sources.ts` |
| Created | `server/src/worker/engineering-monitor-repository.ts`, `engineering-monitor-worker.ts` |
| Created | `apps/control/src/EngineeringUpdatePage.tsx` |
| Created | `scripts/lib/cyclonedx.mjs`, `scripts/engineering-sbom-import.mjs`, `scripts/check-engineering-osv.mjs`, `.gitleaks.toml` |
| Modified | `server/src/app.module.ts`, `server/src/worker.ts`, `server/src/domain/capabilities.ts`, `packages/shared/src/capabilities.ts` |
| Modified | `server/src/contracts/schemas.ts`, `server/src/openapi/operations.ts`, `server/src/openapi/schemas.ts` |
| Modified | `apps/control/src/App.tsx`, `api.ts`, `routes.ts`, `foundation.css`; generated `openapi/openapi.json`, `packages/api-client/src/index.ts` |
| Modified | `package.json`, `scripts/lint-boundaries.mjs`, `scripts/test-ci-gates.mjs`, `scripts/test-db-migrations.mjs`, `supabase/schema-baseline.txt`, `.github/workflows/ci.yml` |
| Created tests | `tests/engineering-{domain,cyclonedx,sources,worker,worker-repository,capability,osv-gate,service,api}.test.ts`, `tests/engineering-update-page.test.tsx` |
| Modified tests | `tests/{workspace-contracts,module-boundaries,geo-boundaries,openapi-route-coverage,ci-pipeline}.test.ts` |
| Created docs | `documents/Engineering-Execution/Engineering-Update-Management/README.md`, `Founder-Decisions.md`, `OPERATIONS-RUNBOOK.md`, `EP-UPD-001`/`EP-UPD-002` task and execution records |

## 3. Security, architecture and regression considerations

- API read requires control audience, authenticated session, platform-scoped `admin.engineering.read` capability (composed from role/permission rows with denials), plus RLS in PostgreSQL; API has SELECT only on engineering tables; worker writes only engineering bookkeeping and invokes the definer import function; `hivorr_readonly` has no engineering access.
- `engineering.import_sbom` is `SECURITY DEFINER`, `search_path = ''`, PUBLIC revoked, execute granted only to `hivorr_worker`, validates all inputs, locks per environment, supports multi-version current installations, preserves original `imported_by`, and deletes no historical advisory observations. Runbook requires confirming the migration role can operate under forced RLS in each deployed environment before production import.
- Source adapters contact only fixed HTTPS origins with `redirect: "error"`, 10s timeout, incremental 2 MB response cap, bounded single 429 retry, stable error codes only, and bounded OSV/npm batches.
- `updateAvailable` is computed only for stable numeric semver; unknown/prerelease/missing values return null and the UI shows "Update state unknown". Withdrawn advisories are displayed as withdrawn, not active; historical matches are retained and excluded from current-installation views.
- Worker lease: 30-minute lease vs 20-minute deadline; partial cycles continue after ~60s; source health stays degraded/failed while a cycle has failures and resets only after a subsequent complete clean cycle.
- No install, approval, deployment, Telegram, AI runtime or financial/identity path was changed. `ARCHITECTURE.md` updated to eleven modules/`engineering` schema, pending founder approval as part of completion.

## 4. Audit-readiness impact note

Adds governance-read permission and monitoring/audit records; no money, identity, personal data or legal obligation classification changed. New read path is capability-gated, audited and RLS-protected. Historical rows are retained (no automatic deletion) pending founder-approved retention periods. No purge/archive plan exists yet.

## 5. Specialist selection and review assignments

| Specialist | Required | Rationale | Reviews performed | Final verdict/status |
|---|---|---|---|---|
| `code-reviewer` | Yes — mandatory | Mandatory implementation review | First `c3eb0cc`, second `596c91e`, third `884cb66`, final `8e57447`/`43398ca`/`b2751e2` | PASS WITH CONDITIONS — no MEDIUM+; LOW residuals/acceptance |
| `architecture-reviewer` | Yes | Module/schema/worker/adapter boundaries | First `c3eb0cc`, second `596c91e`, third `884cb66`, final `43398ca`/`b2751e2` | PASS WITH CONDITIONS — founder acceptance items only |
| `security-auditor` | Yes | External fetch, RLS/grants, capability, CI tools | First `c3eb0cc`, second `596c91e`, third `884cb66`, final `8e57447`/`43398ca` | PASS WITH CONDITIONS — LOW residuals/acceptance |
| `test-reviewer` | Yes | RLS/worker/adapter/gate/UI tests | First `c3eb0cc`, second `596c91e`, third `884cb66`, final `43398ca` | PASS WITH CONDITIONS — code/test conditions resolved; records commit required (this commit); LOW residuals |
| `database-reviewer` | Yes | Schema, RLS, policies, grants, definer function, paging | First `c3eb0cc`, second `596c91e`, third `884cb66`, final `43398ca`/`b2751e2` | PASS — informational residuals only |
| `devops-platform-engineer` | Yes | Worker leases, scheduling, CI pins/artifacts, runbook | First `c3eb0cc`, second `596c91e`, third `884cb66`, final `8e57447`/`43398ca` | PASS WITH CONDITIONS — code conditions resolved; acceptance/evidence items |
| `ui-ux-product-experience-specialist` | Yes | Control Portal view | Reviewed `884cb66`, `8e57447`, final `43398ca`/`b2751e2` | PASS WITH CONDITIONS — UX-11/12/13/15 resolved; UX-01 exception and LOW residuals need acceptance |

`financial-systems-reviewer`, `ai-systems-reviewer` and `business-domain-reviewer` were not selected: no financial logic, AI runtime/model or business policy/lifecycle was introduced.

## 6. Tests, checks and developer verification

Final code revision `b2751e2` (code identical to `43398ca` except removal of duplicate authority error alert in `App.tsx`):

| Check | Command | Result |
|---|---|---|
| Migration lint | `pnpm lint:migrations` | Pass — 127 migrations (116 strict, 11 legacy) |
| Fresh PostgreSQL 17 schema/RLS/grants/data suite | `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm test:db` | Pass — all migrations applied; 9 engineering tables forced RLS; 9 API capability policies; three role mappings; least-privilege function/table/column grants; multi-version import/idempotency/provenance retention/last_seen_at retention/historical advisory retention/multi-environment distinct summary counts; API deny/no-permission/allow verified |
| Schema baseline | disposable DB + `apply-migrations.mjs` + `db-schema-snapshot.mjs --out supabase/schema-baseline.txt` | Regenerated — includes `target_cursor`, `cycle_has_failures`, row-state policy and constraints |
| DB-backed worker repository tests | disposable DB + `WORKER_TEST_DATABASE_URL=... pnpm exec vitest run tests/engineering-worker-repository.test.ts` | Pass — 5/5: lease ownership/expiry, cursor paging/`hasMore`/dev exclusion, failure escalation/progress/success cycle state/stale-run reaping/terminal row update denial, advisory replacement/compact evidence/retention, latest release toggling |
| Targeted engineering/contract tests | `vitest run` engineering-* + workspace/module/openapi/audience tests | Pass — 51 tests at final audit batches; earlier 82-test batch before final low-severity additions |
| Full suite (final) | `pnpm test` on `b2751e2` | Pass — 234 files passed / 41 skipped (275), 2009 tests passed / 253 skipped (2262) |
| Transient baseline observation | `pnpm test` on `43398ca` first run | 2 transient failures (including pre-existing `tests/logistics-tracking-stream-service.test.ts` heartbeat timing); immediate clean full rerun passed all 2009 tests. Recorded as flaky baseline, unrelated to this diff |
| Typecheck | `pnpm typecheck` | Pass |
| Lint | `pnpm lint` | Pass — 0 baseline/new/stale |
| Boundaries | `pnpm lint:boundaries` | Pass — 374 workspace, 159 frontend, 11 server modules |
| Format | `pnpm format:check` | Pass — 593 changed files formatted |
| Build | `pnpm build:all`, `pnpm build:server` | Pass |
| API/worker smoke | `pnpm test:api`, `pnpm test:worker-smoke` | Pass |
| OpenAPI | `pnpm openapi:generate`, `pnpm openapi:check` | Pass — 263 paths; generated client unchanged |
| Secrets/audit | `pnpm security:secrets`, `pnpm security:deps` | Pass — clean (1882 files); 2 moderate findings, no High/Critical |
| Contracts/config/docs | `pnpm test:contracts`, `pnpm config:check`, `pnpm docs:check` | Pass — 29 tests, 82 keys/19 secrets, 5 phase plans/159 identifiers |
| Syft | pinned image, dir scan with exclusions | Pass — CycloneDX JSON 823471 bytes, 613 components; CLI import into disposable DB succeeded (584 normalised components / 584 current installations / 559 component rows) |
| OSV-Scanner | pinned image, `scan source --lockfile pnpm-lock.yaml --format json` | Scanner exit 1 due 2 pre-existing Medium `semver` findings; gate PASS `groups=2 high_or_critical=0 invalid=0 result=PASS`. Clean fixture scan verified pinned scanner returns `{"results":[]}` exit 0 and gate passes |
| Gitleaks | pinned image, `.gitleaks.toml` | Tracked/non-local-artifact findings 0. Local scan reports 18 findings only in gitignored `artifacts/e2e/*.json`; clean CI checkout has none. Allowlist limited to 13 named tracked files for 2 rules |
| Trivy config | pinned image, Dockerfile only | Pass — 0 misconfigurations |
| CI gates | `pnpm test:gates`, `pnpm agents:check` | Pass after rename/registry update — `test:gates` 41/41; `agent governance: PASS (10 specialists, 5 AGL documents; registry/frontmatter/permissions/evidence aligned)` |
| Browser/runtime UX | not executed | Static review only; 375/768/1280 layout, keyboard focus, screen-reader announcements and hit-area measurement remain manual verification items |

| Rebased-on-staging verification | merge of `origin/staging` (`4148302`) into branch + PR CI | Pass after resolving already-merged UX specialist rename/registry conflicts; `pnpm test` clean rerun 234 files/2009 tests; typecheck/lint/boundaries/migrations/format/agents/gates/openapi/build/security pass; one transient OSV gate test timeout raised to 15s in `93cacaa` |
| Remote CI (PR #376 / staging) | GitHub Actions | Initial security job failed at Syft report write (`permission denied` with `--cap-drop=ALL`); fixed by `08e38be` adding `chmod 0777 artifacts` before Syft/OSV (PR #378). Final PR #378 all checks pass; staging CI run `51986583397` success; staging deployment `51986583373` success |

Not run in this environment: deployed staging/production migration-role check for the definer function, production SBOM import, browser/keyboard/screen-reader viewport verification.

## 7. Git status and diff summary

Merged to `staging` via PR #376 (`50fa5f1`) and CI permission follow-up PR #378 (`d6d0a92`); working tree clean and synced with `origin/staging`. Commits after `c3eb0cc`: `596c91e` (first-review remediation), `884cb66` (second-review conditions), `8e57447` (final review conditions), `43398ca` (remaining low-severity items), `b2751e2` (duplicate alert removal), `412fe32` (records), `42df633`/`9fcf11e` (UX specialist rename/governance alignment with staging), `d2727e7` (merge origin/staging), `93cacaa` (OSV gate test timeout), `08e38be` (CI artifact directory permissions).

## 8. Initial independent specialist reports (on `c3eb0cc`)

| Specialist | Initial verdict | Main findings |
|---|---|---|
| `code-reviewer` | FAIL | High: multi-version SBOM unique index, npm single-package abort, stale advisories/duplicate environment summary; Medium: SBOM provenance conflict, fixed 15-min lease, unbounded responses/evidence, malformed OSV batch clearing matches, broad Gitleaks allowlist, silent 500-target truncation, OSV gate fail-open; Low: unbounded overview, CLI fallback, test gaps, tab semantics |
| `test-reviewer` | FAIL | Missing tests for worker lease SQL, service/controller endpoint, import idempotency, DB authorization; gate/CI pin/adapter/CLI/UI coverage gaps |
| `architecture-reviewer` | FAIL | High: SBOM multi-version mismatch; Medium: lease lifecycle, misleading truncated KPIs, ARCHITECTURE still ten modules, enum duplication, unaudited read |
| `security-auditor` | PASS WITH CONDITIONS | High `SEC-UPD2-01`: OSV gate fail-open on empty/missing severity; Medium stale advisory/multi-env, lease, malformed OSV, Gitleaks, npm abort; Low response cap/raw evidence, truncation, CLI fallback, multi-version, CI container hardening, summary |
| `database-reviewer` | PASS WITH CONDITIONS | `last_seen_at` overwritten on deactivation, concurrent import unserialized, stale advisories, match status disagreement, source_sync_runs update grant, lease field pairing, indexes, raw_evidence bound, grant/ACL assertions, readonly grants |
| `devops-platform-engineer` | PASS WITH CONDITIONS | Lease renewal/fencing, all-or-nothing source failures, silent truncation, CI runtime, SBOM artifact/checksum/upload, OSV exit status, monitoring health visibility, stale runs, runbook, Gitleaks allowlist, container hardening/Trivy scope |
| `product-ux-reviewer` | PASS WITH CONDITIONS | (Initial identity later renamed externally to `ui-ux-product-experience-specialist`); truthfulness, filtering, accessibility and responsive concerns |

## 9. Findings and remediation history

| Commit | Summary |
|---|---|
| `596c91e` | Removed one-current unique index (multi-version current); provenance unique includes release SHA; per-environment advisory lock; preserved `last_seen_at`; removed readonly grants; tightened worker grants/column updates; stale/advisory query fixes (later superseded by retention); bounded response/evidence; malformed OSV fail-closed; npm per-package isolation; lease 30m/deadline 20m, ownership checks, stale-run reaping; OSV gate fail-closed/unknown severity; Gitleaks allowlist narrowed to 13 named files; CI digest pins, read-only mounts/cap-drop/no-new-privileges, checksum/always upload, OSV exit guard; UI search/filters/truthful states; controller audit; runbook; service/UI/worker/DB/gate tests |
| `884cb66` | Distinct multi-environment summary counts; removed automatic advisory deletion from `import_sbom` (retention); preserved `imported_by`; `source_sync_runs` terminal-row update policy; compact `raw_evidence`; streamed 2 MB response cap; OSV 100-target chunks/per-target failure isolation/429 retry; npm failed-name log sample; persisted cursor + 200-target repository paging; controller loads platform authority (`loadAdminAuthority`/`withPlatformAuthority`); OSV gate fails malformed packages/groups; controller/DB repository tests; retention/multi-env DB assertions; runbook updates |
| `8e57447` | Partial clean cycles continue after ~60s (`continuationDelayMs`) and use full interval only on cycle completion; `cycle_has_failures` keeps source degraded/failed through partial batches; `listTargets` returns `{targets,hasMore}` using limit+1 to clear cursor at exact cycle end; OSV gate accepts clean `{"results":[]}` while still failing malformed reports; removed dead duplicate check; runbook scheduling/provenance/clean-report wording; UI authority loading, focus transfer, live regions, accessible table names, unknown neutral chip, labels/Clear filters, 44px controls, read-only row styling |
| `43398ca` | OSV deadline pre-chunk race no longer marks targets attempted/advancing cursor; `recordSourceProgress` promotes first partial `never_synced` to `healthy` while preserving failure state; app retry authority state, Clear filters remains mounted, approved tab typography retained; boundary deadline/first-progress tests |
| `b2751e2` | Removed duplicate authority error alert in Control Portal |
| `93cacaa` | Raised OSV gate subprocess test timeout after transient full-suite load timeout |
| `08e38be` | CI fix after deployment of #376: made `artifacts` writable for pinned Syft/OSV containers under `--cap-drop=ALL` |

Second-round conditions were tracked as code-reviewer `C-EP2-01..05`, security `SEC-UPD2-R1..R10`, test `B2-MED-01..03`/`B2-LOW-01..05`, architecture `NEW-01/NEW-02/UNRESOLVED-01/LOW-R1..R4`, database `DB-UPD2-014..019`, devops `SR-01..SR-08`, and UI `UX-01..10`. All code/test MEDIUM conditions were resolved in `596c91e`–`43398ca` and verified by subsequent static re-reviews; remaining items are LOW residuals and explicit founder/design acceptance items listed in §13.

## 10. Second and final independent reviews

| Revision | Review outcome |
|---|---|
| `596c91e` | code PASS WITH CONDITIONS (HIGHs resolved; MEDIUM conditions listed); security PASS WITH CONDITIONS (HIGH/MEDIUM resolved); test PASS WITH CONDITIONS (test MEDIUM gaps); architecture PASS WITH CONDITIONS (NEW-01/02, enum duplication); database PASS WITH CONDITIONS (summary fan-out, retention/provenance/policy/evidence/paging); devops PASS WITH CONDITIONS (batching/isolation/gate/NPM logs/runbook); UI initial review conditions carried into subsequent UI review |
| `884cb66` | code PASS WITH CONDITIONS (C-EP2-01..05 resolved; LOW runbook spec_version/cursor deadline race/targetBatchSize clamp addressed later/residuals); security PASS WITH CONDITIONS (LOW residuals R5/R3/R2); test PASS WITH CONDITIONS (B2-MED-01/02 resolved; records commit + LOWs pending); architecture PASS WITH CONDITIONS (NEW-01/NEW-02/R1 resolved; R2/R3/R4 LOW, enum/ARCH approval acceptance); database PASS (informational only); devops PASS WITH CONDITION SR-09 new MEDIUM scheduling/failure masking; UI PASS WITH CONDITIONS (UX-01..10) |
| `8e57447` / `43398ca` | code-reviewer, devops, database, architecture, test final checks: no BLOCKING/CRITICAL/HIGH/MEDIUM findings; SR-09 resolved; UX-11/12/13/15 resolved; remaining LOW/informational and acceptance items only. Database final PASS; UI final PASS WITH CONDITIONS (UX-01 exception + LOW UX-16 duplicate/retry focus residual); security final PASS WITH CONDITIONS (LOW CVSS-only/Gitleaks/lease ordering); test final PASS WITH CONDITIONS (this records commit closes B2-MED-03; LOW residuals); architecture PASS WITH CONDITIONS (founder acceptance/approval items) |

All reviews were static read-only inspections; no reviewer modified files or executed tests. Developer execution evidence is in §6.

## 11. Final verification gate

Final code commit `b2751e2` and merged staging head `d6d0a92` pass local full suite (2009 tests), targeted tests, `test:db`, DB repository tests, typecheck, lint, boundaries, format, migration lint, agents check, seeded gates (41/41), OpenAPI check, builds, API/worker smoke, secret/dependency scans and pinned-tool checks. Remote PR #378 checks all pass; staging CI run `51986583397` and staging deployment `51986583373` succeeded. Independent specialist reviews are complete with no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings. Founder completion approval recorded 26 December 2026.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | R-01–R08 implemented within scope | Met in final code `b2751e2` / staging `d6d0a92` |
| DoD-02 | Targeted/project checks pass; baseline/flaky results recorded | Met — full suite/DB/build/static/remote CI checks pass; transient test observations recorded |
| DoD-03 | Independent specialist reviews recorded and findings resolved/handled | Met — all specialist reviews complete; no MEDIUM+ code finding remains; LOW residuals accepted by founder |
| DoD-04 | Founder completion approval recorded | **Met** — founder "approved" 26 December 2026 (`FOUNDER-EP-UPD-2026-12-26`) |

## 13. Outstanding issues, limitations and accepted items

Founder approved completion and accepted the following recorded items on 26 December 2026 (`FOUNDER-EP-UPD-2026-12-26`); they remain follow-up opportunities, not blockers:

- The external UX specialist rename was committed and aligned with staging's already-merged governance registry/upgrade; `pnpm agents:check` and `pnpm test:gates` (41/41) pass. Historical EP-04 records preserve the former `product-ux-reviewer` identity.
- **Accepted (UX-01):** mobile tables below 768px use horizontally scrolling named, keyboard-focusable regions (`role="region" tabIndex=0`) rather than stacked rows required by `VISUAL-IDENTITY.md`; Control Portal has an existing documented table-scroll pattern.
- **Accepted (architecture, UNRESOLVED-01):** engineering category/severity/status enums remain duplicated across domain, adapter, Zod contracts, SQL constraints and `scripts/lib/cyclonedx.mjs`; consolidation into `packages/shared` is deferred.
- **Approved:** `documents/Context/ARCHITECTURE.md` edit (eleven modules, `engineering` schema ownership and layout) accepted with completion.
- **Accepted LOW residuals:** CVSS-only OSV advisories without `database_specific.severity` remain `severity: "unknown"` (not counted critical/high); Gitleaks whole-file allowlist exemption for 13 named test/doc files (two rules); lease 30m/deadline 20m/batch 200/continuation 60s are code defaults without renewal/heartbeat or shutdown abort; `finishRun` precedes `completeJob` ownership check; `leaseOwner` remains in API payload; worker files outside boundary linter; audit appended before separate read transaction; components snapshot unpaginated; UI retry authority focus low/UX-16 accepted; UI `hasCompletedAdvisorySync` wording vs partial cycle; failed targets retry next full cycle with `cycle_has_failures` health visibility.
- **Accepted verification/operations limitations:** Trivy full filesystem/image scan not gated (Dockerfile config only); engineering monitoring health is Portal-only until Phase 3 alerting; OSV gate relies on pinned scanner clean `{"results":[]}` contract and CI rejects exit codes other than 0/1; no automatic retention deletion or purge/archive plan; deployed migration role must be confirmed against forced RLS before production import; production SBOM import requires separate founder authorisation; browser/keyboard/screen-reader/responsive verification at 375/768/1280 remains manual.
- No Telegram, approval-engine changes, deployment automation, dependency upgrades, AI runtime or production release actions were implemented.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | **APPROVED — 26 December 2026** (`FOUNDER-EP-UPD-2026-12-26`) |
| Approval scope | Implementation and completion of EP-UPD-002, recorded acceptance items and `ARCHITECTURE.md` edit |
| Task status | `COMPLETED` |
| Next authorised action | Phase 2/3/4 or production SBOM import only under separate founder authorisation |
