# EP-09 — Hivorr Lab — Phase Entry Record

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-09/EP-09-ENTRY-RECORD.md` |
| **Task** | `EP-09-001` — Phase entry record and Lab foundation scope confirmation |
| **Phase** | EP-09 — Hivorr Lab (EES v2.2 Amendment B) |
| **Status** | **APPROVED — 2 January 2027** (founder approval of entry record and task) |
| **Phase status** | `Ready` — entry gate and G0 met; first implementation task `EP-09-002` may begin |
| **Production release** | Not authorised |

## 1. Founder-approved entry-gate decisions

| # | Decision | Recorded 1–2 January 2027 |
|---|---|---|
| 1 | **Lab first slice** | Deterministic Lab first (Slice 1: `/lab` workspace, templates, brand kits, asset library, layout/typography rendering, HD exports PNG/JPG/PDF/SVG, product-to-creative + professional portfolio/proposal contextual entry, human approval before publish/export). Live AI generation deferred to Slice 2. |
| 2 | **Live AI provider / data-processing / residency / retention** | Deferred to Slice 2; any live AI provider call requires founder provider/data-processing/residency/retention decision and EP-06 entry gate or founder-approved re-scope. No live AI in Slice 1. |
| 3 | **Rendering/export approach** | Must pass dependency/security/licence review at `EP-09-003` G0 before implementation; font/template licences cleared; deterministic engine behind Lab-owned adapter. |
| 4 | **Commercial model** | Slice 1 free / no billing. Paid features/credits require separate founder decision before implementation. |
| 5 | **Lab eligibility/activation** | Baseline: any authenticated app session (`lab.access`/read baseline); module activation source for write/publish/manage designed/approved in `EP-09-004` (FND-001 C-01/C-02 follow-up). |
| 6 | **Hub module cards** | Remain deferred (Option A); contextual entries first. `/lab` card/Hub release requires FND-001 C-01 integration tests and registry availability approval. |
| 7 | **Evidence boundary** | Lab-generated assets/documents are never accepted as KYC, verification, dispute or financial evidence; upload paths enforce this (FND-004). |
| 8 | **Lab scope** | No promo video/audio, no Grow (EP-10), no new account/auth/wallet/subdomain, no changes to the six activities. |

## 2. Prerequisite verification (2 January 2027)

| Condition | Status | Evidence |
|---|---|---|
| Phase plan approved; EP-09 formalised in EES v2.2 | Met | EES v2.2 Amendment B; `Engineering-Phase-Plan/EP-09 - Hivorr Lab.md` (PR #511 merged `f346c8c`) |
| Shared Foundations completed | Met | FND-001–FND-004 execution records; workstream exit record; PR #503/#504 merged |
| Module/capability/context amendments on staging | Met | `ARCHITECTURE.md` §9.2 modules 13–14; §16.4 #20; matrix §9.6; Shared Foundations docs merged |
| FND foundation code available on staging | Met | `feature/fnd-003-ai-foundation` merged (`be57c6a`); module registry, contracts, fail-closed AI seam |
| Rendering/export approach + dependency review | Pending | `EP-09-003` G0 condition (not needed for EP-09-002 schema/module foundation) |
| Live AI provider decisions | Open — Slice 2 | `EP-09-008` gated; not in Slice 1 |
| EP-09 tracker | Created | `documents/Task-Implementation/EP-09/PHASE_EXECUTION_TRACKER.md` |

## 3. Carried conditions / boundaries

- FND-001 C-01/C-02: endpoint integration tests before module release; Grow placeholder confirmation before Grow activation (not blocking Slice 1; Lab activation source in EP-09-004).
- FND-003 C-1..C-5: tracked follow-ups from FND-003 execution record.
- FND-004 open items: provider/data-processing/residency/retention, consent/legal wording, retention periods, primary region, prompt retention, AI commercial model/disclosure; remain founder/counsel decisions for Slice 2.
- No EP-05/EP-06 status change; EP-05 remains `Not started`; EP-06 remains `Reserved`.
- All EP-09 tasks require sequential protocol v1.1 reviews, remediation, second review and founder task approval.

## 4. Task sequence authorised by this entry record

`EP-09-002` (Lab module/schema/contract foundation) is the first implementation task and requires its own G0 task document and founder approval to start. Subsequent tasks per the phase plan.

## 5. Approval

| Field | Value |
|---|---|
| Approved by | Founder (AfriNova) |
| Date | 2 January 2027 |
| Basis | Founder approval of PR #511 plan and EP-09-001 execution; entry-gate defaults confirmed 1 Jan 2027 |
| Effect | EP-09 entry gate met; phase `Ready`; `EP-09-002` may be drafted for founder start approval. No production release authorised. |
