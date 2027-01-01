# Phase 1 Work Package Draft — Shared Foundations (Module Access + AI Seam + Contracts)

| Field | Value |
|---|---|
| **Status** | DRAFT FOR FOUNDER REVIEW — planning only; implementation NOT authorised |
| **Prepared** | 30 December 2026 |
| **Authority** | Founder approvals recorded 30 December 2026 (see `Strategic-Development-Register.md` change log) |
| **Companion documents** | `Ecosystem-Architecture-Proposal.md`, `Strategic-Development-Register.md` |
| **Governing protocol** | `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (four-specialist integration, 25 Dec 2026) |

> **Phase-numbering constraint (corrected 30 December 2026; vehicle confirmed by Amendment A).** The approved `ENGINEERING_EXECUTION_STRUCTURE.md` v2.1 defines the phase sequence: **EP-05 = Logistics & Delivery Network Engine**, **EP-06 = AI Intelligence & Automation Framework [RESERVED]**, **EP-07 = Platform Ecosystem & Integration Framework [CONDITIONAL]**, **EP-08 = Global Scale & Multi-Region Infrastructure [CONDITIONAL]**. This draft's strategic "Phase 1" is **not** an EP phase number. Under EES v2.1 §8.1 the approved vehicle is the **`FND-<nnn>` Shared Foundations cross-phase workstream** with its own founder-approved entry record: `Shared-Foundations/SHARED-FOUNDATIONS-ENTRY-RECORD.md` and `Shared-Foundations/SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md`. T1–T4 map to `FND-001`–`FND-004`. No EP phase is opened, closed or altered; task documents follow `TASK_TEMPLATE.md` in the Shared Foundations programme folder, not `documents/Task-Implementation/EP-*`.

## 1. Approved decisions this package implements (planning basis)

| Decision | Approved direction (30 Dec 2026) |
|---|---|
| Module access model (FAR-20) | Lab/Grow/Grow-like environments are **top-level module capabilities** (`lab.*`, `grow.*`) separate from the six activities; routes under `hivorr.com`; no new subdomain. |
| Lab MVP scope (FAR-01) | Flyers/graphics + PDF/documents + product-to-creative workflow; promo video/audio deferred; provider-neutral adapters; human approval before publish/export. |
| First bounded AI surface | Lab text/image generation; live provider/model/data-processing still requires separate approval. HSI security AI remains separate. ÌMỌ̀ runtime remains Phase 4. |
| Shared AI foundation (FAR-05) | Minimum slice only — no user-facing AI; provider-neutral adapter interface, fail-closed default, audit, usage/cost metering, approval hook seam. |
| Provider governance (FAR-06) | Provider-neutral architecture approved for planning; specific provider(s), data-processing, residency, retention remain OPEN. |
| Module ordering | Lab first; Grow follows (Grow depends on Lab for campaign creative). |
| Hub placement (FAR-03) | Option A — no Lab/Grow cards in Hub now; contextual Lab entry points (FAR-23) planned for Phase 2–3. |

**Still blocking live AI/provider use (must not be silently assumed in any task):** provider selection, data-processing/residency/retention, consent UX/legal classification, retention periods (`ARCHITECTURE.md §16.4 #7`, `#16`), commercial model for AI usage.

## 2. Proposed task packages

### P1-T1 — Module capability + registry foundation (FAR-20, FAR-03 groundwork)

**Objective:** Establish the server-side module access model and registry so Lab/Grow (and future modules) are first-class capabilities on the existing unified account without touching the six activities.

- **Proposed scope**
  - Capability namespace registration for module access (e.g. `lab.access` / `lab.*`, `grow.access` / `grow.*`) computed through the existing capability engine — no stored capability duplication.
  - `platform`-owned module registry (descriptor: id, kind, display name, description, icon token, accent token, route base, required capability/eligibility expression, availability state, surface (`hub`/`contextual_only`/`both`), ordering, server-side flag).
  - Authenticated read endpoint for caller-specific module availability (e.g. extend `/v1/activities` or new `/v1/hub/modules`) returning `available | needs_activation | ineligible | hidden`.
  - Contract updates (`packages/shared`, OpenAPI, generated client), migrations, RLS/roles, audit for admin changes, deny-path tests.
  - **No user-facing UI changes** in this task; `activity-switcher` remains the six-activity hub.
- **Dependencies:** approved module access decision (recorded); database rules; capability matrix update documentation; no dependency on AI provider.
- **Architectural prerequisites:** schema-per-module (`platform`); migration review gate; capability names documented in approved matrix/architecture (requires founder/architect sign-off if the matrix text must change).
- **Proposed specialists:** `code-reviewer` (mandatory), `architecture-reviewer` (capability/registry boundary), `security-auditor` (authorisation/deny paths/RLS), `test-reviewer` (deny-path and contract tests).
- **Acceptance criteria (future):** registry readable only as intended; module availability computed server-side; unknown/hidden maintainers denied; existing six-activity endpoints and behaviour unchanged; OpenAPI/client regenerated; migrations tested; no secrets/PII; no UI exposure of unreleased modules.
- **Suggested order:** 1.

### P1-T2 — Cross-module contracts & contextual launch descriptor (FAR-07, FAR-23 groundwork)

**Objective:** Define typed, versioned contract types in `packages/shared` so market/profile/services can later invoke Lab contextually without coupling or trusting client-supplied data.

- **Proposed scope**
  - Types: `ProductCreativeContext` (owner-approved product fields), `ProfessionalPortfolioContext`, `BrandKit` reference, `CreativeAssetRef`/`asset.published` event payload, `CampaignCreativeRequest`, `ModuleLaunchDescriptor` (`module`, allow-listed `intent` enum, `sourceModule`, `sourceEntityId`, `scope`), shared href builder.
  - Contract documentation of server-side resolution rules: identifiers/intent only in URL; no content/PII/tokens; source module public service contract resolves under caller session; ownership/capability/consent checks at launch and action time.
  - Validation schemas + contract tests only; **no routes, no UI, no provider calls, no cross-module data reads implemented yet**.
- **Dependencies:** P1-T1 capability namespace names; proposal §3.2/§9; FAR-23.
- **Architectural prerequisites:** `packages/shared` contract discipline; OpenAPI/client regeneration; no cross-module table access.
- **Proposed specialists:** `code-reviewer`, `architecture-reviewer`, `security-auditor` (launch descriptor tampering/authorisation), `test-reviewer`.
- **Acceptance criteria (future):** contracts versioned/typed; launch descriptor rejects unknown intents; href builder cannot embed payload data; tests cover allow-list and malformed inputs; no runtime behaviour change.
- **Suggested order:** 2 (can run in parallel with P1-T1 if capability names fixed first).

### P1-T3 — Shared AI foundation minimum slice (FAR-05, FAR-06)

**Objective:** Create the provider-neutral, fail-closed minimum AI foundation reusable by Lab, ÌMỌ̀ and HSI without enabling any live AI provider.

- **Proposed scope**
  - Generalise/extend existing fail-closed seam `server/src/integrations/ai/index.ts` (preserving HSI tests and semantics) into a module/service contract (recommended dedicated module `ai` or platform-hosted — confirm in design) for: provider adapter interface by modality (`text.generate`, `image.generate/edit` first), provider status (`unconfigured` fails closed), config contract keys (no values committed), usage/cost metering records, audit events for runs/tool calls/approvals, approval seam integration, tool allowlist policy (deny by default), quotas/rate-limit hooks.
  - **No provider SDK, network call, credential, model routing, prompt runtime, user-facing assistant or Lab generation in this task.**
  - Threat model/security impact note for future provider egress (data classification, prompt injection, no direct DB/internal service access by providers).
- **Dependencies:** FAR-06 provider architecture; FAR-13 consent/retention design (can be designed alongside; no production user data stored until decided); existing `platform` audit/outbox/config contract; HSI integrity requirements.
- **Architectural prerequisites:** module boundary/schema decisions; database rules; config contract extension; secrets strategy; environment isolation.
- **Proposed specialists:** `code-reviewer`, `architecture-reviewer` (reuse vs new module, HSI separation), `security-auditor` (AI security boundaries, fail-closed), `ai-systems-reviewer` (AI architecture/governance), `test-reviewer`.
- **Acceptance criteria (future):** `UnconfiguredAiProvider`-equivalent remains default; any call fails closed with truthful status; every would-be provider call/approval/cost event has audited contract seams and tests; no provider/network code or credentials; HSI Phase 4 tests preserved; config check passes; no PII/prompt content logging.
- **Suggested order:** 3 (design consultation with security/AI reviewer before coding).

### P1-T4 — Consent, retention, data-classification & safety design record (FAR-13, FAR-22, FAR-18)

**Objective:** Produce the approved governance/design record required before any production AI/creative/social data is stored or sent to a provider.

- **Proposed scope (design/documentation task)**
  - Consent records model (purpose, scope, revocation), data classification for prompts/context/assets, per-provider allowed data classes, retention/residency schedule proposals, deletion/legal-hold handling, moderation/output-validation policy, evidence-boundary rule (Lab outputs never accepted as KYC/verification/dispute/financial evidence), R1–R5 legal classification placeholders with counsel confirmations.
  - Output: decision record in `documents/Engineering-Execution/Platform-Architecture/` or approved context doc path per founder direction; no production code.
- **Dependencies:** founder + counsel decisions on retention/residency/provider data processing; existing standards §19.
- **Proposed specialists:** `security-auditor`, `ai-systems-reviewer`, `architecture-reviewer`; founder/counsel approval.
- **Acceptance criteria (future):** written consent/classification/retention/residency decisions recorded with owner and date; open items explicitly `[OPEN]`; no invented legal guarantees; feeds P1-T3 and all later AI tasks.
- **Suggested order:** 4 (can start in parallel with T1/T2).

## 3. Explicitly out of scope for Phase 1

- Hivorr Lab screens, templates, rendering/export pipeline, asset library (Phase 2).
- Hivorr Grow workspace, research, campaigns, social integrations (Phase 2–4).
- Contextual UI entry points in Seller/Professional screens (Phase 2–3, FAR-23).
- Any live AI provider call, model/provider selection, credential or data transfer.
- ÌMỌ̀ runtime (Phase 4), ỌGBỌ́N/ÒYE/ORACLE changes (separate HSI track).
- Changes to the six activities, existing shells, navigation accents or authentication/permissions beyond additive module capabilities.
- Hub module card display (deferred to Phase 2 registry-driven task after Option A).

## 4. Proposed governance handling

1. Founder/architect confirm the **governed vehicle** for this cross-cutting work under EES §8.1, without renumbering or reusing EP-00–EP-08. Options:
   - **Cross-phase workstream identifier** (following the `CP-<nnn>` precedent; a new workstream prefix may require an EES amendment because `CP` is currently associated with the Control Portal programme);
   - **EES amendment** adding an explicitly approved phase (e.g. a new EP number after EP-08) with entry/exit gates, if the founder wants these foundations treated as a phase;
   - **Existing-phase placement** where a task genuinely belongs to an existing phase's scope (not assumed).
2. Once the vehicle is approved, create its plan/entry record and copy each task into `documents/Task-Implementation/<phase-or-workstream>/tasks/` using `TASK_TEMPLATE.md` with IDs, GOV-09 class, risk level, specialist matrix, execution order and DoD.
3. Tasks execute sequentially under protocol v1.1; implementation in isolated worktrees from `origin/staging`; task documentation committed in the same change; independent specialist review, remediation, second review and founder approval before `COMPLETED`.
4. No task may smuggle in another task's scope; cross-task dependencies recorded and verified by linked artefacts, not status sentences.

**Note on EP-06:** the approved EES marks EP-06 AI Intelligence & Automation `[RESERVED]` with its own entry gate (AI scope decided, provider/data-processing basis, evaluation set/failure policy). The P1-T3 shared AI seam must not be treated as opening EP-06; opening or revising EP-06 is a separate founder decision.

## 5. Open items before Phase 1 execution

| # | Item | Owner | Blocks |
|---|---|---|---|
| 1 | Confirm governed vehicle and identifier convention (cross-phase workstream vs EES amendment vs existing phase placement) — **cannot use EP-05, which is Logistics & Delivery Network Engine** | Founder + architect | All Phase 1 tasks |
| 2 | Confirm `ai` module vs platform-hosted shared AI services | Founder + architect | P1-T3 |
| 3 | Confirm capability names (`lab.*`, `grow.*`) and any matrix/architecture text amendment | Founder + architect | P1-T1, P1-T2 |
| 4 | AI provider selection, data-processing/residency/retention | Founder + counsel | Live provider use only (not P1-T3 interface work) |
| 5 | AI commercial model (credits/subscription) | Founder | Phase 2–3 billing work |
| 6 | Retention/residency extension to AI/creative/social data | Founder + counsel | P1-T4 outcome, production AI data |
| 7 | Documentation governance pointer (FAR-21) | Founder | Discoverability of register |
