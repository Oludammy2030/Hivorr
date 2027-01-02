# EP-09 — Hivorr Lab

## Engineering Phase Plan

**Planning basis:** `ENGINEERING_EXECUTION_STRUCTURE.md` v2.2 (Amendment B, EP-09), `Ecosystem-Architecture-Proposal.md`, `Strategic-Development-Register.md` (FAR-01, FAR-20, FAR-23), `EP-09-Lab-Phase-Plan-Draft.md`, Shared Foundations exit record (`FND-001`–`FND-004` completed), `ARCHITECTURE.md` §9.2/§9.6/§16.4 #20, `Unified-Account-and-Activity-Permission-Matrix.md` §9.6, `Database-Migration-and-Supabase-Data-API-Rules.md`, standards, OWASP baseline, `VISUAL-IDENTITY.md`.

> **Phase status: `Ready`** — founder approved the EP-09 phase plan and entry-gate defaults on 1 January 2027 (deterministic-first slice; live AI deferred to Slice 2 pending provider/data-processing/residency/retention decisions and EP-06 gate or re-scope; rendering/export approach + dependency review required before task EP-09-003 implementation; free/no-billing Slice 1 unless changed; Lab eligibility baseline any authenticated app session; Hub cards remain deferred; evidence boundary applies). Phase closure remains founder G5 only. No production release is authorised.

## 1. Phase definition

| Field | Detail |
|---|---|
| **Phase ID** | EP-09 |
| **Phase name** | Hivorr Lab |
| **Roadmap phase served** | Business Roadmap Phase 1 → 2 (directional) |
| **Priority** | High — strategic creative/productivity module |
| **Phase status** | `Ready` — plan approved 2026-01-01; task EP-09-001 G0 pending |
| **Depends on** | EP-01–EP-04 (closed); FND-001–FND-004 shared foundations (completed, merged to staging PRs #503/#504); not EP-05 |
| **Entry gate** | Founder-approved plan (`EP-09-001` records entry + decisions); module/schema/capability matrix amendments on staging; FND foundations available; rendering/export approach + dependency review approved (EP-09-003 G0); live AI requires EP-06 entry gate or founder-approved re-scope; commercial model recorded |
| **Exit gate** | Authorised user creates professional flyer/document from selected storefront product without re-upload, applies brand kit, exports HD PNG/JPG/PDF, saves/re-edits project; professional portfolio/proposal contextual entry with server-side source resolution; human approval recorded before publish/export; provenance/asset library; consent/audit/evidence-boundary controls tested; six activities/shells unchanged; staging E2E + visual regression pass |
| **Evidence of completion** | Task execution records/reviews; migrations/RLS/OpenAPI evidence; staging E2E; deny-path tests; audit/cost evidence; visual regression; founder G5 closure record |
| **Closure authority** | Founder, on the architect's recommendation, through G5 |

### 1.1 Entry-gate status

| Condition | Status | Evidence / remaining action |
|---|---|---|
| Plan approval + entry decisions | **Approved 2026-01-01** | Founder approved deterministic-first slice and defaults; `EP-09-001` records entry record |
| Shared Foundations available | **Met** | FND-001–FND-004 completed; merged to staging (PRs #503, #504) |
| Module/schema/capability amendments | **Met** | `ARCHITECTURE.md` §9.2 modules 13/14; matrix §9.6 `lab.*`/`grow.*`; EES v2.2 |
| Rendering/export approach + dependency review | **Pending** | Required at `EP-09-003` G0 before implementation |
| Live AI provider/data-processing/residency/retention | **Open** | Slice 2 only; must meet EP-06 entry gate or founder-approved re-scope |
| Commercial model | **Recorded default** | Slice 1 free/no billing; paid features require separate founder decision |
| Hub module cards | **Deferred** | Option A stands; contextual entries first; module release requires C-01 tests + registry availability approval |

## 2. Scope

**In (Slice 1 — deterministic):** `lab` module/schema/public contract; `lab.*` capability enforcement; `/lab` route family under `hivorr.com`; Lab workspace UI/navigation; templates, brand kits, editable projects; deterministic layout/typography rendering + HD exports (PNG/JPG/PDF/SVG); asset library with provenance/versioning; worker/outbox async jobs; human approval before publish/export; contextual entry from seller product and professional portfolio/proposal (FND-002 launch descriptor + server-side resolution); consent/audit integration.

**Out:** live AI provider/generation (Slice 2, separately gated); promo video/audio; Grow (EP-10); Hub module cards until release conditions; new account/auth/wallet/subdomain; changes to the six activities.

## 3. Work packages

#### EP-09-001 — Phase entry record and Lab foundation scope confirmation
Records the approved entry-gate decisions, verifies prerequisites (FND merged, module/capability amendments, contexts), confirms Slice 1 deterministic scope, evidence boundary, commercial default and specialist matrix; opens EP-09. Evidence: signed entry record + updated tracker.

#### EP-09-002 — Lab module, schema and public contract foundation
Creates `lab` schema/module boundary, tables for projects/templates/brand kits/assets/jobs (RLS, roles, grants, migrations), public service contract, OpenAPI/client updates, audit hooks. No UI.

#### EP-09-003 — Deterministic rendering and export engine
Dependency/security/licence review; deterministic layout/typography/compositing engine and HD export (PNG/JPG/PDF/SVG) behind a Lab-owned adapter; worker job integration; limits/quotas; tests. G0 requires approved rendering/dependency decision.

#### EP-09-004 — Lab capability enforcement and server-side authorization
Enforces `lab.access`/`lab.project.read`/`lab.project.write`/`lab.asset.publish`/`lab.template.manage`; defines module activation/eligibility source (FND-001 C-01/C-02 follow-up); deny-path tests.

#### EP-09-005 — Lab workspace UI: projects, templates and brand kits
`/lab` workspace shell and screens using approved tokens/prototype conventions; template selection, editable project, brand-kit capture/reuse; responsive 375/768/1280; visual regression.

#### EP-09-006 — Asset library, publish/approval workflow and provenance
Private storage/scanner reuse; asset versions/provenance metadata; approval state before publish/export; `asset.published` event/contract integration; audit.

#### EP-09-007 — Contextual entry: product creative and professional portfolio/proposal
Server-side resolution via `market`/`services` public contracts using FND-002 launch descriptors; capability/ownership/consent checks; denied-path and tamper tests; evidence-boundary rule in upload paths.

#### EP-09-008 — Slice 2 gate: approved AI provider adapter and Lab text/image generation (conditional)
Only after founder provider/data-processing/residency/retention decisions and EP-06 entry gate or approved re-scope; activates text/image generation through FND-003 shared AI foundation, cost/quota/approval/audit controls, moderation/provenance.

## 4. Verification and governance

- Execute one task at a time under sequential protocol v1.1: independent specialist reviews, remediation, second review, final verification and founder task approval before `COMPLETED`.
- Expected specialists per task: `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `test-reviewer`, `database-reviewer` (schema tasks), `ui-ux-product-experience-specialist` (UI tasks), `ai-systems-reviewer` (EP-09-008 only).
- No phase exit without founder G5; no production release by an agent.
