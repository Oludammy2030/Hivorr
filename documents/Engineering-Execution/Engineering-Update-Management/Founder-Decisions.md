# Engineering Update Management — Founder Decisions

## Phase 0 selected positions (26 December 2026)

| ID | Position | Status |
|---|---|---|
| D-UPD-01 | Use the existing modular monolith; add an `engineering` module and schema. | Selected |
| D-UPD-02 | MVP is Phases 0-3 plus read-only Phase 4 evidence capture. | Selected |
| D-UPD-03 | Extend the existing typed approval engine. | Selected (Phase 2) |
| D-UPD-04 | Control Portal is the decision/evidence interface; GitHub remains deployment authority. | Selected (Phase 4) |
| D-UPD-05 | Use a dedicated founder-owned Telegram bot. | Selected (Phase 3; topology clarified 28 December 2026: one dedicated bot per environment) |
| D-UPD-06 | Use category-based retention. | Selected (periods still pending; no automatic deletion) |
| D-UPD-07 | Evaluate SBOM/security tools before approval or installation. | Selected; evaluated |
| D-UPD-08 | Immediately investigate the expired `picomatch` exception. | Selected; investigated and closed as obsolete |

## Phase 1 defaults approved with "approve both" (26 December 2026)

- Inventory owner: Founder accountable for all categories; category delegation is recorded later.
- Tools: Syft, OSV-Scanner, Gitleaks and Trivy, pinned in CI; no hosted service.
- Retention: no automatic deletion during Phase 1; Engineering records retained pending the category schedule.
- Reviewers: `code-reviewer` (mandatory), `security-auditor`, `architecture-reviewer`, `database-reviewer`, `devops-platform-engineer`, `test-reviewer`; `product-ux-reviewer` for Control Portal views.
- Phase 1 includes inventory/SBOM ingestion, official-source adapters, lease-backed monitoring worker, database/RLS/grants, read-only Control Portal views and monitoring health.
- Excluded: Telegram, approval-engine changes, staging/deployment automation, dependency upgrades, AI runtime and production release actions.

## Completion approval (26 December 2026)

Founder approved completion of `EP-UPD-001` and `EP-UPD-002` ("approved") following the final completion decision report; approval reference `FOUNDER-EP-UPD-2026-12-26`.

- `EP-UPD-001` — **COMPLETED**: withdrawn `picomatch` advisory exception closed; regression guard retained.
- `EP-UPD-002` — **COMPLETED**: Phase 1 engineering monitoring foundation merged to `staging` via PR #376 (`50fa5f1`) with CI artifact-permission fix via PR #378 (`d6d0a92`); staging CI and Fly deployment verified green.
- Approved `documents/Context/ARCHITECTURE.md` eleven-module/`engineering` schema update.
- Accepted the recorded Phase 1 items: mobile horizontal-scroll tables inside named keyboard-focusable regions (`UX-01`); engineering enum duplication deferred (`UNRESOLVED-01`); LOW residuals/limitations recorded in `execution-records/EP-UPD-002.md` §13.
- Production SBOM import, retention periods, Phase 2 approval-engine integration, Phase 3 Telegram alerting and Phase 4 deployment/release evidence remain separately authorised future work.

## Phase 2 direction and completion approval (26-27 December 2026)

Founder authorised Phase 2 implementation direction ("approve") on 26 December 2026. Founder approved completion of `EP-UPD-004` ("approved" / "approve") on 27 December 2026 following the final completion decision report; approval reference `FOUNDER-EP-UPD-004-2026-12-27`.

- `EP-UPD-004` — **COMPLETED**: Phase 2 engineering update-decision and risk-acceptance workflow implemented on branch `feat/ep-upd-004-decision-workflow`, final branch revision `b73f5f8` (verified code `cb63b1b` plus staging integration), merged to `staging` via PR #398 at merge commit `a384af0` on 27 December 2026; PR/merge evidence recorded in `execution-records/EP-UPD-004.md`.
- Accepted the non-blocking limitations recorded in `execution-records/EP-UPD-004.md` §13: no interactive browser/DOM walkthrough, Control Portal engineering page requires `admin.engineering.read`, OpenAPI conditional-field documentation limitation, and two pre-existing moderate dependency findings.
- No installation, deployment, GitHub promotion, Telegram or automated change authority was added. Production promotion remains founder-controlled and Phase 4 remains separately authorised.

## Phase 3 direction and completion approval (27 December 2026)

Founder authorised Phase 3 ("continue phase 3") and selected the configuration positions on 27 December 2026. Founder approved completion of `EP-UPD-005` ("approved") on 27 December 2026 following the final completion decision report; approval reference `FOUNDER-EP-UPD-005-2026-12-27`.

- `EP-UPD-005` - **COMPLETED**: Phase 3 founder Telegram alerting implemented on branch `feat/ep-upd-005-telegram-alerts`, final verified code revision `faeb78a`, branch revision `2b11e56`, merged to `staging` via PR #412 at merge commit `10cc01c` on 27 December 2026; post-merge staging CI and Fly deployment verified successful; merge evidence recorded in `execution-records/EP-UPD-005.md`.
- **Alert categories:** all four - active critical/high advisories, newly observed updates, pending engineering decision requests, and degraded/failed source health.
- **Quiet hours:** 22:00-07:00 Africa/Lagos (WAT), with critical advisory bypass; non-critical quiet-hour alerts are held for the next digest; non-bypass pending deliveries are suppressed during quiet hours.
- **Delivery style:** immediate concise alerts plus one daily digest at 07:00 WAT (configured digest hour required outside quiet hours).
- **Configuration:** environment-secret configuration (`ENGINEERING_TELEGRAM_BOT_TOKEN`, `ENGINEERING_TELEGRAM_CHAT_ID`); delivery disabled until both are set; staging smoke testing first, production activation separately authorised.
- **Scope retained:** dedicated founder-owned bot; no installation, deployment, approval-decision, GitHub promotion or automated change authority; no Control Portal alert-management UI in Phase 3.
- Accepted the non-blocking LOW/INFO residuals recorded in `execution-records/EP-UPD-005.md` Section 13.

## Phase 3 Telegram bot topology decision (28 December 2026)

Founder decision following the completion report: **each environment has its own dedicated founder-owned Telegram bot, with its own bot token and chat ID**.

- **Staging:** dedicated staging bot, staging bot token and staging chat ID, supplied only through the GitHub `staging` environment secrets and staged only on `hivorr-staging-worker`.
- **Production:** separate dedicated production bot, production bot token and production chat ID, supplied later through production environment secrets and staged only on the production worker when production activation is separately authorised.
- Tokens and chat IDs must never be shared across environments. The worker code already supports per-environment configuration; no code change is required.
- Production secret injection/activation remains separately authorised and is not part of the completed staging deployment.

## Phase 4 direction and completion approval (29 December 2026)

Founder authorised Phase 4 implementation direction ("proceed") on 29 December 2026. Founder approved completion of `EP-UPD-006` ("approved") on 29 December 2026 following the final completion decision report; approval reference `FOUNDER-EP-UPD-006-2026-12-29`.

- **Scope:** read-only GitHub release/deployment evidence capture and Control Portal correlation only.
- **Boundaries:** GitHub remains deployment authority; no GitHub writes, workflow dispatch, promotion, release modification, production Telegram activation, retention deletion, AI runtime or automated change authority is added.
- **Configuration direction:** optional worker-only environment configuration (`ENGINEERING_GITHUB_REPOSITORY`, read-only `ENGINEERING_GITHUB_TOKEN`, `ENGINEERING_GITHUB_FOUNDER_LOGIN`); absent or invalid configuration disables only the evidence worker with no GitHub network call.
- **Evidence:** append-only immutable `engineering.release_evidence` rows for successful staging verification runs, `release-candidate` issues referencing a commit SHA, latest matching founder `/approve-release <sha>` snapshots and production deployment runs, with deterministic deduplication and bounded payloads.
- **Known boundary:** Phase 4 code makes no workflow changes. Staging/production GitHub secret staging and worker activation remain separately authorised; production workflow runs are keyed to the observed ref commit because GitHub REST does not expose `workflow_dispatch` inputs to the read-only client.
- **Completion approval:** `EP-UPD-006` approved for completion with final verified code `9b55054` and the non-blocking LOW/INFO residuals recorded in `execution-records/EP-UPD-006.md` Section 13 (including production ref-SHA disclosure, bounded newest-100 approval-comment pagination and operational LOW residuals). Merged to `staging` via PR #426 at merge commit `b2e71ee` on 29 December 2026; post-merge `CI`, `Staging deployment gate`, `Staging Fly deployment` and `Protected branch guard` workflows succeeded.
- **Staging activation direction and completion approval (29 December 2026):** founder authorised staging Phase 4 activation ("let do it") and approved completion of `EP-UPD-007` ("approv") on 29 December 2026; approval reference `FOUNDER-EP-UPD-007-2026-12-29`. `EP-UPD-007` wires optional `ENGINEERING_GITHUB_*` preflight and worker-only staging secret propagation through `deploy-fly-staging.yml`; final verified code `3be4a4e`, merged to `staging` via PR #434 at merge commit `30b5660` on 29 December 2026 with post-merge CI/deployment workflows successful; non-blocking LOW/INFO residuals recorded in `execution-records/EP-UPD-007.md` Section 13. Actual read-only token/repository/founder values remain operator-supplied through GitHub `staging` environment configuration; production GitHub activation remains separately authorised and not wired by production workflows. At merge time the staging GitHub values were still absent so the evidence worker remains disabled until supplied together.

## Still pending before later phases

- Retention periods per evidence category.
- Production Telegram bot/chat activation and secrets (staging activation only after operator supplies staging secrets).
- Production GitHub release-evidence configuration/token and any production activation, separately authorised after staging verification. See `PRODUCTION-ACTIVATION-CHECKLIST.md` for the recorded production activation plan, prerequisites, verification and rollback steps.
