# Hivorr Master Strategic Architecture Proposal

| Field | Value |
|---|---|
| **Status** | DRAFT FOR FOUNDER REVIEW — planning and documentation only |
| **Prepared** | 30 December 2026 |
| **Authority** | Master Strategic Architecture & Future Development Directive |
| **Implementation status** | NOT AUTHORISED. No production code, schema, configuration, provider, deployment or permission was changed by this assignment. |
| **Companion register** | `documents/Engineering-Execution/Platform-Architecture/Strategic-Development-Register.md` |
| **Evidence base** | Repository inspection on 30 December 2026 (`server/src`, `src/features`, `apps/`, `packages/`, `supabase/migrations`, `openapi/openapi.json`, `documents/`); working tree also contains uncommitted HSI Phase 4 changes on branch `feat/hsi-phase-4-ogbon-investigation-foundation` |

> This document records **verified repository facts**, **documented-but-not-built intentions**, and **proposals**. Nothing in §3–§18 is an approved requirement. Label key:
> **[VERIFIED]** observed in the repository; **[DOCUMENTED]** in an approved/working document but not verified as implemented; **[PROPOSED]** recommendation in this proposal; **[OPEN]** requires founder decision.

---

## 1. Existing Ecosystem Assessment

### 1.1 What exists today

Hivorr is no longer only the Figma prototype. The repository now contains a working modular-monolith backend, database migrations, four frontend deployments, a worker/outbox runtime, and operational CI/release/security governance.

**Verified implemented or substantially implemented**

| Area | Evidence | Classification |
|---|---|---|
| Identity, sessions, MFA, recovery, devices, staff invites | `server/src/modules/identity` (~182 TS files across modules), `/v1/auth/*` in `openapi/openapi.json` | Fully implemented (backend) |
| Unified account, activity activation state machine, capability computation | `/v1/activities`, `/v1/activities/{id}/activate|deactivate`, matrix §9.3 | Fully implemented |
| Profiles, verification cases, KYC tiers, business profile | `server/src/modules/profile`, control verification endpoints | Fully implemented |
| Local Market (stores, catalogue, cart, checkout, orders, fulfilment, invoices, inventory, seller analytics, dispatch helpers) | `server/src/modules/market`, `src/features/market` | Fully implemented (browse→order→fulfil); taxonomy depth may remain partial |
| Professional Services (jobs, applications, engagements, milestones, escrow, disputes, portfolio, reviews, contracts) | `server/src/modules/services`, `src/features/services` | Fully implemented |
| Errands (request, review, funding, matching, lifecycle, ratings) | `server/src/modules/errands`, `src/features/errands` | Fully implemented |
| Logistics (dispatch pool, assignments, tracking, proof of delivery, earnings) | `server/src/modules/logistics`, `src/features/logistics` | Fully implemented; geo-radius/multi-stop geometry partially (Mapbox adapter seam exists) |
| Finance (wallet, ledger, escrow, payouts, limits, fees, refunds, split settlement, reconciliation) | `server/src/modules/finance`, `src/features/finance` | Implemented backend + wallet screen; VFD adapter seam exists (production reliance per BD-D11 conditions) |
| Messaging & notifications | `server/src/modules/messaging`, commerce contexts | Implemented |
| Administration & governance (cases, evidence, approvals, staff, roles, partners, denials, disputes, configuration) | `server/src/modules/admin`, `apps/control` | Partially implemented frontend (Overview, Payments, Taxonomy, Staff, Engineering Update, Verification detail); backend broad |
| Shared platform (audit log, outbox, taxonomy, flags, geo, storage) | `server/src/modules/platform`, `/v1` platform endpoints | Implemented |
| Engineering Update Management | `server/src/modules/engineering`, EP-UPD-001..007 | Implemented (staging operational; production activation separately authorised) |
| Hivorr Security Intelligence Phases 2–4 | `server/src/modules/security`, `supabase/migrations/2026122900*`, `20261230000100_security_add_investigation_foundation.sql` | Partially implemented (deterministic telemetry/evidence/rules/ỌGBỌ́N investigation registration; no AI provider, UI, ORACLE or enforcement adapters) |
| Staff portal | `apps/staff` | Minimal/partial |
| Partner portal | `apps/partner` | Minimal/partial (no activity capabilities per architecture) |
| Control portal | `apps/control` | Partially implemented |
| Main app (`src/`) | Slice feature screens for all six activities, profile, activity switcher, verification, wallet | Substantially implemented frontend over API; runs as Vite slice alongside legacy prototype (`App.tsx`) |
| Worker | Outbox, evidence scan, reconciliation, engineering jobs | Implemented |

**Verified absent / placeholder**

| Capability | Status |
|---|---|
| Any live AI model/provider call | **Absent.** Only fail-closed seam `server/src/integrations/ai/index.ts` (`UnconfiguredAiProvider`), no SDK, credential, endpoint, prompt runtime, model routing or agent orchestration. |
| ÌMỌ̀ | **Frontend placeholder only.** `AI_CONCIERGE_NAME = "Ìmọ̀"` in `src/features/profile/activity-switcher.tsx`; input shows "not available yet", voice disabled, "Coming soon" pill; no backend. Canonical name `ÌMỌ̀` (id `imo`) recorded in HSI identity registry, existing UI string left unchanged per registry instruction. |
| ỌGBỌ́N | **Deterministic foundation only** (HSI Phase 4): `security.investigation_runs` with `agentIdentity: "ogbon"`, `provider_state = not_configured`, immutable validated reports, read-only `OGBON_TOOL_POLICY`. Not a live AI investigator. |
| ÒYE | **Not present** in code/schema/runtime. |
| ORACLE | **Security reporting not present.** Existing founder Telegram bot serves Engineering Update Management alerts only (staging). |
| Hivorr Lab | **No implementation and no repository documentation found.** |
| Hivorr Grow | **No implementation and no repository documentation found.** No existing "Grow" concept was discovered in documents or code. |
| Central Module Hub (as a named product surface) | **Not present as such.** The existing `ActivitySwitcher` screen is the de-facto post-login hub for the six activities and the ÌMỌ̀ placeholder card. It is an activity chooser, not a module hub; Lab/Grow/other environments have no destination. |
| Cross-module creative/business-intelligence services | Absent. Existing cross-module mechanisms are in-process service calls, outbox events and read models only. |
| Social media integrations / marketing distribution | Absent. |
| Creative asset store, template catalogue, document/PDF/video pipelines | Absent. Existing private R2 object storage + ClamAV scanner is reusable infrastructure. |
| Strategic architecture register | **No equivalent existed** for future modules/ecosystem strategy. Existing planning artefacts are phase-scoped (`Engineering-Phase-Plan`, `Task-Implementation`, `Business-Roadmap`, Control Portal plan, HSI assessment, G4 remediation register, review registers). See §17. |

### 1.2 Classification summary

1. **Fully implemented:** identity/auth, capabilities, six-activity backends, finance ledger/escrow, messaging, platform, engineering update management (staging), CI/release/security governance.
2. **Partially implemented:** admin/control portal frontend, staff portal, partner portal, HSI (Phases 2–4 foundation), geo/dispatch geometry, production activation of several integrations.
3. **Frontend only:** ÌMỌ̀ placeholder card; some screen areas backed by optimistic/local state where noted in code; legacy prototype `App.tsx` remains visual authority.
4. **Backend only:** broad admin/control endpoint surface without complete control UI; partner backend with minimal partner UI.
5. **Documented but not implemented:** vision items (full five-level taxonomy, restaurant dining coordination, geo-radius broadcast/multi-stop, future service verticals), HSI Phases 5+, ORACLE security reporting, AI scope (still `[OPEN]` in `ARCHITECTURE.md §16.4 #20` and `VISION.md §10 Q8`).
6. **Planned but not started:** HSI later phases; production activation of certain workflows; roadmap stages not yet complete per architecture §17 (document last updated 7 Nov 2026 — implementation has advanced beyond some statements; treat §17 current-position paragraph as dated).
7. **Missing / requiring architectural review:** Hivorr Lab, Hivorr Grow, Module Hub, shared AI intelligence foundation/orchestration, AI provider abstraction beyond the single fail-closed seam, AI governance/consent/cost controls, creative asset management, business-intelligence data products, social channel integrations, cross-module creative workflow contracts.

### 1.3 Existing architectural constraints that bind every proposal

- **Modular monolith, one API, one identity, one PostgreSQL per environment** (`ARCHITECTURE.md` §1, §3.3). New modules follow schema-per-module, service-contract communication, no cross-module table reads (§9.2–§9.3).
- **Deterministic core supremacy** (`AGENTS.md` Rule 1, Rule 4): AI assists with conversation and drafting; engines make ranking, routing, financial and authorisation decisions. AI never decides rankings or financial splits.
- **No new subdomain without founder approval** (§4.7 #8). Any Lab/Grow surface must initially live under `hivorr.com` route families unless the founder approves a host revision.
- **No second dashboard duplicating existing functionality** (this directive §6).
- **One identity and capability model**: new environments are capabilities/routes on the same account, never new accounts or auth systems.
- **Approved AI scope is still `[OPEN]`** (`ARCHITECTURE.md §16.4 #20`; `VISION.md §10 Q8`). The HSI AI seam is fail-closed and only for investigation.
- **Database/RLS/migration rules** (`Database-Migration-and-Supabase-Data-API-Rules.md`) and audit-readiness/OWASP standards apply to any future implementation.
- **Sequential phase execution protocol v1.1** governs implementation once authorised.

---

## 2. Existing Module Inventory

### 2.1 Conceptual separation (per directive §6)

| Layer | Existing items |
|---|---|
| **User activities** | Buy (`market.buy`), Hire (`services.hire`), Errand (`errands.request`), Sell (`market.sell`), Offer services (`services.offer`), Provide logistics (`logistics.provide`). Six, verified in activity switcher and activity registry. |
| **Software modules (backend schemas)** | `identity`, `profile`, `market`, `services`, `errands`, `logistics`, `finance`, `messaging`, `admin`, `platform`, `engineering`, `security`. Proposed future modules: `ai` (or shared AI services inside `platform`), `lab`, `grow` (module boundaries to be confirmed — see §3–§5). |
| **Dedicated dashboards / shells** | Local Market, Client, Errand requester, Seller, Professional, Logistics provider (two shell families: `MarketShell` and `Sidebar`/`TopBar`); Control portal; Staff portal; Partner portal. |
| **Shared services** | Identity/session/capability engine, audit log, outbox/worker queue, notifications, messaging, wallet/ledger/escrow, storage (R2 + scanner), taxonomy, feature flags, search, geo, configuration contract. |
| **AI assistants / agents** | ÌMỌ̀ (placeholder), ỌGBỌ́N (deterministic foundation), ÒYE (absent), ORACLE (engineering alert bot only; security reporting absent). |
| **Third-party integrations** | VFD payments adapter, Paystack adapter (legacy/secondary), Mapbox geo, Termii/SMS, transactional email, Cloudflare R2, ClamAV scanner, GitHub REST (read-only release evidence), Telegram Bot API (founder engineering alerts), Cloudflare edge/Access. No AI provider integrated. |

### 2.2 Naming caution

The "six major user activities" are **not six software modules**. They map onto six backend module responsibilities (market serves two activities, services serves two, errands one, logistics one) plus shared modules. Conversely Lab and Grow would be **software modules/environments** that are not Explore/Earn activities in the approved six-activity sense until the founder decides how they appear in the activity/capability model. This must be settled before implementation (see §18 decisions).

---

## 3. Hivorr Lab Architecture (Proposed)

**Positioning:** AI-Powered Creative & Productivity Studio; standalone top-level module with its own workspace. Creates, designs, generates, edits and produces assets.

### 3.1 Proposed architectural shape

- New backend module `lab` (own schema `lab`), registered in the module table, calling Identity/Profile/Files/Finance/AI orchestration through public service contracts only.
- Route family under `hivorr.com` (e.g. `/lab/*`), gated by a new capability namespace `lab.*` (e.g. `lab.project.read/write`, `lab.asset.publish`, `lab.template.manage`). Whether `lab` is an "activity" row in the activity registry or a separate top-level environment capability is **[OPEN]** — recommendation: model it as a **top-level module access capability**, not as a seventh Explore/Earn activity, to preserve the approved six-activity model; founder decision required.
- No new account, auth system, wallet or storage provider. Reuse:
  - R2 private object storage + ClamAV scanner + signed URL patterns (`platform` storage adapter).
  - `platform.audit_log`, outbox events, job leases/worker runtime for long-running generation jobs.
  - `finance` ledger for any paid credits/subscription if monetised (no new wallet).
  - `identity` capability engine and consent records (proposed `platform` consent store if none exists — verify before build).
- **Provider-extensible generation layer**: Lab never calls a provider directly. It submits typed generation requests to the shared AI Integration/Orchestration layer (§6), which routes to an approved provider adapter (image, video, TTS/audio, LLM/document, layout/rendering). Provider substitution, fallback, quotas and data-processing classification live centrally, not in Lab.
- **Professional-quality output pipeline** (deterministic + AI):
  1. Brief/intake (from user, or from an authorised Hivorr source such as a Seller product/store record or Professional profile via a cross-module contract).
  2. Brand kit capture (colours, fonts, logo, tone) stored per account/business with ownership and reuse permissions.
  3. Template system: versioned, typed parameterised templates (typography scale, layout grid, safe areas, output formats) — deterministic rendering engine for compositing and export; AI fills content/imagery, deterministic renderer guarantees layout quality and resolution.
  4. Generation jobs: async queue-backed, idempotent, progress states, retries, cost meter per job.
  5. Human review/approval state machine on every asset before publish/export.
  6. Export service: PDF, PNG/JPG (print/HD resolution), SVG, MP4/WebM, PPTX/DOCX where feasible; editable project persisted so users can re-edit prompt/parameters/layers.
  7. Asset library with versioning, tags, provenance (which model/provider/job produced it), licence/usage metadata and permission-scoped sharing to other modules.
- **Reusable templates and brand consistency**: template catalogue owned by Lab (system templates + account-saved templates), admin-managed via Control portal capability, not hardcoded in UI.
- **Extensibility**: provider capability matrix (text, image edit, video, audio, document) as configuration, not code branches; an adapter interface per modality. Model/provider selection, data processing, residency, retention and commercial terms remain founder-approved (`[OPEN]`, mirrors HSI provider decision).

### 3.2 Integration contracts (proposed, no direct coupling)

| Producer | Contract | Consumer | Authorisation |
|---|---|---|---|
| `market` | `ProductCreativeContext` read contract: product name, description, images, price, store brand kit (owner-approved fields) | Lab | User-initiated; account must own store; capability `lab.project.create`; explicit scope grant |
| `profile`/`services` | `ProfessionalPortfolioContext`: service listings, portfolio items, verified badge, brand info | Lab | Professional owns profile |
| `lab` | `CreativeAssetRef` + `asset.published` outbox event (asset id, owner, format, version, permission scope) | Grow, Market, Services, Messaging | Per-asset sharing permission; no implicit global access |
| `grow` | `CampaignCreativeRequest` (brief, dimensions, platform, product refs) | Lab | Authorised campaign owner; cross-module consent |
| `lab` | Billing usage events | `finance` | If paid; cost metering |
| `platform` | BrandKit records (owned by account/business) | Lab, Grow, Seller storefront | Owner-managed permissions |

### 3.3 Quality and safety requirements

- Output must not look like generic AI: deterministic template/layout constraints, typography rules, brand palette enforcement, resolution floors, export checks; human approval before external use.
- Content provenance/watermark metadata as appropriate; moderation/abuse checks on prompts and generated outputs (reuse scanner/moderation patterns); provider ToS and data-handling review; no upload of sensitive personal data to unapproved providers.
- Quotas, per-account cost budgets, rate limits and job cancellation; failed provider calls fail gracefully and never charge twice (idempotency).

---

## 4. Hivorr Grow Architecture (Proposed)

**Positioning:** AI-Powered Business Growth & Intelligence Environment. Researches, analyses, plans, recommends, manages campaigns, measures performance. **Does not create/design/generate creative assets** — it requests them from Lab.

### 4.1 Existing concept check

**[VERIFIED]** No Hivorr Grow concept exists in the repository (`documents/`, `server/`, `src/`, `apps/`). It is a new proposal, not an extension of an existing module.

### 4.2 Proposed architectural shape

- Backend module `grow` (schema `grow`), capability namespace `grow.*`, route family `/grow/*` under `hivorr.com`; access capability separate from the six activities (same `[OPEN]` question as Lab; recommendation: top-level module capability). Eligibility likely tied to verified business/seller/professional profile, with read access only to the account's own business data and the ability for ordinary accounts to use research/planning features if founder approves — **[OPEN]**.
- Core subdomains:
  1. **Business profile & context** — references `profile.businesses`, seller stores, professional listings (via contracts), user-supplied facts, historical in-account orders/enquiries/analytics (aggregate/read contract from `market` analytics and `services` analytics, never direct table reads).
  2. **Research workspace** — market/competitor research jobs with cited sources, timestamped snapshots, source reliability notes; web retrieval through an approved external adapter with data-egress classification. Research outputs are drafts requiring human validation (not presented as fact).
  3. **Intelligence & insights** — structured reports, opportunity discovery, SWOT/trend summaries, performance analysis over owned data; generated via AI orchestration with RAG over authorised account context only (no cross-tenant data leakage).
  4. **Planning & campaigns** — campaign plan objects (objective, audience, channels, budget, schedule, KPIs, approval state); a campaign can issue `CampaignCreativeRequest` to Lab and receive `CreativeAssetRef` back.
  5. **Distribution** — social account connections with explicit per-account user OAuth authorisation, token vaulting (encrypted, never logged), scheduled publishing jobs through worker, platform-specific adapters, revocation and consent records. No posting without recorded user approval.
  6. **Measurement** — performance ingestion from connected channels + Hivorr internal analytics; recommendations loop.
- **Boundary with Lab:** Grow stores plans, research and campaign state; it never implements rich creative rendering/editing. Lab stores creative projects/assets; it never owns campaign distribution or market research. Shared brand kit lives in `platform` (or a shared brand service) so both reference the same source.
- Shared AI services used: orchestration, retrieval/memory scoped per account, provider management, cost metering, approvals, audit.

### 4.3 Security & compliance considerations

- OAuth tokens for social platforms are high-sensitivity secrets: encrypted at rest, environment-isolated, least-scope, revocable, audited; never exposed to clients or AI prompts.
- Third-party data egress (research queries, account analytics to AI providers) requires provider data-processing record, minimisation and user consent/notice review.
- Recommendations are advisory; financial/pricing/marketplace decisions remain deterministic platform engines; Grow must not manipulate rankings/self-dealing.

---

## 5. Central Module Hub Architecture (Proposed)

### 5.1 Existing starting point

**[VERIFIED]** `src/features/profile/activity-switcher.tsx` is the current post-login chooser: greeting header, ÌMỌ̀ placeholder card with disabled voice and "Coming soon", six activity cards grouped "Explore with Hivorr" / "Earn with Hivorr", activation-on-click for inactive activities, loading/error/denial states. Route wiring exists in the main app slice. This is already an extended activity hub; it must not be duplicated.

### 5.2 Least-disruptive proposal

> **Founder direction — 30 December 2026:** the Central Module Hub is to be delivered by **updating the existing `activity-switcher`** (`src/features/profile/activity-switcher.tsx`), not by building a new surface. This confirms the recommendation below. Implementation remains **not authorised** pending the separate approval process; this direction is recorded for planning only.

- **Evolve the existing ActivitySwitcher into the Central Module Hub** rather than adding a new dashboard. Preserve its visual language (prototype tokens, cards, responsive grid), existing greeting, notification/profile header, and six activity cards with their current behaviour/accents.
- Introduce a backend **module registry** (configuration/data, e.g. in `platform` or a small module descriptor table) describing available top-level environments: id, display name, description, icon, accent token, route base, required capability/eligibility expression, availability state (`available`, `coming_soon`, `hidden`), ordering, and flag. Existing six activities register as activity-backed destinations; Lab and Grow register as module destinations when released. Feature flags keep unreleased modules hidden.
- Hub cards open the appropriate environment:
  - Explore/Earn cards → existing activity dashboards (unchanged).
  - Lab / Grow cards → their route families, gated server-side by capability and eligibility; if not activated, show activation/eligibility guidance rather than dead ends.
  - Admin/Control/Staff/Partner are **never** shown in the user hub (privileged portals remain separate hosts/audiences).
- Contextual navigation: shells add a link back to the hub and a compact module switcher later; the hub remains the canonical chooser. Recently-used modules may be stored as a user preference (proposed `platform` or identity preference field) — optional, behind decision.
- **AI-assisted navigation slot:** the existing ÌMỌ̀ card is the forward-compatible entry point for natural-language/voice-driven module routing (§9). Keep it disabled/truthful until the assistant runtime exists; do not wire fake behaviour.
- Mobile: existing responsive card grid already collapses to two columns; hub is mobile-first compatible. No new breakpoint/grid system (`AGENTS.md` §2.9).
- Eligibility/permissions: cards render only what the account may access; server enforces every destination independently; hub visibility is not authorisation.

### 5.3 What not to do

- Do not create a second home dashboard alongside existing shells.
- Do not rename or reorganise the six activity shells.
- Do not expose Lab/Grow as activities in the approved six-activity registration until decided (§18 #1).
- Do not put AI agent identities (Ọgbọ́n/Òye) in the user hub.

---

## 6. Shared AI Intelligence Architecture (Proposed)

### 6.1 Required layer separation

| Concept | Definition | Present today |
|---|---|---|
| **AI Provider** | External/internal supplier of model capability (text, image, video, audio, document) reached only through an adapter. | None integrated. HSI seam `server/src/integrations/ai` only, fail-closed. |
| **AI Integration Module** | Provider-neutral integration layer: config, secure credentials, request/response schema validation, model routing/fallback, timeouts/retries, usage/cost metering, logging redaction, data-classification enforcement, provider substitution. | Only minimal `AiProvider` interface + `UnconfiguredAiProvider` for investigation; not general. |
| **AI Agent** | Registered operational identity with defined purpose, instructions, permissions/tool policy, input/output contracts, workflow, audit. Examples: ÌMỌ̀, ỌGBỌ́N, ÒYE. | Registry documented (HSI identity registry); runtime absent except deterministic ỌGBỌ́N run/report tables. |
| **AI Module** | User-facing software environment (e.g. Lab, Grow) or assistant surface where users do activities. | None AI-native. |
| **AI Integrations** | Connections to external services (AI providers, social platforms, research/search APIs). | No AI provider connection. |
| **Orchestration** | Infrastructure coordinating assistants, agents, providers, tools, workflows, approvals. | Absent for product runtime; HSI proposal documented only. |

### 6.2 Proposed shared foundation (reusable, not a new monolith)

Evaluate building the shared intelligence foundation once, reusable by ÌMỌ̀, Lab, Grow and HSI, ideally as a dedicated module (e.g. `ai` or platform-hosted shared services) with these components:

1. **Agent registry** — canonical identities (imo, ogbon, oye, future agents), instructions/policy versions, capability/tool allowlists, model policy, data-classification ceilings, enabled environments. Reuse HSI identity registry as seed data, not a second registry.
2. **Provider management & adapter registry** — typed capability interfaces per modality (`text.generate`, `image.generate/edit`, `video.generate`, `audio.speech`, `document.generate`, `embedding`), provider config per environment, health, fail-closed defaults, substitution and fallback policy.
3. **Orchestration & workflow** — deterministic state machines for multi-step tasks: plan → validate → call provider/tool → validate output → approval → execute. Tools are server-side allowlisted capabilities called with the user's actual session/capability context; the model never receives raw DB access, credentials or unrestricted tool access.
4. **Permissions & tool access** — every AI action is bounded by the requesting user's capabilities + explicit tool policy + data-classification rules; AI cannot self-grant permissions, bypass payments/escrow, or call admin/control capabilities. Deny paths tested.
5. **Shared authorised context** — context assembly from approved module contracts only (user profile facts, owned business/product data, permissions-scoped retrieval); per-tenant isolation; minimisation before provider egress.
6. **Memory & retrieval** — conversation/session state, user-visible history, scoped vector/keyword retrieval over authorised documents/assets; retention and deletion policy `[OPEN]` (aligns with standards retention decisions).
7. **Human approval workflows** — reuse existing `admin.approvals` spine where appropriate or a typed `ai` approval record for sensitive actions (publishing campaign, sending external message, spending credits, changing business data). No external side effect without recorded approval where policy requires.
8. **Audit trail** — every agent run, tool call, provider request metadata, output validation result, approval and cost recorded in append-only audit; prompt/response content retention minimised/classified.
9. **Monitoring & observability** — latency, error rates, provider health, token/credit usage, anomaly detection; no PII in logs.
10. **Cost & usage management** — per-account, per-module, per-agent quotas and budgets; metering events; hard stops; billing integration if monetised.
11. **Failure handling** — timeouts, bounded retries/backoff, idempotency, circuit breakers, graceful degradation to deterministic UI/workflows; core marketplace/finance/security controls never depend on AI availability.
12. **Security boundaries** — prompt-injection defences (treat retrieved/user content as untrusted), output validation before any tool/action (same deterministic validation as HSI reports), secret isolation, environment separation, data-processing allowlist per provider and classification.

### 6.3 Architecture principles

- Deterministic core supremacy: AI drafts, explains, plans, proposes; engines decide ranking, pricing, escrow, authorisation; humans approve sensitive actions.
- Start narrow: implement only the seams needed for the first approved use case (e.g. ÌMỌ̀ assisted navigation or Lab text/image generation), but design the provider abstraction and registry so later agents/modules do not rebuild infrastructure.
- One provider abstraction — do not let Lab/Grow/ÌMỌ̀ each integrate providers independently.
- No AI provider may access Hivorr databases/internal services directly; all egress is adapter-mediated with bounded payloads.

---

## 7. AI Provider and Agent Responsibilities (Proposed)

| Layer | Owns | Does not own |
|---|---|---|
| Provider adapter | Protocol translation, model invocation, response parsing, provider-specific safety flags | Business rules, permissions, user data access |
| AI Integration Module | Routing, fallback, quotas, cost, validation, data-egress allowlist, observability | Agent identity, workflow decisions, approvals |
| Orchestration | Workflow state, tool invocation sequencing, retries, escalation to human | Model internals, authorisation decisions (delegated to capability engine) |
| Agent identity (e.g. ÌMỌ̀) | Purpose, instructions/policy, permitted tools, input/output contract, audit identity | Provider credentials, direct DB access, authority bypass |
| Module (Lab/Grow) | Domain objects (projects, templates, campaigns), UI, module rules | Provider selection credentials, agent policy ownership |
| Deterministic engines | AuthZ, ranking, pricing, escrow, ledger, verification, fraud rules | Natural-language generation |

**Agent expansion caution:** do not create a new agent for every AI feature. Use an existing agent identity (or a module-scoped tool workflow) when a capability is deterministic or a simple tool call. Add a new registered agent only when it needs a distinct responsibility, permission boundary and audit identity.

---

## 8. ÌMỌ̀, ỌGBỌ́N and ÒYE Integration Assessment

| Identity | Verified status | Proposed responsibility in this architecture | Integration constraints |
|---|---|---|---|
| **ÌMỌ̀** (`imo`) | Frontend placeholder only in `activity-switcher.tsx` (`"Ìmọ̀"` string; coming soon; no backend). | General user-facing assistant/coordinator: help navigate Hub/modules, explain services, guide workflows, draft where permitted, initiate authorised cross-module actions with confirmation. | Only via shared AI orchestration + provider module; user-authorised context only; no admin/security/other-account access; no financial actions without deterministic payment auth; name reconciliation (`ÌMỌ̀` canonical vs UI `Ìmọ̀`) and voice enablement require founder approval. |
| **ỌGBỌ́N** (`ogbon`) | Deterministic HSI Phase 4 foundation: investigation runs/reports, provider state `not_configured`, read-only tool policy, no live AI call. | Security investigation agent for HSI; keep separate from user-facing assistant. | Must remain evidence-bound, read-only tools, report validation unchanged; live provider requires separate provider migration/approval; no production/containment authority; not accessible to ordinary users. |
| **ÒYE** (`oye`) | Absent in code/schema. | Independent security reviewer of ỌGBỌ́N reports; read-only original evidence; ACCEPTED/NEEDS REVISION/REJECTED. | Separate identity/instructions/access/records; no self-approval; bounded revision cycles; HSI workflow only. |
| **ORACLE** (`oracle`) | Engineering Telegram alerts only (staging); security reporting absent. | Deterministic founder notification identity for HSI; reuse existing founder bot per environment. | Not an AI agent; notification only from validated workflow; no duplicate bot without approval. |

**Do not duplicate or recreate:** the AI Integration seam already exists at `server/src/integrations/ai` (extend/move behind shared foundation deliberately, preserving HSI fail-closed semantics and tests); HSI investigation tables and tool policy already exist; the founder Telegram bot already exists; the identity registry already defines names/IDs; the approval spine exists in `admin`.

---

## 9. Cross-Module Integration Diagram (Existing vs Proposed)

```mermaid
flowchart LR
  subgraph CLIENT["Client bundles (existing)"]
    MAIN["hivorr.com main app\n6 activities + hub"]
    CONTROL["control.hivorr.com"]
    STAFF["staff.hivorr.com"]
    PARTNER["partner.hivorr.com"]
  end

  subgraph EXISTING["Existing backend modules (modular monolith)"]
    ID["identity / capability engine"]
    PROF["profile / verification"]
    MARKET["market"]
    SVC["services"]
    ERR["errands"]
    LOG["logistics"]
    FIN["finance / ledger / escrow"]
    MSG["messaging / notifications"]
    ADMIN["admin / approvals / governance"]
    PLAT["platform: audit, outbox, taxonomy, storage, flags"]
    ENG["engineering"]
    SEC["security (HSI deterministic foundation)"]
    WORKER["worker + outbox"]
  end

  subgraph PROPOSED["Proposed modules (NOT implemented)"]
    HUB["Module Hub registry"]
    LAB["lab (creates assets)"]
    GROW["grow (research/plan/campaigns)"]
    AIF["shared AI intelligence foundation\n(provider adapters, orchestration,\nagent registry, memory, cost, approvals)"]
    IMO["ÌMỌ̀ user assistant"]
    AGENTS["ỌGBỌ́N / ÒYE (HSI agents)"]
    BRAND["brand kit / creative asset service"]
    SOCIAL["approved external channels\n(social OAuth, research APIs)"]
    AIP["approved AI providers\n(text/image/video/audio)"]
  end

  MAIN --> ID & PROF & MARKET & SVC & ERR & LOG & FIN & MSG & PLAT
  CONTROL --> ADMIN
  STAFF --> ADMIN
  PARTNER --> ADMIN
  ADMIN --> FIN & PROF & PLAT
  MARKET & SVC & ERR & LOG --> FIN
  MARKET & SVC & ERR & LOG & FIN & ADMIN --> PLAT
  SEC --> PLAT
  SEC --> ADMIN
  WORKER --> PLAT & MSG & ENG & SEC
  MAIN -. proposed hub cards .-> HUB
  HUB -. reads .-> PLAT
  MAIN -. proposed routes .-> LAB & GROW
  LAB -. service contract .-> AIP
  GROW -. service contract .-> AIP
  IMO -. orchestrated calls .-> AIF
  AGENTS -. orchestrated calls .-> AIF
  AIF -. provider adapters .-> AIP
  LAB -. published CreativeAssetRef event .-> GROW
  GROW -. CampaignCreativeRequest .-> LAB
  LAB & GROW -. authorised context contracts .-> MARKET & SVC & PROF & BRAND
  GROW -. authorised integration .-> SOCIAL
  LAB & GROW & IMO --> ID
  LAB & GROW & IMO --> PLAT
  LAB --> FIN
  IMO --> MSG
  GROW --> WORKER
```

**Integration rules**

- Use existing mechanisms only: in-process public service interfaces for synchronous needs, outbox events for side effects, explicit read models for reporting (`ARCHITECTURE.md §9.3`). No direct cross-module tables, no new message bus/GraphQL/microservice at this stage.
- Define typed data contracts in `packages/shared` and generate API client/OpenAPI as today.
- Every cross-module read/write checks the caller's capability + ownership/consent; cross-account access denied by default.
- Brand kit and creative assets have explicit sharing scope (private account, business, published module), revocable.

---

## 10. User Navigation Diagram (Existing vs Proposed)

```mermaid
flowchart TD
  A["Sign in / Register\n(one identity)"] --> B{"Existing post-login:\nActivity Switcher / Hub"}
  B --> C["Explore with Hivorr\nBuy / Hire / Errand"]
  B --> D["Earn with Hivorr\nSell / Offer services / Logistics"]
  B --> E["ÌMỌ̀ card\nplaceholder → future AI navigation"]
  C --> F["Activity shells (existing)"]
  D --> F
  F --> G["Back to hub / activity switcher"]
  B -. proposed registered module cards .-> H["Hivorr Lab\n/lab workspace"]
  B -. proposed registered module cards .-> I["Hivorr Grow\n/grow workspace"]
  H --> J["Lab projects, templates, assets\n(own workspace navigation)"]
  I --> K["Grow research, campaigns, analytics\n(own workspace navigation)"]
  E -. future approved runtime .-> L["Natural-language / voice intent\n→ identifies capabilities"]
  L --> M["Guides to existing workflow\n(human confirmation, approvals, payment auth intact)"]
  M --> F
  M --> H
  M --> I
  N["Privileged portals\ncontrol / staff / partner"] -. separate hosts and sessions .-> O["Never in user hub"]
```

**Navigation principles:** one identity; hub lists only eligible/available modules; shells keep their own navigation sets and accents; hub discovery/recents optional and preference-scoped; future AI-first navigation is gradual and never bypasses approvals, payment authorisation or security controls (not implemented in this assignment).

---

## 11. Data Ownership and Permission Model (Proposed)

| Data/domain | Owner module | Access model |
|---|---|---|
| Existing account/identity/grants/sessions | `identity` | Self + capability engine; privileged via grants |
| Existing profiles/business/verification | `profile` | Owner account; verification staff scoped |
| Existing marketplace/services/errands/logistics/finance/messaging | respective modules | Existing capability + party rules unchanged |
| Module registry (Hub descriptors) | `platform` (proposed) | Public authenticated read of enabled modules; admin/control write |
| Brand kit | proposed shared `platform`/brand service | Owner account/business; explicit sharing to Lab/Grow modules |
| Lab projects/templates/jobs/exports/asset metadata | `lab` | Owner account/business; capability `lab.*`; shared assets via explicit scope; admin moderation scoped |
| Creative asset binary objects | existing R2 storage via `platform` storage adapter | Private default, signed short-lived URLs, scanner, provenance metadata; no public bucket |
| Grow business context, research jobs/reports, campaigns, social connections, performance data | `grow` | Owner business/account only; `grow.*` capabilities; social tokens encrypted, never rendered; staff/control oversight only via explicit scoped capability and audit |
| AI conversations/memory/retrieval index | shared AI foundation (proposed) | Owner scope; retention configurable; no cross-tenant retrieval; classified content; provider egress minimised |
| AI provider config/credentials | server-side config contract/secrets only | Never in client bundles, DB plaintext, logs or prompts |
| AI usage/cost/budget records | shared AI foundation + `finance` if billing | Owner visible; admin aggregate; audited |
| Agent runs/tool calls/approvals | shared AI foundation + `platform.audit_log` | Append-only audit; control read under capability |
| HSI security events/evidence/investigations/reports | `security` | Existing HSI capabilities unchanged; never exposed to user-facing AI |

**Permission rules for AI:** AI operates with the invoking user's effective capabilities minus explicit prohibitions; tool allowlists are server-side and deny by default; AI cannot grant permissions, read admin/control data, access another account's data, move money, or alter verification/dispute outcomes. Every AI-initiated external action requires human confirmation/approval where policy defines it; financial actions always require deterministic payment authentication.

**Consent:** third-party connections (social accounts, research providers, AI processing of user content) require explicit recorded consent with purpose, scope, revocation and audit; data-processing classification and retention remain `[OPEN]` decisions.

---

## 12. Shared Infrastructure Requirements (Proposed)

| Requirement | Reuse existing | New/proposed (not built) |
|---|---|---|
| Identity/auth/sessions/capabilities | `identity` completely | New capability prefixes (`lab.*`, `grow.*`, `ai.*`) registered centrally |
| Database/RLS/migrations | existing Supabase Postgres Position A, schema-per-module rules | New schemas `lab`, `grow`, `ai` (or platform hosting) with owner/worker/API roles, forced RLS pattern |
| Object storage & malware scan | R2 adapter + ClamAV worker + signed URLs | Asset metadata/provenance/versions, larger media handling, image/video processing pipeline |
| Queue/worker | Postgres queue + lease pattern + outbox | Generation jobs, scheduled social publishing, research crawls, usage aggregation |
| Approvals | `admin` approval spine | Typed approval branches for AI/campaign/creative publish if needed (migration + tests) |
| Audit/observability | `platform.audit_log`, logging redaction, existing monitoring | AI run/tool/provider observability, cost dashboards, latency/error metrics |
| Config/secrets | configuration contract, environment isolation | AI provider credentials per environment, OAuth client credentials, encryption/KMS for social connection grants |
| Rate limiting/abuse | existing API abuse controls | Per-account AI quotas, job concurrency limits, moderation hooks |
| Search/retrieval | existing search where suitable | Scoped vector/keyword retrieval + embedding storage for AI context/memory |
| Rendering/export | none | Deterministic template/layout renderer, PDF/image/video/audio encoders (heavily consider managed services behind adapters; dependency justification required) |
| External adapters | existing adapter pattern (VFD, Mapbox, Telegram, GitHub) | AI provider adapters, social platform OAuth/publish adapters, research/search API adapter |
| Billing for AI usage | `finance` ledger | Credit/usage accounting design if Lab/Grow monetised `[OPEN]` |
| Feature flags | `platform` flags | Kill switches for each AI capability/provider/module |

All infrastructure additions must follow dependency policy, OWASP baseline, database rules, audit-readiness R1–R5 classification and sequential execution protocol.

---

## 13. Security and Governance Assessment (Proposed)

**Assets at risk:** user accounts/sessions, personal and business data, financial ledger/escrow, verification evidence and KYC documents, private creative assets, brand kits, social platform OAuth tokens, AI provider credentials, AI memory/conversations, security evidence.

**New threat surface:**
- Prompt injection via user content, product descriptions, retrieved web research or documents causing unintended tool calls or data exfiltration.
- Over-broad context sent to external AI providers (personal/financial data leakage, cross-tenant mixing).
- Provider compromise/outages; unpredictable output quality; model hallucination presented as fact.
- Social publishing acting without human approval, or token leakage.
- Cost abuse / denial-of-wallet through unbounded generation.
- Creative outputs infringing rights or generating harmful content; asset sharing crossing account boundaries.
- New module privilege creep: Lab/Grow gaining admin/security or cross-account reach.
- Supply-chain risk from AI/media SDKs and rendering binaries.

**Required controls (proposed):**
- Server-side authZ on every endpoint/capability; hub visibility never authorisation; deny-path tests for each new capability.
- Deny-by-default agent tool policies; server-side tool execution with user context; no provider direct DB/network access to internal services.
- Deterministic output validation before any action or external publish; human approval gates.
- Data minimisation + classification on provider payloads; per-provider data-processing approval; environment isolation of credentials; secrets never logged/committed.
- Encrypted OAuth tokens with rotation/revocation; least scopes.
- Quotas/budgets/rate limits/circuit breakers; idempotency for billing.
- Moderation and provenance for generated assets; private-by-default storage with signed URLs and malware scanning.
- Append-only audit for AI runs, approvals, publishes, provider usage; control portal oversight surfaces capability-gated.
- Existing security controls preserved; no weakening for AI convenience; HSI stays isolated from product AI.
- Regulatory/legal classification (data protection, consumer protection, advertising standards, AI disclosure rules) recorded as R1–R5 and `[OPEN]` until counsel confirms — not invented here.

---

## 14. AI Cost and Scalability Assessment (Proposed)

**Cost characteristics:** generative media (image/video/audio) is materially more expensive per action than text; research and multi-step agents multiply provider calls; retries and high-resolution exports add cost. Without metering, a single account can generate unbounded cost.

**Proposed controls:**
- Central usage metering per provider/model/modality/action in the AI foundation; per-account and per-module budgets and quotas; hard caps; alerts.
- Job accounting: estimate cost before execution where feasible, record actual usage after; idempotent job keys prevent double charging; cancellation support.
- Model tiering/routing: cheaper models for classification/drafting, premium models for final quality; cache/template reuse; batch/async generation instead of synchronous.
- Clear commercial model decision `[OPEN]`: included allowance, credit packs billed through existing `finance` ledger, or subscription; no separate wallet system.
- Failure cost controls: timeouts, retry ceilings, fallback provider policy, dead-letter visibility.
- Scalability: all generation via queue-backed worker jobs (not request-blocking); horizontal worker scaling; isolate heavy media processing from transactional API; object storage/CDN for asset delivery; retrieval index scaling; database per-module growth managed under existing DB review/retention rules. Monitor cost per active business and gross margin per module (business metrics to be defined by founder).
- Availability: AI outages degrade AI features only; marketplace, wallet, errands, logistics, security controls continue deterministically.

---

## 15. Implementation Dependencies (Proposed)

1. **Founder approval of AI scope and ecosystem direction** (`ARCHITECTURE.md §16.4 #20`, `VISION.md Q8`, plus this proposal's §18 decisions) — blocks all AI-related implementation.
2. **Module access model decision** (Lab/Grow as top-level capabilities vs activities; host/route approach) — blocks Module Hub and module work.
3. **AI provider governance** — provider selection, data-processing/residency/retention, cost model, credential strategy (mirrors HSI provider decision) — blocks any live AI integration, Lab generation, Grow research.
4. **Shared AI foundation design/approval** — provider abstraction, orchestration, agent registry extension, approvals, audit, cost — blocks ÌMỌ̀ runtime, Lab/Grow AI features; can begin as architecture/task planning only after approval.
5. **Cross-module contracts** — brand kit, creative asset, campaign request, authorised context contracts — block integration workflows.
6. **Data retention/consent model** for AI memory, conversations, creative assets, social tokens (related to standards retention `[OPEN]`) — blocks production AI data storage.
7. **Module Hub registry + capability/eligibility model** — blocks exposing Lab/Grow cards cleanly.
8. **Rendering/export and media pipeline choice** — blocks professional-quality Lab output.
9. **Social platform integration approvals/apps/OAuth review** — blocks Grow distribution.
10. **Monetisation decision** for Lab/Grow/AI usage — blocks billing integration.
11. **Security review/threat model** for new trust boundaries (AI providers, social APIs, asset sharing) before any implementation.
12. **Existing open governance items** where touched: switcher form (`§16.4 #9`), terminology, retention, data residency, mobile.

---

## 16. Phased Development Roadmap (Proposed, subject to founder approval)

Adjustments vs directive suggestion: repository already completed substantial MVP foundations (EP-00..EP-04, engineering ops, HSI foundation), so Phase 0 is strategic/architecture discovery (this document) followed by decision closure; Phase 1 builds only narrow, approved shared seams.

| Phase | Content | Entry condition | Exit evidence |
|---|---|---|---|
| **Phase 0 — Discovery & Architecture** (this assignment) | Repository assessment, module inventory, proposal, strategic register. No code changes. | Directive issued | This proposal + register; founder review |
| **Phase 0.5 — Decision Closure** (proposed) | Founder decisions §18 (AI scope, module model, provider/data-processing, cost, naming). Convert approved items into phase/task plans under EES protocol. | Proposal reviewed | Recorded decisions; approved task packages only |
| **Phase 1 — Shared Foundations** | Module registry/Hub groundwork; shared AI foundation minimum slice (provider abstraction interface, config, audit, usage metering, approval hooks) — no user-facing AI yet; cross-module contract definitions in `packages/shared`; consent/retention model; security threat model. | Decisions closed; architecture/security review | Approved design + tests; deny-path tests; no live provider until separately approved |
| **Phase 2 — Module Architecture** | Module Hub evolution (registry-backed cards preserving six activities); Lab foundation (projects/templates/brand kit/asset library/export pipeline behind flags); Grow foundation (business context/research workspace/insights; no social posting yet). One authorised task at a time under protocol. | Phase 1 exit | Flag-gated module slices with tests/visual checks; no regression to existing activities |
| **Phase 3 — Integration** | Lab↔Market/Services context contracts (product→flyer, portfolio assets); Grow↔Lab campaign request/asset return; Hub module navigation/recents; approved AI provider adapter for Lab text/image; Grow research via approved adapter. | Phase 2 + provider approval | End-to-end authorised workflows; audit/consent/cost evidence; staging verification |
| **Phase 4 — AI Expansion** | ÌMỌ̀ operational assistant (assisted navigation/support/drafting) via orchestration; Grow campaign distribution with OAuth + approvals; additional approved AI-assisted workflows across onboarding/support/discovery/ops with human approval gates; evaluate specialist agents only where justified. | Phase 3 + AI runtime/security approvals | Capability-scoped AI runs audited; 50% AI-assisted metric baselines measured; no control bypass |
| **Phase 5 — Continuous Intelligence** | Contextual assistance, richer business intelligence, workflow automation, measurement and recommendation loops, additional provider substitution/optimisation, cost/quality tuning. | Phase 4 | Ongoing governance/metrics; periodic architecture review |

**Note:** HSI Phases 5+ (ÒYE runtime, ORACLE security reporting, live provider for ỌGBỌ́N) remain a separate governed track; any shared AI foundation must serve HSI without changing its evidence/validation/independence requirements or mixing product and security data.

---

## 17. Strategic Development Register

Created at **`documents/Engineering-Execution/Platform-Architecture/Strategic-Development-Register.md`** — the persistent register required by directive §10. No equivalent register existed; existing phase plans/registers remain the source of truth for their own implementation tasks.

The register contains all mandated items (Lab, Grow, Module Hub, 50% AI-assisted strategy, shared AI intelligence foundation, cross-module integrations, future AI-first navigation, creative asset management, business intelligence, AI provider abstraction, plus discovered dependencies) with the 12 required fields each, truthful statuses ("Proposed", "Under assessment", "Awaiting implementation approval", etc.), and a future-task reminder protocol.

**Future-task reminder requirement:** recorded in the register for coding agents; no automatic notification mechanism exists or is claimed. Where a future task touches a registered item, the agent must cite the register item ID, report dependency/conflict/opportunity to the owner, and not silently implement unapproved scope.

---

## 18. Outstanding Decisions Requiring Founder Approval

| # | Decision | Why it matters | Recommendation (non-binding) |
|---|---|---|---|
| 1 | **AI scope and approved product surfaces** (resolves existing `ARCHITECTURE.md §16.4 #20` / `VISION.md Q10 #8`) — **APPROVED FOR PLANNING 30 Dec 2026:** first bounded surface is Lab text/image generation (live provider and data-processing still require separate approval); ÌMỌ̀ runtime remains Phase 4; HSI security AI stays separate. | Blocks all AI, Lab generation, Grow research, ÌMỌ̀. | Approved for planning as stated; provider selection is separate (`#5`). |
| 2 | **Module access model for Lab and Grow** — **APPROVED FOR PLANNING 30 Dec 2026:** top-level module capabilities (`lab.*`, `grow.*`) separate from the six activities; routes under `hivorr.com`; preserve six Explore/Earn activities. | Blocks Module Hub, capabilities, navigation. | Approved for planning; implementation not yet authorised. |
| 3 | **Hivorr Lab scope and quality bar for MVP** — **APPROVED FOR PLANNING 30 Dec 2026:** MVP scope is flyers/graphics + PDF/documents + product-to-creative workflow; promo video/audio deferred; provider-neutral adapters; paid credits via existing ledger `[OPEN]`. | Blocks Lab implementation/cost. | Approved for planning as stated; commercial model remains OPEN. |
| 4 | **Hivorr Grow scope and eligibility** — **DIRECTION 30 Dec 2026:** plan Lab first; Grow follows Lab (it depends on Lab for campaign creative). Grow scope/eligibility still to be confirmed: verified business/seller/professional first; research+planning before publication; one/two channels at a time. | Blocks Grow implementation and third-party onboarding. | Lab first; Grow eligibility/scope remains OPEN pending separate approval. |
| 5 | **AI provider selection, data processing, residency, retention, and whether user content may leave Hivorr** — provider-neutral interface/governance **APPROVED FOR PLANNING 30 Dec 2026**; **specific provider(s), model, data-processing approval, residency and retention remain OPEN** and block live provider use. | Blocks any live AI provider integration (also HSI `[OPEN]`). | Provider-neutral allowlist; per-provider classification; no sensitive/KYC/security data to product AI; explicit consent for user content. |
| 6 | **Shared AI foundation ownership** — new `ai` module vs platform-hosted shared services; relationship to existing HSI `integrations/ai` seam and identity registry | Blocks Phase 1 architecture tasks. | Single shared AI foundation module; migrate/generalise HSI seam carefully preserving fail-closed tests; one agent registry. |
| 7 | **AI cost/commercial model** — included allowance vs credits vs subscription; per-module budgets | Blocks billing/quota design. | Metering first; credits through `finance` ledger only when validated. |
| 8 | **Agent expansion policy** — when to add new registered agents vs module tools; who approves new agent identities | Prevents agent sprawl/duplication. | New agent only with distinct responsibility/permission/audit boundary; founder approval; reuse registry. |
| 9 | **ÌMỌ̀ naming and voice** — canonical `ÌMỌ̀` vs existing UI `Ìmọ̀`; enablement of voice input | Existing UI string intentionally preserved; registry notes reconciliation needs approval. | Founder decides rename timing and voice rollout; keep placeholder truthful until runtime. |
| 10 | **Module Hub form and activity-switcher changes** (relates to `§16.4 #9` switcher form) — **DIRECTION RECORDED 30 Dec 2026:** update the existing `activity-switcher` to become the Central Module Hub (no second dashboard). Remaining sub-decisions: registry-backed module cards, recents, Lab/Grow card accents/tokens | Blocks hub implementation; new colours need approval (`AGENTS.md §2.12`). | Confirmed by founder: evolve existing ActivitySwitcher; reuse existing tokens or founder-approved accents; no second dashboard. |
| 11 | **Creative asset ownership, sharing and retention** — brand kit ownership (personal/business), cross-module sharing, deletion/export rights | Blocks asset service and data model. | Account/business-owned; explicit revocable scopes; retention `[OPEN]` with counsel. |
| 12 | **Social platform integrations and public publishing policy** — which platforms, approval flow for posts, liability/content review | Blocks Grow distribution and OAuth credentials. | Explicit per-post approval initially; facade/adapters behind worker; no auto-publishing at launch without approval. |
| 13 | **AI approval tiers** — which AI-initiated actions require human confirmation vs automatic (drafting vs publishing vs spending) | Blocks approval workflow design. | Default human approval for any external side effect or spend; automatic only for read-only/draft operations. |
| 14 | **Documentation governance** — whether to add a pointer to this register in approved `documents/Context/AGENTS.md` / `ARCHITECTURE.md` decision register | Register must be consulted on future tasks; modifying approved docs is a governance change. | Approve a one-line pointer in `AGENTS.md` and a cross-reference in `ARCHITECTURE.md` as a separate documentation task. |
| 15 | **Physical-services-first emphasis and digital professional scope** — whether existing services taxonomy/positioning changes are required (vision positioning and role language remain open) | Aligns product direction; may affect copy/taxonomy not architecture. | No architectural change needed now; record as product direction for future taxonomy/onboarding tasks. |

---

## Deliverables Index

| # | Deliverable | Location |
|---|---|---|
| 1 | Existing ecosystem assessment | This document §1 |
| 2 | Existing module inventory | §2 |
| 3 | Hivorr Lab architecture | §3 |
| 4 | Hivorr Grow architecture | §4 |
| 5 | Central Module Hub architecture | §5 |
| 6 | Shared AI intelligence architecture | §6 |
| 7 | AI provider and agent responsibilities | §7 |
| 8 | ÌMỌ̀, ỌGBỌ́N, ÒYE integration assessment | §8 |
| 9 | Cross-module integration diagram | §9 |
| 10 | User navigation diagram | §10 |
| 11 | Data ownership and permission model | §11 |
| 12 | Shared infrastructure requirements | §12 |
| 13 | Security and governance assessment | §13 |
| 14 | AI cost and scalability assessment | §14 |
| 15 | Implementation dependencies | §15 |
| 16 | Phased development roadmap | §16 |
| 17 | Strategic development register | `documents/Engineering-Execution/Platform-Architecture/Strategic-Development-Register.md` |
| 18 | Outstanding founder decisions | §18 |
