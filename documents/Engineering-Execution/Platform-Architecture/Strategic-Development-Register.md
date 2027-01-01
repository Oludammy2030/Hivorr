# Hivorr Strategic Development Register (Future Architecture)

| Field | Value |
|---|---|
| **Status** | PROPOSED — planning and documentation only; awaiting founder approval |
| **Created** | 30 December 2026 |
| **Purpose** | Persistent register of strategic future initiatives so proposals are not lost while other priorities execute |
| **Companion proposal** | `documents/Engineering-Execution/Platform-Architecture/Ecosystem-Architecture-Proposal.md` |
| **Implementation authority** | None. Registration is not approval. No item may be implemented until separately authorised under the sequential phase execution protocol. |
| **Location decision** | No equivalent strategic register existed. Existing sources of truth remain: `documents/Context/ARCHITECTURE.md` (system design + open decisions), `documents/Business-Roadmap/Business-Development-Roadmap.md` (business), `documents/Engineering-Execution/**` (phase/task plans, trackers, review/remediation registers), `documents/Engineering-Execution/Hivorr-Security-Intelligence/**` (HSI). This register does not replace them. |

**Status vocabulary:** `Proposed` · `Under assessment` · `Approved for planning` · `Awaiting implementation approval` · `In progress` · `Blocked` · `Completed` · `Deferred`.
Every item below is `Proposed` or `Under assessment`. **Nothing is approved.**

---

## How coding agents must use this register

1. When beginning any future architecture or development assignment, consult this register and the companion proposal.
2. If the task touches a registered initiative, dependency or architectural decision, the agent must:
   - identify the relationship and cite the register ID (e.g. `FAR-03`);
   - inform the project owner of the related outstanding item in its task report/plan;
   - state whether the new task depends on it, is blocked by it, or conflicts with it, and flag any opportunity to address both together;
   - **not** silently expand the current task into unapproved implementation of the registered item.
3. When producing future project plans, include relevant outstanding strategic dependencies from this register.
4. Do not interrupt unrelated tasks with irrelevant reminders — only items genuinely connected to the task.
5. This register has **no automated notification or background reminder mechanism**. Any linkage to GitHub Issues/project management is not configured; see `FAR-19`.

---

## Register summary

| ID | Initiative | Priority | Status | Approval | Suggested phase |
|---|---|---|---|---|---|
| FAR-01 | Hivorr Lab (AI Creative & Productivity Studio) | High (strategic) | Under assessment | Approved for planning 30 Dec 2026: MVP flyers/graphics + PDF/documents + product-to-creative; video/audio deferred; implementation not authorised | Phase 2 foundation; Phase 3 integration |
| FAR-02 | Hivorr Grow (AI Business Growth & Intelligence) | High (strategic) | Proposed | Awaiting founder approval | Phase 2 foundation; Phase 3–4 distribution |
| FAR-03 | Central Module Hub (update existing `activity-switcher`) | High (enables Lab/Grow access) | Under assessment (placement decided: Option A) | Founder decided 30 Dec 2026: remove Lab/Grow from Hub now; keep six-activity hub; defer module cards to FAR-20 server registry | Phase 1 groundwork; Phase 2 |
| FAR-04 | 50% AI-assisted ecosystem strategy | High (cross-cutting) | Under assessment | Awaiting founder approval of AI scope | Phase 4–5 |
| FAR-05 | Shared AI intelligence foundation | Critical dependency | Under assessment | Approved for planning of minimum slice 30 Dec 2026; implementation not authorised | Phase 1 |
| FAR-06 | AI provider abstraction & governance | Critical dependency | Under assessment | Provider-neutral interface/governance approved for planning 30 Dec 2026; specific provider(s), data-processing/residency/retention remain OPEN | Phase 1 |
| FAR-07 | Cross-module integration contracts | High dependency | Proposed | Awaiting founder approval | Phase 1 contracts; Phase 3 |
| FAR-08 | Future AI-first navigation (natural language/voice) | Later strategic | Proposed | Not approved; deferred | Phase 4–5 |
| FAR-09 | Creative asset management & brand kits | High dependency (Lab/Grow) | Proposed | Awaiting founder approval | Phase 1–2 |
| FAR-10 | Business intelligence & analytics foundation | Medium-High | Proposed | Awaiting founder approval | Phase 2–5 |
| FAR-11 | ÌMỌ̀ operational assistant runtime | High (user-facing AI) | Under assessment | Awaiting founder approval | Phase 4 |
| FAR-12 | ỌGBỌ́N / ÒYE / ORACLE operational completion (HSI Phases 5+) | Medium (separate security track) | Proposed | Not approved; separate HSI governance | Parallel governed track |
| FAR-13 | AI consent, data-processing & retention model | Critical dependency | Under assessment | Awaiting founder approval | Phase 0.5–1 |
| FAR-14 | AI cost, quotas & monetisation | High dependency | Under assessment | Awaiting founder approval | Phase 1 design; Phase 3 if paid |
| FAR-15 | Social platform integrations & distribution | Medium | Proposed | Awaiting founder approval | Phase 4 |
| FAR-16 | AI-assisted onboarding, support & discovery (shared capabilities) | Medium | Proposed | Awaiting founder approval | Phase 4 |
| FAR-17 | Media/rendering/export pipeline | High dependency (Lab) | Proposed | Awaiting founder approval | Phase 1–2 |
| FAR-18 | AI observability, safety & fraud/abuse controls | High dependency | Proposed | Awaiting founder approval | Phase 1 |
| FAR-19 | Register integration with GitHub Issues / project management | Low (process) | Proposed | Awaiting founder decision | Process item |
| FAR-20 | Module access/capability model for Lab & Grow (and hub visibility) | Critical dependency | Approved for planning | Founder approved 30 Dec 2026: top-level module capabilities (`lab.*`, `grow.*`) separate from the six activities; routes under `hivorr.com`; implementation not authorised | Phase 0.5 |
| FAR-21 | Documentation governance pointer in approved context docs | Low (process) | Proposed | Awaiting founder approval | Phase 0.5 |
| FAR-22 | Retention/data-residency alignment for new AI/creative/social data | High dependency | Under assessment | Awaiting founder + counsel | Phase 0.5–1 |
| FAR-23 | Hivorr Lab contextual entry points | High (Lab adoption/positioning) | Proposed | Awaiting founder approval | Phase 2–3 (after FAR-01/20) |

---

## Detailed register entries

Each entry records the 12 required fields.

### FAR-01 — Hivorr Lab
1. **Feature/initiative:** Hivorr Lab — AI-Powered Creative & Productivity Studio (flyers/graphics, promo video, marketing creatives, branding, PDFs, proposals, reports, presentations, documents, image enhancement, audio/voice).
2. **Business objective:** Professional creative and productivity output with less friction for sellers, professionals and ordinary users; reduce outsourcing cost; differentiate Hivorr from marketplaces with bolt-on AI.
3. **Proposed scope:** Standalone `/lab` workspace; projects, templates, brand kits, async generation jobs, editable projects, multi-format HD exports, asset library, provider-extensible generation through shared AI foundation; cross-module context intake (products, profiles). Human approval before publish/export. No implementation now.
4. **Current implementation status:** Missing — no code, schema, route, API or documentation found in repository.
5. **Dependencies:** FAR-05 shared AI foundation; FAR-06 provider abstraction/governance; FAR-09 creative assets/brand kits; FAR-13 consent/retention; FAR-17 rendering/export; FAR-14 cost model; FAR-20 module access model; FAR-03 Hub.
6. **Architectural prerequisites:** Module `lab` schema/service boundary per `ARCHITECTURE.md §9`; capability namespace `lab.*`; R2/scanner reuse; outbox/lease worker jobs; approved provider adapters; typed shared contracts in `packages/shared`.
7. **Priority:** High strategic; implementation depends on AI scope approval.
8. **Risks:** Generic/low-quality output; high media costs; IP/copyright of outputs; provider lock-in; data egress of brand/product content; scope creep into every creative task; new SDK supply-chain risk.
9. **Approval status:** Proposed — awaiting founder approval (product scope, quality bar, providers, commercial model).
10. **Suggested implementation phase:** Phase 2 foundation behind flags; Phase 3 integrations; AI provider live only after provider approval.
11. **Acceptance criteria (future):** Authorised user creates a professional flyer/PDF from a selected storefront product without re-uploading data; brand kit applied; HD exports in multiple formats; editable project saved; human approval gate recorded; capability deny-paths tested; audit and cost metering per job; no regression to existing six-activity dashboards; OWASP/audit-readiness evidence per standards.
12. **Related documentation/issues:** Proposal §3; `VISION.md` §4.5 expandability; `ARCHITECTURE.md` §13 extension seams; AGENTS.md Rule 1/4/5; no existing issue.

### FAR-02 — Hivorr Grow
1. **Feature/initiative:** Hivorr Grow — AI-Powered Business Growth & Intelligence Environment (market/competitor research, business intelligence, performance analysis, marketing strategy, campaign planning/management, authorised social integrations, content distribution, growth recommendations, opportunity discovery).
2. **Business objective:** Help businesses understand markets, identify opportunities and operate/grow with less friction while generating Hivorr module engagement.
3. **Proposed scope:** `/grow` workspace for verified businesses (eligibility `[OPEN]`); research workspace with cited sources; insights over owned data; campaign planning; creative requests to Lab; publishing via explicit OAuth + approvals; measurement loop. Does not implement creative design/generation.
4. **Current implementation status:** Missing — no existing Grow concept, code or documentation found (despite directive's "investigate existing concept", none exists).
5. **Dependencies:** FAR-05/06 AI foundation/providers; FAR-07 cross-module contracts; FAR-09 creative assets (with Lab); FAR-10 business intelligence data; FAR-13 consent/egress; FAR-14 cost; FAR-15 social integrations; FAR-20 access model; FAR-03 Hub.
6. **Architectural prerequisites:** Module `grow` schema/service boundary; `grow.*` capabilities; read contracts from market/services analytics; encrypted OAuth token storage; worker scheduled publishing/research jobs; research adapter with data-classification rules; approval workflow.
7. **Priority:** High strategic; second after foundations.
8. **Risks:** Hallucinated/unreliable research presented as fact; third-party ToS/rate limits; social token compromise; cross-tenant data leakage through AI context; content liability from publishing; cost of multi-step agents; scope overlap with Lab.
9. **Approval status:** Proposed — awaiting founder approval (scope, eligibility, providers, channels).
10. **Suggested implementation phase:** Phase 2 research/planning foundation; Phase 3 Lab integration; Phase 4 distribution/measurement; Phase 5 continuous intelligence.
11. **Acceptance criteria (future):** Business owner runs research and receives cited, clearly-labelled draft insights; campaign plan triggers Lab asset request; approved asset returns and is publishable only after explicit approval via authorised OAuth; performance measured; every external call scoped/consented/audited; no cross-account access; cost budgets enforced; deny-path tests.
12. **Related documentation/issues:** Proposal §4; `VISION.md` §4; `ARCHITECTURE.md` §9.3/§13; no existing issue.

### FAR-03 — Central Module Hub
1. **Feature/initiative:** Central Module Hub after login replacing/evolving the activity chooser to expose environments including Lab, Grow and verified future modules.
2. **Business objective:** Clear single place to access Hivorr environments without a complicated dashboard; support module discovery and future AI-assisted navigation.
3. **Proposed scope:** **Founder direction 30 Dec 2026: deliver the Central Module Hub by updating the existing `activity-switcher` (`src/features/profile/activity-switcher.tsx`) rather than creating a new dashboard.** Update `ActivitySwitcher` into the registry-backed Module Hub: preserve six activity cards and behaviour; add Lab/Grow cards when released and eligible; feature-flag/unreleased states; optional recents; server-enforced eligibility; AI navigation placeholder retained truthfully.
4. **Current implementation status:** Partially implemented as activity chooser only — `src/features/profile/activity-switcher.tsx` functional for six activities; no module registry, no Lab/Grow destinations, no recents, no module permissions beyond activities. Update to Module Hub is **not yet authorised or started**.
5. **Dependencies:** FAR-20 module access model; FAR-01/02 destinations; platform flags; approved token/colour decisions for new cards (AGENTS.md §2.12).
6. **Architectural prerequisites:** Module descriptor registry (proposed `platform`); capability/eligibility evaluation server-side; route registration; no new host unless architecture revised.
7. **Priority:** High.
8. **Risks:** Duplicating existing dashboard; breaking existing switcher visual/UX; exposing cards to ineligible users; privilege leakage (admin/staff/partner in hub — must remain excluded); token sprawl for new accents.
9. **Approval status:** Under assessment — founder direction recorded 30 Dec 2026 that the existing `activity-switcher` is updated into the Central Module Hub (no new dashboard). Hub form decision partly closed; module access model (`FAR-20`), card accents/tokens and implementation approval remain pending.
10. **Suggested implementation phase:** Phase 1 registry/capability groundwork; Phase 2 UI evolution.
11. **Acceptance criteria (future):** Hub renders enabled eligible modules; six activity flows unchanged; Lab/Grow open correct environment or truthful activation guidance; privileged portals absent; responsive at 375/768/1280; tokens approved; tests for deny/ineligible/flag-off; no dead controls.
12. **Related documentation/issues:** Proposal §5/§10; `ARCHITECTURE.md §16.4 #9` switcher form (OPEN); `src/features/profile/activity-switcher.tsx`; HSI Phase 1 assessment.

### FAR-04 — 50% AI-assisted ecosystem strategy
1. **Feature/initiative:** Progressive AI assistance across relevant user-facing experiences and operational workflows, target ≥50% AI-assisted.
2. **Business objective:** Differentiate as AI-powered ecosystem; reduce friction and repetitive work; improve decisions and service access while retaining human accountability.
3. **Proposed scope:** Capability-by-capability assessment classifying each task as conversational assistant, specialised agent, third-party provider, deterministic workflow, human approval or human execution; measure adoption/assist coverage per surface; priority list across onboarding, assistance, discovery, business management, professional engagement, support, market research, BI, creative, documents, logistics coordination, admin workflows, monitoring, fraud/security, notifications/recommendations.
4. **Current implementation status:** Missing as a strategy/measurement; only ÌMỌ̀ placeholder and HSI AI seam exist; no approved AI scope (`§16.4 #20` OPEN).
5. **Dependencies:** FAR-05, FAR-06, FAR-13, FAR-14, FAR-16, FAR-18; founder approval of AI scope; baseline measurement definition.
6. **Architectural prerequisites:** Shared AI foundation and governance; per-surface capability mapping; audit/metrics to measure "AI-assisted"; deterministic core supremacy preserved.
7. **Priority:** High (cross-cutting).
8. **Risks:** Forcing AI where deterministic is better; misleading "AI-powered" claims; cost blowout; security/privacy exposure; accountability erosion; metric gaming. Must respect Rule 1 (engines decide rankings/financials).
9. **Approval status:** Under assessment — requires founder approval of AI scope and definition of "AI-assisted".
10. **Suggested implementation phase:** Assessment/roadmap in Phase 0.5–1; delivery Phase 4–5.
11. **Acceptance criteria (future):** Approved surface inventory with classification and priority; measurable baseline and target definition agreed by founder; governance for each AI workflow; human-approval criteria defined; periodic reporting.
12. **Related documentation/issues:** Proposal §1/§6/§16; `ARCHITECTURE.md §16.4 #20`; `VISION.md §10 Q8`; `AGENTS.md` Rule 1.

### FAR-05 — Shared AI intelligence foundation
1. **Feature/initiative:** Reusable shared AI foundation (provider adapters, orchestration, agent registry, permissions/tool policy, authorised context, memory/retrieval, approvals, audit, monitoring, cost/usage, failure handling, provider substitution, security boundaries).
2. **Business objective:** Introduce AI capabilities without rebuilding infrastructure per feature; consistent governance, safety and cost control.
3. **Proposed scope:** New dedicated module/service layer (recommended `ai` module or platform-hosted shared services — `[OPEN]`), generalising the existing HSI `server/src/integrations/ai` fail-closed seam and identity registry; minimum first slice only what approved use case needs; no user-facing AI before approval.
4. **Current implementation status:** Mostly missing. Only `server/src/integrations/ai/index.ts` (`AiProvider`, `UnconfiguredAiProvider`) for HSI; no orchestration, routing, memory, cost, approvals for AI, observability for AI. HSI deterministic investigation run/report tables exist (`security.investigation_*`). Identity registry documented.
5. **Dependencies:** FAR-06 provider governance; FAR-13 consent/retention; FAR-14 cost; FAR-18 safety/observability; FAR-22 retention/residency; founder AI scope approval; architecture review.
6. **Architectural prerequisites:** Module boundary and schemas per database rules; RLS/roles; encryption for secrets/tokens; outbox/job lease reuse; approval spine integration; typed contracts in `packages/shared`; migration/test/lint gates; security threat model.
7. **Priority:** Critical dependency for all AI initiatives.
8. **Risks:** Over-building a platform before use cases; coupling product AI to security AI; prompt injection/tool abuse; provider lock-in; secret leakage; unbounded cost; duplicated agent identities.
9. **Approval status:** Proposed — awaiting founder approval and architecture/security review.
10. **Suggested implementation phase:** Phase 1 minimum slice after decisions; expanded in Phase 3–4.
11. **Acceptance criteria (future):** Provider adapter interface with fail-closed default and substitution test; every AI call audited with cost metadata; tool allowlist deny-by-default with tests; approval gate for side-effecting actions; no direct DB/provider access bypass; HSI existing tests preserved; data minimisation enforced.
12. **Related documentation/issues:** Proposal §6/§7/§8; HSI `PHASE-1-ARCHITECTURE-ASSESSMENT.md` §11–§12; `IDENTITY-REGISTRY.md`; `server/src/integrations/ai/index.ts`.

### FAR-06 — AI provider abstraction & governance
1. **Feature/initiative:** Provider-neutral AI integration layer and governance for approved external/internal AI providers.
2. **Business objective:** Avoid provider lock-in; choose best provider per modality/cost; maintain data-processing control and cost transparency.
3. **Proposed scope:** Typed modality interfaces (text/image/video/audio/document/embedding); per-environment config/credentials; routing/fallback; data-egress classification per provider; health/quotas; approval record per provider. No provider selected or integrated now.
4. **Current implementation status:** Minimal seam only (`AI_PROVIDER`, `UnconfiguredAiProvider`); provider selection/data-processing/residency/retention `[OPEN]` in HSI docs.
5. **Dependencies:** Founder provider/data-processing decision; FAR-05; FAR-13; FAR-22; security/legal classification (R1–R5) for data protection; procurement/commercial terms.
6. **Architectural prerequisites:** Config contract extension; secrets management; adapter pattern like VFD/Mapbox; data-processing record (API-19/DAT-33 style); output validation.
7. **Priority:** Critical dependency.
8. **Risks:** Sensitive data egress; provider ToS/data-use changes; outages; unexpected cost; credentials exposure; regulatory classification unknown.
9. **Approval status:** Under assessment — awaits founder/provider decision.
10. **Suggested implementation phase:** Phase 1 design/interface; adapter activation only after separate approval.
11. **Acceptance criteria (future):** Approved provider list per environment; credentials never in client/logs; adapter substitution test; egress payload classification enforced and tested; provider outage fails gracefully; data-processing record documented.
12. **Related documentation/issues:** Proposal §6/§7/§13; `ARCHITECTURE.md §9.15`, §16.4 (provider decisions); HSI runbook `[OPEN]` provider items; `documents/Engineering-Execution/Platform-Architecture/TEC-12-VENDOR-DATA-PROCESSING.md`.

### FAR-07 — Cross-module integration contracts
1. **Feature/initiative:** Typed contracts/events enabling modules (Market, Services, Profile, Lab, Grow, Messaging, Finance, Hub, ÌMỌ̀) to cooperate without coupling.
2. **Business objective:** Users do not repeat information; modules reuse authorised business/product/brand data and creative assets; coherent workflows.
3. **Proposed scope:** Contracts: product/store creative context, professional portfolio context, brand kit, creative asset ref/published event, campaign creative request, authorised AI context assembly, AI usage billing events; permission/consent scopes in each.
4. **Current implementation status:** Existing cross-module mechanisms implemented (in-process service calls, transactional outbox, read models per `ARCHITECTURE.md §9.3`); no creative/campaign/AI/context contracts exist.
5. **Dependencies:** FAR-01/02/03/05/09; module boundaries; shared package process; approval of consent model.
6. **Architectural prerequisites:** Public service interfaces only; no cross-module table access; outbox events idempotent; contracts in `packages/shared`; OpenAPI/client generation; versioning.
7. **Priority:** High dependency.
8. **Risks:** Direct coupling/cyclic dependencies; over-sharing personal/business data; breaking existing modules; contract drift; unclear ownership of brand/assets.
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Phase 1 contract definitions; Phase 3 integration.
11. **Acceptance criteria (future):** Each contract versioned, tested, permission-checked; seller product selected in Lab without manual re-upload; Grow receives approved asset ref only after publish/approval; no cross-account leakage; module boundary lint passes.
12. **Related documentation/issues:** Proposal §3.2/§9/§11; `ARCHITECTURE.md §9.3`; AGENTS.md reuse/boundary rules.

### FAR-08 — Future AI-first navigation
1. **Feature/initiative:** Natural-language/voice interaction with Hivorr (e.g. "I want to advertise my restaurant's weekend discount") identifying capabilities, guiding workflows and coordinating modules.
2. **Business objective:** Lower navigation friction; gradual transition from module cards to AI-assisted navigation.
3. **Proposed scope:** Intent recognition → clarify → route to existing workflows; assistant initiates only authorised steps with confirmation; never bypass approvals/payment/security; voice later. Explicitly NOT implemented in current assignment.
4. **Current implementation status:** Missing; only disabled voice button and placeholder prompt in `activity-switcher.tsx`.
5. **Dependencies:** FAR-05, FAR-06, FAR-11 (ÌMỌ̀), FAR-03 hub, FAR-13/14/18; founder approval of voice/assistant scope.
6. **Architectural prerequisites:** Orchestrated tool calling with capability checks; conversation state; confirmation/approval UX; truthful fallback to cards when unavailable; accessibility/consent for voice.
7. **Priority:** Later strategic.
8. **Risks:** Misrouting users; prompt injection; confusing users; accidental external actions; voice privacy; accessibility pitfalls; fabricated capabilities.
9. **Approval status:** Proposed — deferred; not approved for implementation.
10. **Suggested implementation phase:** Phase 4–5, after ÌMỌ̀ runtime and approved workflows.
11. **Acceptance criteria (future):** Natural-language request routes to correct environment/workflow; every side effect confirmed/approved; deterministic fallback to module cards; no bypass of auth/payment; audited; fallback truthful when assistant unavailable.
12. **Related documentation/issues:** Proposal §9/§10; directive §9; `activity-switcher.tsx` placeholder.

### FAR-09 — Creative asset management & brand kits
1. **Feature/initiative:** Shared brand kit and creative asset management (ownership, sharing, versioning, provenance, permissions, reusable templates).
2. **Business objective:** Brand consistency across Lab/Grow/storefront/professional materials; reuse approved assets; reduce repeat work.
3. **Proposed scope:** Brand kit records per account/business; asset metadata + versions + provenance + scope; private R2 storage; template catalogue; sharing/revocation to modules; moderation/admin management.
4. **Current implementation status:** Missing; existing R2 private storage + ClamAV scanner + signed URLs reusable.
5. **Dependencies:** FAR-01, FAR-02, FAR-07, FAR-13, FAR-22; ownership/retention decision; storage limits.
6. **Architectural prerequisites:** Storage adapter extension; metadata schema with RLS; signed URL constraints; scanner integration; audit/access records; maybe `platform` hosting or new module.
7. **Priority:** High dependency.
8. **Risks:** Cross-tenant leakage; public bucket misconfiguration; copyright/IP claims; storage cost; deletion/retention disputes; malware in uploads; brand ownership conflicts (personal vs business).
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Phase 1–2 design/foundation; Phase 3 sharing.
11. **Acceptance criteria (future):** Owner-only default; explicit revocable sharing; provenance recorded; private signed access; scanner state enforced; brand kit applied consistently in Lab; deletion/export policy implemented per approved retention; deny-path tests.
12. **Related documentation/issues:** Proposal §3/§11; `ARCHITECTURE.md §9.12` storage; database rules; scanner worker.

### FAR-10 — Business intelligence & analytics foundation
1. **Feature/initiative:** Shared, permission-scoped business intelligence data products supporting Grow and future analytics (owned performance, market signals, recommendations measurement).
2. **Business objective:** Evidence-based growth recommendations; measurable outcomes; owner insight without exposing cross-tenant data.
3. **Proposed scope:** Read models/contracts over existing market/services/finance analytics; aggregation/anonymisation rules; metric definitions; BI dashboards; forecasting/recommendation inputs via AI foundation.
4. **Current implementation status:** Partial module-level analytics exist (seller sales analysis, professional earnings analysis, logistics analysis, admin finance/engineering overviews); no cross-module BI service or Grow analytics.
5. **Dependencies:** FAR-02, FAR-05, FAR-07, FAR-13; metric ownership; data minimisation.
6. **Architectural prerequisites:** Explicit read models per `ARCHITECTURE.md §9.3`; no cross-module table reads; aggregate isolation; audit for sensitive queries.
7. **Priority:** Medium-High.
8. **Risks:** Privacy/re-identification; misleading metrics; query performance; scope creep; inconsistent definitions across modules.
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Phase 2 foundation; Phase 4–5 recommendations/continuous intelligence.
11. **Acceptance criteria (future):** Approved metric definitions; owner sees only own business data; aggregates cannot identify other accounts; read-model performance validated; recommendations traceable to data; tested access boundaries.
12. **Related documentation/issues:** Proposal §4/§14; existing `merchant-analytics.service.ts`, `analysis-screen.tsx`, finance trace/reconciliation endpoints.

### FAR-11 — ÌMỌ̀ operational assistant runtime
1. **Feature/initiative:** Make ÌMỌ̀ (`imo`) an operational general user-facing assistant/coordinator (navigation, explanations, guided workflows, drafting, authorised initiation).
2. **Business objective:** Improve user assistance and ecosystem navigation; foundational user-facing AI surface for 50% strategy.
3. **Proposed scope:** Runtime via shared AI foundation; user-authorised context only; assistant UI replacing truthful placeholder; tools limited to safe read/guide/draft and confirmed navigation; no admin/security/finance authority. Name/voice reconciliation `[OPEN]`.
4. **Current implementation status:** Frontend placeholder only (`AI_CONCIERGE_NAME = "Ìmọ̀"`, coming soon, disabled voice) in `src/features/profile/activity-switcher.tsx`; no backend/API/provider.
5. **Dependencies:** FAR-05, FAR-06, FAR-03, FAR-08 (later), FAR-13/14/18; founder approval AI scope/naming.
6. **Architectural prerequisites:** Agent identity registration (`imo`), tool policy, conversation storage/retention, audit, approvals for side effects, provider adapter, UI states.
7. **Priority:** High (first user-facing AI candidate).
8. **Risks:** Hallucinated guidance; prompt injection; data leakage; user over-trust; voice privacy; misleading capability claims; scope creep into actions needing approval.
9. **Approval status:** Under assessment — awaits AI scope approval.
10. **Suggested implementation phase:** Phase 4.
11. **Acceptance criteria (future):** Answers/guides only from authorised context; cites/links to real modules; safe tools only; every action confirmed; audit/cost recorded; graceful unavailable state; identity naming approved; tests for deny-paths; accessibility.
12. **Related documentation/issues:** Proposal §8; `IDENTITY-REGISTRY.md §2.1`; HSI Phase 1 assessment §3; `activity-switcher.tsx`.

### FAR-12 — ỌGBỌ́N / ÒYE / ORACLE operational completion (HSI Phases 5+)
1. **Feature/initiative:** Complete HSI agent runtime: live ỌGBỌ́N investigation (provider-bound), ÒYE independent reviewer, ORACLE security notification, Control Room UI, enforcement adapters, retention.
2. **Business objective:** Trust, security and integrity of ecosystem; credible incident investigation with independent review.
3. **Proposed scope:** Defined in `documents/Engineering-Execution/Hivorr-Security-Intelligence/` Phase 1 assessment and HSI task series; keep separate from product AI.
4. **Current implementation status:** Phases 2–4 foundation present (telemetry/evidence, deterministic rules, investigation registration/reports with `provider_state = not_configured`); Phase 5+ absent; ORACLE security notification absent; Control Room security UI absent. Uncommitted working-tree changes exist for Phase 4.
5. **Dependencies:** Separate founder approvals per HSI phase; AI provider/data processing decision; FAR-05/06 if shared adapter used (without changing HSI independence/evidence guarantees); FAR-13/22 retention.
6. **Architectural prerequisites:** HSI workflow, agent identities, separate reviewer access, validation, approval/escalation, notification queue/ORACLE reuse, retention policy.
7. **Priority:** Medium (separate security track priority set by founder).
8. **Risks:** Correlated AI review errors; evidence tampering; false attribution; privacy; notification leakage; provider outage; mixing product AI and security evidence.
9. **Approval status:** Proposed — separate HSI governance; not approved by this register.
10. **Suggested implementation phase:** Parallel HSI governed phases (not assumed part of product roadmap).
11. **Acceptance criteria (future):** Per HSI phase tasks and acceptance criteria; evidence-bound facts/hypotheses/unknowns; independent review outcomes enforced; human escalation; no unattended production changes.
12. **Related documentation/issues:** `documents/Engineering-Execution/Hivorr-Security-Intelligence/*`; `ARCHITECTURE.md §9.2` module 12; `IDENTITY-REGISTRY.md`; HSI-004.

### FAR-13 — AI consent, data-processing & retention model
1. **Feature/initiative:** Consent, data-classification, provider egress and retention rules for AI/creative/social product data.
2. **Business objective:** Trust, legal readiness and safe use of user/business data with third-party AI/social services.
3. **Proposed scope:** Consent records and revocation; data classification for prompts/context; per-provider allowed data classes; minimisation/redaction; retention/deletion for conversations, assets, memory, tokens; user export/deletion alignment; R1–R5 legal classification with counsel.
4. **Current implementation status:** Missing for product AI/new data; existing retention periods identity/KYC/chat/disputes remain `[OPEN]` (`ARCHITECTURE.md §16.4 #7`); HSI retention `[OPEN]`.
5. **Dependencies:** Founder/counsel decisions; FAR-05/06/09/15/22; existing standards §19 audit readiness; privacy policy/terms updates.
6. **Architectural prerequisites:** Consent store (or platform extension); data-classification metadata; provider allowlist enforcement; deletion jobs/retention config; audit.
7. **Priority:** Critical dependency.
8. **Risks:** Unlawful/unclear data transfer; over-retention; consent not granular/revocable; AI providers retaining data; inconsistency across modules.
9. **Approval status:** Under assessment — requires founder + counsel.
10. **Suggested implementation phase:** Phase 0.5 decisions; Phase 1 implementation of consent/retention scaffolding.
11. **Acceptance criteria (future):** Recorded consent per purpose/scope with revocation; provider payload classification tests; retention configured per approved periods; deletion/export works; legal classifications documented; no secrets/sensitive data to unapproved providers.
12. **Related documentation/issues:** Proposal §11/§13; `AGENTS.md §4A`; standards §19; `ARCHITECTURE.md §16.4 #7, #16`; database rules.

### FAR-14 — AI cost, quotas & monetisation
1. **Feature/initiative:** AI usage metering, budgets, quotas, cost monitoring and optional billing model for Lab/Grow/AI features.
2. **Business objective:** Sustainable AI economics; prevent denial-of-wallet; enable fair commercial model.
3. **Proposed scope:** Per-account/module/agent/provider usage records; budgets/hard caps/alerts; job cost estimation/actuals; idempotent billing events; optional credit/subscription via existing `finance` ledger; internal cost dashboards.
4. **Current implementation status:** Missing; only engineering/outbox/audit foundations exist.
5. **Dependencies:** FAR-05/06/13/18; founder commercial model decision; finance ledger contracts.
6. **Architectural prerequisites:** Metering in AI foundation; worker aggregation; config/feature flags; ledger integration if billed; no new wallet.
7. **Priority:** High dependency.
8. **Risks:** Unexpected spend; double charging; pricing/packaging errors; margin erosion; quota UX friction; refunds/credit abuse.
9. **Approval status:** Under assessment — awaits founder commercial decision.
10. **Suggested implementation phase:** Phase 1 metering design (internal only); Phase 3 if monetised.
11. **Acceptance criteria (future):** Every provider call metered with provider/model/tokens or media units/cost; hard budget stops enforced; idempotent jobs never double charge; owner can view usage; admin aggregate reporting; billing reconciliation via finance if enabled.
12. **Related documentation/issues:** Proposal §14; `finance` module; `ARCHITECTURE.md §9.10`; no separate wallet allowed.

### FAR-15 — Social platform integrations & distribution
1. **Feature/initiative:** Authorised social account connections and content distribution for Hivorr Grow.
2. **Business objective:** Let businesses publish approved campaign assets to their channels and measure performance.
3. **Proposed scope:** OAuth connection flow with explicit consent/scopes; encrypted token vault; account listing/disconnect; scheduled publish via worker; performance metrics ingestion; platform adapters behind provider abstraction; per-post human approval initially.
4. **Current implementation status:** Missing.
5. **Dependencies:** FAR-02, FAR-09, FAR-13, FAR-14, FAR-18; third-party developer app approval/ToS review; security review.
6. **Architectural prerequisites:** OAuth callback endpoints/state/PKCE; secret storage/rotation; worker scheduling/rate-limit backoff; token encryption; audit of publishes; provider adapter pattern.
7. **Priority:** Medium.
8. **Risks:** Token theft/leakage; unauthorised/accidental posts; platform API policy changes/rate limits; content reputation/liability; account takeover; callback CSRF.
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Phase 4 (after Lab/Grow core and AI runtime approvals).
11. **Acceptance criteria (future):** Owner explicitly connects/disconnects; tokens encrypted and never logged/rendered; publish only after approval; failure/retry visible; schedule/rate-limits enforced; performance data scoped to owner's accounts; audit trail; tests for revoked/invalid tokens and CSRF.
12. **Related documentation/issues:** Proposal §4.3/§13; no existing social integration in repo.

### FAR-16 — AI-assisted onboarding, support & discovery (shared capabilities)
1. **Feature/initiative:** AI assistance for onboarding, user support, product/service discovery, drafting, notifications/recommendations across existing surfaces.
2. **Business objective:** Reduce friction/support load; improve discovery and decision-making; contribute to 50% strategy.
3. **Proposed scope:** Assistive summarisation/drafting/classification/guidance using shared AI foundation with deterministic ranking/routing decisions retained by engines; human support escalation; opt-in/consent; priority list after baseline.
4. **Current implementation status:** Missing; existing surfaces (verification, onboarding, search, notifications) deterministic only.
5. **Dependencies:** FAR-05/06/13/14/18/04; per-surface capability approval; support operations readiness.
6. **Architectural prerequisites:** Tool/context contracts per surface; guardrails against AI deciding rankings/financial/safety outcomes; human handoff; feedback loop; metrics.
7. **Priority:** Medium.
8. **Risks:** Biased/misleading recommendations; support hallucination; privacy of support data; scope creep; unmeasured benefit.
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Phase 4–5.
11. **Acceptance criteria (future):** Per approved surface, AI output clearly assistive, validated, auditable; deterministic engines still make ranking/financial decisions; human escalation works; metrics show benefit; deny-path/security tests.
12. **Related documentation/issues:** Proposal §6/§16; `AGENTS.md` Rule 1; `ARCHITECTURE.md §13`; `VISION.md §10 Q8`.

### FAR-17 — Media/rendering/export pipeline
1. **Feature/initiative:** Deterministic professional rendering/export pipeline for Lab (layouts, typography, PDF/image/video/audio/document exports, editable projects).
2. **Business objective:** Professional-quality, consistent outputs comparable to competent creative professionals; multi-format HD exports.
3. **Proposed scope:** Template/layout engine, brand constraints, export encoders, job workers, asset versioning; managed services behind adapters where justified with dependency approval.
4. **Current implementation status:** Missing; no rendering/encoding dependencies in `package.json`.
5. **Dependencies:** FAR-01/09/17 self; FAR-05 (image/video generation if used); dependency/security policy; cost.
6. **Architectural prerequisites:** Worker isolation/heavy jobs; storage; dependency review and pinning (`ARCHITECTURE.md §2.5`); sandboxing of rendering binaries; supply-chain controls.
7. **Priority:** High dependency for Lab quality.
8. **Risks:** Malicious file/render exploit; font licensing; huge jobs/timeouts; format quality issues; dependency vulnerabilities; memory/CPU cost on same worker fleet.
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Phase 1 design; Phase 2 implementation.
11. **Acceptance criteria (future):** High-resolution exports validated across formats; editable project reload fidelity; brand constraints enforced; job isolation and limits; dependency review recorded; licence review for fonts/templates; no regression to transactional API performance.
12. **Related documentation/issues:** Proposal §3/§12; `ARCHITECTURE.md §2.5`, §9.15; standards dependency policy.

### FAR-18 — AI observability, safety & abuse controls
1. **Feature/initiative:** Monitoring, moderation, prompt-injection defence, output validation, fraud/abuse detection for AI features.
2. **Business objective:** Safe, reliable, trustworthy AI; protect users and ecosystem; detect misuse.
3. **Proposed scope:** AI run/tool/provider metrics, error/latency/health; moderation for prompts/assets; output schema validation and policy checks; anomaly/cost abuse detection; incident hooks to existing logging/monitoring; no false "secure" claims.
4. **Current implementation status:** Existing observability for engineering/release and platform audit; no AI-specific observability/moderation/abuse controls.
5. **Dependencies:** FAR-05/06/13/14; existing audit/logging/rate-limit infrastructure; security review.
6. **Architectural prerequisites:** Structured sanitised logging; audit events; rate limits; moderation provider/pattern via adapter; alerting policies; separate security evidence from product logs.
7. **Priority:** High dependency.
8. **Risks:** Prompt injection leading to data exfiltration/tool misuse; harmful/illegal outputs; PII in logs/prompts; false positives blocking legitimate use; alert fatigue; cross-tenant leakage.
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Phase 1 with AI foundation; expanded Phase 4.
11. **Acceptance criteria (future):** AI calls audited with sanitised metadata; logs contain no secrets/PII by test; tool policy deny-by-default tested; injection/red-team cases evaluated before launch; abuse limits enforced; moderation path for generated content; alerting/rules documented.
12. **Related documentation/issues:** Proposal §13; `AGENTS.md §4A`; OWASP baseline; HSI telemetry patterns (reuse, not mix).

### FAR-19 — Register integration with GitHub Issues / project management
1. **Feature/initiative:** Link/import strategic register items into the connected issue tracker/project board (if adopted).
2. **Business objective:** Visibility and tracking of strategic items alongside implementation work.
3. **Proposed scope:** Investigate whether GitHub Issues is the chosen tracker; optional generated/linked issue drafts or labels; manual process first. No automatic notifications claimed until configured.
4. **Current implementation status:** Missing; repository uses GitHub issues/PRs and founder gates for releases but no configured strategic register sync.
5. **Dependencies:** Founder/process decision; FAR-21 governance pointer.
6. **Architectural prerequisites:** None technical initially; if automated, GitHub integration permissions/tokens must follow read/write least privilege and existing engineering integration rules.
7. **Priority:** Low (process).
8. **Risks:** Drift between register and tracker; duplicate sources of truth; automation write risk.
9. **Approval status:** Proposed.
10. **Suggested implementation phase:** Process item after register approval.
11. **Acceptance criteria (future):** Decision recorded; if linked, mapping/ownership clear and no conflicting source of truth; any write integration reviewed/approved.
12. **Related documentation/issues:** This register; `documents/Engineering-Execution/Engineering-Update-Management/` (GitHub read-only evidence precedent).

### FAR-20 — Module access/capability model for Lab & Grow and hub visibility
1. **Feature/initiative:** Decide and define how Lab/Grow (and future top-level modules) are represented in account/capability/eligibility model and Hub.
2. **Business objective:** Least disruptive, one-identity access with correct permissions; no seventh activity explosion.
3. **Proposed scope:** Options: (A) top-level module access capabilities separate from six activities (recommended); (B) new activity rows (architecture/matrix revision); (C) subscription/add-on capabilities. Define eligibility (verified business/profile/any account), activation UX, capability names, route family, admin oversight. Route/host choice under `hivorr.com`.
4. **Current implementation status:** Missing for Lab/Grow; existing six-activity registry/capability engine implemented.
5. **Dependencies:** Founder decision; `Unified-Account-and-Activity-Permission-Matrix.md` and `ARCHITECTURE.md` §5–§6 revision if needed; FAR-03/01/02.
6. **Architectural prerequisites:** Capability namespace registration; activity/module registry; matrix update; deny/allow tests; no duplicate accounts.
7. **Priority:** Critical dependency.
8. **Risks:** Wrong model becoming expensive to change; confusion between activities and modules; privilege creep; breaking existing matrix; over-complicating UI.
9. **Approval status:** Under assessment — founder decision required.
10. **Suggested implementation phase:** Phase 0.5 decision; Phase 1 capability plumbing.
11. **Acceptance criteria (future):** Founder-approved model recorded in matrix/architecture; capabilities computed not stored; existing six-activity behaviour unchanged; Lab/Grow eligibility enforced server-side; tests for allow/deny; hub reflects eligibility.
12. **Related documentation/issues:** Proposal §2.1/§5/§18 #2; `Unified-Account-and-Activity-Permission-Matrix.md`; `ARCHITECTURE.md §5–§6`, §13.4.

### FAR-21 — Documentation governance pointer in approved context docs
1. **Feature/initiative:** Add a cross-reference to this register in approved documentation so future agents reliably consult it.
2. **Business objective:** Ensure strategic register is discovered and kept current.
3. **Proposed scope:** One-line pointer in `documents/Context/AGENTS.md` required-reading/key files and a cross-reference in `ARCHITECTURE.md` (e.g. §16 or new strategy section) noting register is planning-only and not approved requirements. Also reference from templates if appropriate.
4. **Current implementation status:** Missing; approved docs do not mention this register (created after their approvals).
5. **Dependencies:** Founder approval (modifying approved context docs is a governance act); FAR-19 optional.
6. **Architectural prerequisites:** Documentation-only change, no code; follow approval conventions for context docs.
7. **Priority:** Low (process) but improves discoverability.
8. **Risks:** Unauthorised edit to approved governance docs; register mistaken for approved policy; doc drift.
9. **Approval status:** Proposed — not edited by this assignment to preserve approved docs.
10. **Suggested implementation phase:** Phase 0.5 documentation task if approved.
11. **Acceptance criteria (future):** Approved docs point to register with clear "planning-only / consult on related tasks" wording; no change to binding rules.
12. **Related documentation/issues:** Proposal §17/§18 #14; `documents/Context/AGENTS.md` §1; `ARCHITECTURE.md` §16.

### FAR-22 — Retention/data-residency alignment for new AI/creative/social data
1. **Feature/initiative:** Apply/decide retention and residency for AI conversations/memory, prompts, generated assets, brand kits, social tokens/metrics, and provider processing locations.
2. **Business objective:** Compliance/audit readiness; trustworthy data stewardship; avoid inconsistent retention.
3. **Proposed scope:** Extend existing `[OPEN]` retention/residency decisions to new data classes before storage implementation; align with standards §19 and database rules; deletion/legal-hold handling.
4. **Current implementation status:** Existing retention periods (identity, KYC, chat, disputes) and data residency/primary region remain `[OPEN]`; HSI retention `[OPEN]`.
5. **Dependencies:** Founder + counsel; FAR-06/09/13/15; data residency decision (`§16.4 #16`), retention (`§16.4 #7`).
6. **Architectural prerequisites:** Retention class metadata; scheduled purge/legal hold design; environment/residency constraints for providers and storage.
7. **Priority:** High dependency.
8. **Risks:** Unapproved data retention; regulatory non-compliance; cross-border transfer issues; irreversible loss if retention wrong; legal hold conflicts.
9. **Approval status:** Under assessment — awaits founder + counsel.
10. **Suggested implementation phase:** Phase 0.5 decisions; Phase 1 schema/design; before any production data collection.
11. **Acceptance criteria (future):** Approved retention schedule per data class; residency/provider region recorded; deletion/hold behaviour tested; no production AI/creative/social data stored before decision recorded.
12. **Related documentation/issues:** Proposal §11/§13; `ARCHITECTURE.md §16.4 #7, #16`; standards §19; database rules §13.

---

### FAR-23 — Hivorr Lab contextual entry points
1. **Feature/initiative:** Contextual entry points that surface Hivorr Lab at the moment of need inside existing Hivorr workflows, rather than relying on a permanent hub card.
2. **Business objective:** Keep Hivorr positioned as an AI-assisted professional services/physical-services ecosystem (not a design-studio app), while making Lab discoverable for businesses (primary) and individuals.
3. **Proposed scope (planning only):** P1 Seller product create/edit/detail → "Create promo flyer" using `ProductCreativeContext`; P1 Professional portfolio → "Create portfolio visual" using `ProfessionalPortfolioContext`; P2 Professional application cover note/proposal drafting (draft only, user submits); P2 Client job post → draft brief helper; P3 profile/account menu "Create with Lab" quiet fallback for ordinary users; Grow/business surfaces may request campaign creative from Lab via service/outbox. Typed launch descriptors (module, allow-listed intent, source module/entity ID, scope) only — no content/PII in URLs; server resolves context through public contracts with capability/eligibility/ownership checks. Exclude errand/cart/checkout/payment/verification/dispute-evidence screens.
4. **Current implementation status:** Missing. No contextual entry points exist; current uncommitted UI slice only places Lab/Grow as hub cards in Explore, which specialist review (30 Dec 2026) found misaligned with positioning and FAR-20.
5. **Dependencies:** FAR-01 Lab approval/implementation; FAR-20 module access/capability model; FAR-07 cross-module contracts; FAR-03 Hub; FAR-05/06 AI foundation/providers; FAR-13 consent; FAR-18 security.
6. **Architectural prerequisites:** `lab.*` capabilities and server-side eligibility; typed launch descriptor + shared href builder in `packages/shared`; server-side intent allow-list/context resolution via public module contracts; optional short-lived launch ticket for audited handoffs; capability/ownership/consent deny-path tests; evidence-boundary rule that Lab output is never accepted as KYC/verification/dispute/financial evidence.
7. **Priority:** High for Lab adoption; blocked by FAR-01/FAR-20.
8. **Risks:** Discoverability loss if contextual-only with no fallback; deep-link authorisation bypass/tampering if context trusted; data leakage via query params; cross-module UI coupling; misleading availability/copy before module release.
9. **Approval status:** Proposed — awaiting founder decision on Lab/Grow hub placement and contextual entry model (specialist report 30 Dec 2026).
10. **Suggested implementation phase:** Phase 1 contracts/descriptors; Phase 2–3 contextual entries once Lab routes/capabilities exist.
11. **Acceptance criteria (future):** Entry appears only when Lab capability is enabled and the user holds the relevant activity/role; launching from a product/professional context pre-fills authorised data without re-upload; identifiers/intent only in URL, server resolves and authorises; denied-path tests; no changes to existing activity flows; Lab outputs labelled/provenance and not admissible as verification/dispute evidence.
12. **Related documentation/issues:** Specialist reports 30 Dec 2026 (UI/UX, architecture, business-domain); proposal §3.2/§5/§9/§18; FAR-01, FAR-20, FAR-03.

## Highest-priority dependencies (for planning)

1. **FAR-20 module access/capability model** and **AI scope approval** (`ARCHITECTURE.md §16.4 #20`) — unblock everything.
2. **FAR-13 consent/data-processing/retention** + **FAR-22 retention/residency** — prerequisites for storing/transmitting any AI/creative/social data.
3. **FAR-06 AI provider abstraction & governance** + **FAR-05 shared AI foundation** — prerequisites for any live AI capability, including Lab generation, Grow research and ÌMỌ̀.
4. **FAR-09 creative assets/brand kits**, **FAR-17 rendering/export**, **FAR-07 cross-module contracts** — prerequisites for Hivorr Lab quality and cross-module workflows.
5. **FAR-03 Module Hub registry** (depends on FAR-20) — needed to expose Lab/Grow without a second dashboard.
6. **FAR-14 cost/quotas** + **FAR-18 observability/safety** — needed before any paid or externally visible AI feature.

## Maintenance rules

- Status changes require founder approval and a dated entry in the change log below.
- Do not mark an item `Approved for planning` or later merely because it appears in a directive; record the approving decision reference.
- Keep the companion proposal as detailed architecture; this register is the persistent status index.
- Revalidate implementation-status statements when an item is next activated, against the repository at that time.

## Change log

| Date | Change | Authority |
|---|---|---|
| 30 December 2026 | Register created with FAR-01 to FAR-22 from the Master Strategic Architecture & Future Development Directive | Planning assignment only; no implementation authorised |
| 30 December 2026 | FAR-03 updated: founder direction that the Central Module Hub is delivered by updating the existing `activity-switcher` (no new dashboard). Documentation recorded only; implementation not authorised. | Founder direction, 30 December 2026 |
| 30 December 2026 | FAR-03 UI slice implemented in isolated worktree `C:\Project\Hivorr-worktrees\feat-module-hub` (branch `feature/module-hub-activity-switcher`): flag-gated Hivorr modules section for Lab/Grow with truthful Coming soon cards; backend registry/eligibility and routes remain outstanding. | Founder authorisation of UI slice, 30 December 2026 |
| 30 December 2026 | Founder raised positioning concern that permanent Lab/Grow cards in the hub make Hivorr look like a design-studio app; UI/UX, architecture and business-domain specialists reviewed and recommended contextual, task-moment entry for Lab instead of peer hub cards. Added FAR-23 (contextual entry points). No code changed pending founder decision. | Founder concern; specialist reports 30 December 2026 |
| 30 December 2026 | Founder chose Option A for FAR-03: remove Lab/Grow cards from the Hub now, restore the six-activity hub and original Explore copy; no dead controls or unapproved positioning. Contextual Lab entries (FAR-23) and Hub module cards deferred to Phase 2 after FAR-20. Implementation slice in `feat-module-hub` reverted clean. | Founder decision 30 December 2026 |
| 30 December 2026 | Founder approved for planning: FAR-20 module-capability model (top-level capabilities, `hivorr.com` routes); FAR-01 Lab-first MVP scope (flyers/graphics + PDF/documents + product-to-creative; video/audio deferred); first bounded AI surface (Lab text/image generation; live provider still requires separate approval); FAR-05 minimum shared-foundation slice; FAR-06 provider-neutral architecture. Provider selection/data-processing/residency/retention remain OPEN. Phase 1 task package drafted in `documents/Engineering-Execution/Platform-Architecture/Phase-1-Foundations-Work-Package.md`. | Founder approval, 30 December 2026 |
| 30 December 2026 | Correction: the earlier suggestion to allocate the Phase 1 foundations as "EP-05" conflicted with approved `ENGINEERING_EXECUTION_STRUCTURE.md` v2.0 (EP-05 Logistics & Delivery Network; EP-06 AI [RESERVED]; EP-07 Platform Ecosystem [CONDITIONAL]; EP-08 Global Scale [CONDITIONAL]). Documents corrected: governed vehicle/identifier must be decided via EES §8.1 or approved EES amendment; no new EP number is claimed. | Repository governance correction |
| 30 December 2026 | Founder approved **Amendment A — EES v2.1**: `FND-<nnn>` Shared Foundations cross-phase workstream with founder-approved entry record and own authorising gate; EP-06 `[RESERVED]` boundary for fail-closed AI seam; retrospective recognition of CP/HSI/EP-UPD; EP-00–EP-04 statuses reconciled with G5 records. Created `Platform-Architecture/Shared-Foundations/SHARED-FOUNDATIONS-ENTRY-RECORD.md` and `SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md` (FND-001–FND-004 proposed). No implementation authorised yet; Amendment B (EP-09 Lab / EP-10 Grow) still required before Lab implementation. | Founder approval, 30 December 2026 |
| 30 December 2026 | Founder approved **Amendment B — EES v2.2**: adds **EP-09 Hivorr Lab** (`Not started`) and **EP-10 Hivorr Grow** (`Conditional`) as module-capability phases depending on EP-01–EP-04 (EP-10 on EP-09), not EP-05–EP-08; ordering clause and EP-06 live-AI boundary recorded. Accompanying ARCHITECTURE §9.2/§16.4 #20 and permission-matrix amendments drafted in `Platform-Architecture/Amendment-B-Accompanying-Context-Amendments.md` and remain pending founder/architect approval before EP-09 implementation. | Founder approval, 30 December 2026 |
