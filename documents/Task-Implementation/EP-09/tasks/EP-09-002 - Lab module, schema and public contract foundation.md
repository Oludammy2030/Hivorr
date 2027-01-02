# EP-09-002 — Lab module, schema and public contract foundation

> Prepared from `TASK_TEMPLATE.md` for EP-09 Hivorr Lab. **Status: G0 draft — awaiting founder approval to start.**

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-09-002` |
| **Task title** | Lab module, schema and public contract foundation |
| **Parent phase** | `EP-09` — Hivorr Lab |
| **Priority** | Critical — first implementation task of EP-09 |
| **GOV-09 class** | `[REVIEW]` — new module schema/migration + public service contract; architecture and database review required |
| **Execution order** | 2 of 8 |
| **Governing plan** | EP-09 phase plan §3 |
| **Entry record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-09/EP-09-ENTRY-RECORD.md` (approved 2 Jan 2027) |
| **Risk level** | High — new schema/RLS/module boundary; no AI provider, UI or routes |
| **Selected specialists** | `code-reviewer` (mandatory); `architecture-reviewer` (module boundary/contracts); `security-auditor` (RLS/grants/authorisation); `test-reviewer` (contract/deny tests); `database-reviewer` (migration/RLS/baseline). `ai-systems-reviewer` not required (no AI runtime); `ui-ux` not required (no UI). |

## 2. Objective

Create the `lab` module boundary, database schema and public service contract (projects, templates, brand kits, asset metadata, generation/export jobs) with RLS, roles/grants, audit hooks and versioned contracts — **without UI, routes, rendering implementation or AI provider code**.

## 3. Background and requirements

EP-09 entry record approved 2 Jan 2027 (deterministic Slice 1 first; no live AI; no billing). FND-001 registered `lab.*` capabilities and platform module registry; FND-002 defined `BrandKitRef`/`CreativeAssetRef`/`ProductCreativeContext`/`ProfessionalPortfolioContext` contracts; FND-003 provided fail-closed AI/usage/approval seam; FND-004 design record governs consent/retention/evidence boundary.

| ID | Requirement | Source |
|---|---|---|
| R-01 | Add `lab` module folder/boundary (`server/src/modules/lab/index.ts`) and update module-boundary lint list if required; no cross-module table access; consume market/services/profile/platform through public contracts only | ARCHITECTURE §9.2/§9.3; lint-boundaries |
| R-02 | Migration creating `lab` schema tables: projects (owner account, title, status draft/approved/published/archived, template ref, source context ref), templates (system/account, version, category, metadata), brand_kits (owner account/business, name), assets (owner account, project, media metadata/provenance, sha256, storage key/private, status pending/approved/published, approval actor/timestamp), export_jobs (async status, format PNG/JPG/PDF/SVG, idempotency key, attempt/error metadata, no provider content) — bounded columns/constraints/checks; UUIDv7 ids; timestamptz | Proposal §3; database rules; EP-09 plan |
| R-03 | RLS: forced RLS, owner-account scoping via `platform.current_account_id()`, least-privilege grants (API select/insert/update own rows, no delete except archives/state; worker job read/update where needed); admin/control read only via scoped capability if later exposed; DB probes for allow/deny/cross-account | Database rules; standards §19 |
| R-04 | Public Lab service contract in `server/src/modules/lab/index.ts` (repositories/service interfaces; create/read/update project, template/brand-kit CRUD, asset metadata registration, export-job enqueue with idempotency) — **no HTTP controller/routes in this task** unless approved; no UI | Task scope; module boundary |
| R-05 | Shared contract types/schemas aligned with FND-002 (`CreativeAssetRef`, `BrandKitRef`, launch context references); versioned schemas; OpenAPI only if an endpoint is added (none planned) | FND-002 |
| R-06 | Audit hooks prepared (no undeclared audit actions; register catalog if emitting); evidence boundary documented/enforced at asset upload/registration; no AI provider/network/credential/prompt code; no billing | FND-004; EES |
| R-07 | Tests: migration/RLS/grants DB probes, service/pure validation tests, cross-account deny, regression on existing modules; schema baseline regenerated; database tests pass | DoD |

## 4. Scope and exclusions

**Included:** `server/src/modules/lab` boundary + service/repository contracts; migration `lab` schema/tables/RLS/grants/constraints; job lease/queue metadata reuse; shared schemas; tests; DB probes; schema baseline; domain validation.

**Excluded:** `/lab` routes/controllers/HTTP API (unless separately approved in a follow-up task), UI/screens, rendering/export engine implementation/dependencies (EP-09-003), capability enforcement endpoint wiring (EP-09-004), asset binary upload/storage flows (EP-09-006), contextual entry UI/logic (EP-09-007), any AI provider/generation (EP-09-008), billing, promo video/audio, Grow (EP-10), changes to six activities or existing modules' tables.

## 5. Dependencies / authorisation

- Depends on EP-09 entry record (complete), FND-001/002/003/004 merged on staging.
- No `[OPEN]` decisions assumed: no live AI/provider, no retention period (retention placeholders `[OPEN]` — no purge job), no billing; deterministic Slice 1 only.
- Requires founder approval of this G0 task document before implementation in an isolated worktree.

## 6. Expected affected files

- `server/src/modules/lab/index.ts`, service/repository/domain files; `server/src/app.module.ts` providers if needed (no controller unless approved).
- `supabase/migrations/20270102000100_lab_create_foundation.sql` (or next timestamp) — `lab` schema/tables/RLS/grants/constraints.
- `scripts/lint-boundaries.mjs` if module list must include `lab`; `tests/lab-foundation.test.ts`, `scripts/test-db-migrations.mjs` probes; `supabase/schema-baseline.txt`.
- Task execution record/tracker updates.

## 7. Acceptance criteria

- `lab` module boundary lints; migration applies cleanly; forced RLS + least-privilege grants verified by DB probes; cross-account access denied; schema baseline regenerated.
- Service/domain validation and repository contracts implemented and tested (unit + DB); no HTTP route/UI/AI/dependency/provider code; existing tests pass; no undeclared audit/secret/PII.
- Existing six activities and modules unchanged; no EP-05/EP-06 status change.

## 8. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01–R07 satisfied with tests/DB probes | Test/DB output |
| DoD-02 | `pnpm typecheck`, `pnpm lint`, `pnpm lint:migrations`, `pnpm lint:boundaries`, targeted tests, `pnpm test:db`, schema baseline regenerated | Command output |
| DoD-03 | Required specialist reviews bound to final revision; findings dispositioned; second review after corrections | Review reports |
| DoD-04 | Execution record/tracker updated; founder task-completion approval recorded | Links |
| DoD-05 | No UI/routes/AI/provider/billing; no EP phase change | Task record/review |
