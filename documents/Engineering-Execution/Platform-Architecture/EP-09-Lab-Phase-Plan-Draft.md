# EP-09 Hivorr Lab — Phase Plan Draft (Planning Only)

| Field | Value |
|---|---|
| **Status** | DRAFT FOR FOUNDER DECISION — EP-09 is `Not started`; this draft does not open the phase, allocate task IDs or authorise implementation |
| **Phase** | EP-09 — Hivorr Lab (EES v2.2 Amendment B) |
| **Date** | 1 January 2027 |
| **Depends on** | EP-01–EP-04 (closed); Shared Foundations `FND-001`–`FND-004` (completed; merged to staging PRs #503/#504) |
| **Entry gate** | Founder-approved Lab implementation plan/task packages; module/schema/capability matrix amendments recorded (FND-001 + context amendments on staging); FND foundations available; rendering/export approach + dependency review approved; for live AI: EP-06 entry gate met or founder-approved re-scope; commercial model decided if paid |

---

## 1. Recommended first slice (decision needed)

**Recommendation: deterministic Lab first (Phase 2A), live AI surface second.**
- **Slice 1 (deterministic):** `/lab` workspace shell, projects, templates, brand kits, asset library metadata, layout/typography rendering, HD exports (PNG/JPG/PDF/SVG), product-to-creative context intake, professional portfolio/proposal context entry, human approval before publish/export. **No live AI provider, no EP-06 dependency.**
- **Slice 2 (AI-assisted):** provider adapter activation + text/image generation once provider/data-processing/residency/retention decisions (FAR-06/FND-004) are recorded and EP-06 entry gate is met or explicitly re-scoped.

This lets the core professional-quality Lab experience, contextual entry points and export pipeline ship without blocking on open AI-provider/legal decisions.

## 2. Proposed scope

**In:** `lab` schema/module/public contract; `lab.*` capabilities (already registered in FND-001); `/lab` route family under `hivorr.com`; Lab UI/navigation; template catalogue + brand kits; deterministic rendering/export pipeline (heaviest dependency — separate ADR/dependency review); async job worker (outbox/lease reuse); asset library with provenance/versioning; contextual launch descriptor handling (FND-002) with server-side source resolution through public module contracts + capability/ownership/consent checks; human approval gate before publish/export; audit/cost hooks; consent per FND-004 design.

**Out:** live AI providers until approved; promo video/audio (deferred); Grow features (EP-10); Hub module cards (separate registry/availability task after C-01); any new account/auth/wallet/subdomain; changing the six activities.

## 3. Proposed task breakdown (working titles — IDs allocated only when phase plan approved)

| Order | Working title | Notes |
|---|---|---|
| 1 | Lab schema/module foundation + public contract | `lab` schema, RLS/roles, repositories/transaction patterns; migration/baseline/OpenAPI client; no UI |
| 2 | Lab capability enforcement + route guard | `lab.access`/`lab.project.*`/`lab.asset.publish`/`lab.template.manage` enforced server-side; module activation source design (FND-001 C-01/C-02 follow-up) |
| 3 | Rendering/export engine + dependency review | Deterministic layout/typography/rendering, PNG/JPG/PDF/SVG export, font/template licence review; worker job integration |
| 4 | Lab projects/templates/brand kits API + UI | `/lab` workspace; template selection, editable project, brand kit reuse; responsive/token-compliant UI |
| 5 | Asset library + publish/approval workflow | Private storage/scanner reuse, provenance/versioning, approval state, `asset.published` contract (FND-002) |
| 6 | Product-to-creative + professional portfolio context entry | Server-side source resolution via `market`/`services` public contracts; FAR-23 contextual entry; deny-path tests |
| 7 | Lab security/consent/audit integration | FND-004 consent enforcement, audit events, evidence-boundary rule, security review |
| 8 (Slice 2) | Approved AI provider adapter + text/image generation | Only after provider/data-processing decisions + EP-06 gate/re-scope; shared AI foundation FND-003 |

Proposed specialist matrix: code-reviewer mandatory each task; architecture reviewer for module/contracts/rendering; security auditor for capability/context/asset/consent; test reviewer for deny-path/E2E; database reviewer for schema/RLS; ai-systems reviewer for Slice 2 AI tasks; ui-ux specialist for workspace screens.

## 4. Entry-gate decisions requiring founder approval

| # | Decision | Recommended default |
|---|---|---|
| 1 | Lab first slice | Deterministic Lab first (Slice 1), AI-assisted later |
| 2 | Live AI provider/data-processing/residency/retention | Defer to Slice 2; record provider decision before any live call |
| 3 | Rendering/export implementation approach and dependencies | Managed/approved rendering library behind adapter after dependency/security review; font/template licences cleared |
| 4 | Commercial model (free/credits/subscription) | Decide before any paid feature; no billing in Slice 1 if free; ledger credits only after approval |
| 5 | Lab eligibility/activation | Any authenticated app session per matrix §9.6 baseline; module activation source designed in task 2 (FND-001 C-02 GroW placeholder separate) |
| 6 | Hub module cards | Remain deferred (Option A); contextual entries first; do not expose `/lab` card until C-01 tests + registry availability approved |
| 7 | Evidence boundary | Lab outputs never accepted as KYC/verification/dispute/financial evidence (FND-004) — enforce in upload paths |

## 5. Exit criteria (proposed)

- Authorised user creates a professional flyer/document from a selected storefront product without re-uploading data, applies brand kit, exports HD PNG/JPG/PDF, saves and re-edits project;
- professional portfolio/proposal contextual entry works with server-side source resolution and deny-path tests;
- human approval recorded before publish/export; asset provenance/library works; consent/audit/evidence-boundary controls tested;
- six activity flows/shells unchanged; visual regression passes; staging E2E evidence;
- Slice 2 live AI only if separately approved with provider/gate evidence.

## 6. Current status

- Nothing in EP-09 implemented or authorised. This draft is planning only.
- Next step: founder approves the decisions in §4 (or adjusts them), then the phase plan/task documents are formalised under `Engineering-Phase-Plan/EP-09 — Hivorr Lab.md` and `Task-Implementation/EP-09/` and the first task begins in an isolated worktree.
