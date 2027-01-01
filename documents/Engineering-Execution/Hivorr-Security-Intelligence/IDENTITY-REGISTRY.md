# Hivorr Identity Registry (HSI Phase 1 Documentation)

| Field | Value |
|---|---|
| **Status** | Founder-approved identity names and responsibilities recorded for architecture/documentation only |
| **Recorded** | 29 December 2026 |
| **Authority** | Master Engineering Assignment — Hivorr Security Intelligence (HSI), Section 3 |
| **Implementation status** | Registry is the approved identity-name/boundary authority; implementation status per identity: `ỌGBỌ́N` Phase 4 deterministic investigation foundation (merged HSI-004, no live AI), `ÒYE` Phase 5 deterministic independent-review foundation (merged HSI-005), `ORACLE`/`ÌMỌ̀` not implemented. Phase 6 deterministic incident workflow foundation (`security.incidents`, `security.workflow_transitions`) is implemented under HSI-006 without adding an identity or live AI. Registration does not itself authorise implementation, activation, credentials, deployment, permissions or production changes. |
| **Related** | `documents/Context/ARCHITECTURE.md`, `documents/Context/VISION.md`, `.opencode/agents/`, `documents/Engineering-Execution/Hivorr-Security-Intelligence/PHASE-1-ARCHITECTURE-ASSESSMENT.md` |

## 1. Purpose of this registry

This registry records the four approved Hivorr operational identities and their intended responsibilities and boundaries so that future architecture, database, API, configuration and code terminology remains consistent.

The identities are **operational identities/agents** in the Hivorr software architecture. They are not AI models, AI providers, software modules, external services or development-time specialist subagents. Their future technical implementation must be separately approved through the normal task, architecture, security, database and founder-review governance.

## 2. Registered identities

### 2.1 ÌMỌ̀

| Field | Value |
|---|---|
| **Canonical display name** | `ÌMỌ̀` |
| **Technical identifier** | `imo` |
| **Identity class** | Agent identity — general-purpose user-facing Hivorr assistant |
| **Current implementation status** | **Frontend visual placeholder only** — not an operational agent; no backend agent registration, AI Integration Module, model/provider configuration, prompt, endpoint, schema or execution runtime exists. |
| **Existing repository evidence** | `src/features/profile/activity-switcher.tsx` (`AI_CONCIERGE_NAME`, constructor comment, `submitAi`, "Coming soon" card); static rendering assertions in `tests/slice-screens.test.tsx` only. The current UI string is `Ìmọ̀` (title case) vs canonical `ÌMỌ̀`; do not rename UI or implementation without separate authorisation. |
| **Intended purpose** | Assist users across the Hivorr ecosystem: help users understand Hivorr, guide available services, answer questions, help navigate workflows, provide relevant assistance from authorised context and support approved user-facing tasks. |
| **Permitted inputs/outputs (proposed)** | Authorised user-facing context and approved service/activity information; user-facing guidance and task support. No unrestricted administrative, security or financial authority. |
| **Prohibited authority** | No unrestricted administrative or security authority; no self-granting permissions; no direct production/infrastructure changes; no credential or sensitive-data disclosure; no bypassing deterministic authorisation or approval controls. |
| **Future AI dependency** | May use one or more approved third-party AI models **only through the future Hivorr AI Integration Module**. It is not itself an AI model or the integration module. |
| **Independence/oversight** | User-facing assistance only; all actions requiring authority remain server-side capability checks, human approval or deterministic controls. |
| **Founder decision required before implementation** | Approved AI scope/surface, provider/data-processing position, identity registration/permission profile, retention and staging/production rollout. |

### 2.2 ỌGBỌ́N

| Field | Value |
|---|---|
| **Canonical display name** | `ỌGBỌ́N` |
| **Technical identifier** | `ogbon` |
| **Identity class** | Agent identity — primary security investigator |
| **Current implementation status** | **Not implemented / not registered in runtime code.** No database identity, orchestrator entry, prompt, tool boundary, evidence-access permission or execution history exists. |
| **Existing repository evidence** | No repository occurrence of `ỌGBỌ́N` or `ogbon`; existing `admin.cases` case spine has an `investigation`/`security_incident` case type and evidence metadata that could be reused in a future design, but it is not an implementation of this agent. |
| **Intended purpose** | Investigate security events using approved preserved evidence and authorised tools: review preserved events, correlate activity, examine logs/technical evidence, identify observable attack patterns, **suggest from evidence what the attacker appears to be trying to do or obtain** (attempted objective/target, data/files/services targeted, likely technique, confidence/unknowns), assess affected components and defensive control effectiveness, determine whether unauthorised access/data access is supported by evidence, assess impact, identify confirmed/suspected root causes, recommend remediation and produce a structured investigation report for independent review. |
| **Permitted inputs/outputs (proposed)** | Authorised incident/event references, permitted preserved evidence and approved investigation tools; structured investigation reports with evidence references, facts/hypotheses/unknowns separated and remediation recommendations. |
| **Prohibited authority** | No independent production changes, no unrestricted production access, no direct firewall/permission/account/service changes, no evidence fabrication or alteration, no self-expansion of tools/permissions, no claiming action success without confirmation. It is not the AI model or the Security Operations Module. |
| **Future AI dependency** | May use approved AI models through the AI Integration Module; deterministic workflow and evidence tools remain authoritative for facts. Provider/model availability must not block defensive controls or evidence preservation. |
| **Independence/oversight** | Reports are submitted to the independent reviewer (ÒYE) and deterministic workflow; human/founder escalation for unresolved or high-impact matters. |
| **Founder decision required before implementation** | Scope of investigation authority, permitted evidence sources/tools, model/provider use and data minimisation, workflow states and escalation policy, retention, staging verification. |

### 2.3 ÒYE

| Field | Value |
|---|---|
| **Canonical display name** | `ÒYE` |
| **Technical identifier** | `oye` |
| **Identity class** | Agent identity — independent security reviewer |
| **Current implementation status** | **Phase 5 deterministic independent-review foundation implemented and merged to `staging` (HSI-005, 30 December 2026 / merged 1 January 2027):** `security.investigation_reviews`, `security.submit_oye_review`, `admin.security.review`, service/controller/API contracts and tests (internal record/decision/cycle foundation only). Phase 6 deterministic workflow foundation binds incident lifecycle transitions to these review decisions and the 3-round bound. **No live reviewer model/provider call, prompt execution, agent execution engine or dual-model configuration exists/call is permitted.** |
| **Existing repository evidence** | `supabase/migrations/20261230000700_security_add_oye_review_foundation.sql`, `server/src/modules/security/review.ts`, `server/src/modules/security/security.service.ts` (`submitOyeReview`, `listInvestigationReviews`), `server/src/api/security.controller.ts`, `tests/hsi-phase5-oye-review.test.ts`, `scripts/test-db-migrations.mjs`; Phase 5 execution record `HSI-005`. Existing `admin.case_findings/recommendations/decisions/actions` and approval spine remain governance patterns, not a reviewer runtime. |
| **Intended purpose** | Independently review ỌGBỌ́N's investigation against original evidence: verify evidence references, **validate or challenge the suggested attacker objective/target/technique against the original evidence**, challenge unsupported conclusions, identify missing/overlooked evidence, assess incident classification/severity/attack method/affected component/defensive control effectiveness/impact/root cause/remediation/regression risk, and record disagreements and unresolved uncertainty. |
| **Permitted inputs/outputs (proposed)** | Read-only access to original investigation evidence and primary report; independent review report; review decision limited to exactly `ACCEPTED`, `NEEDS REVISION` or `REJECTED`; documented findings, challenges, missing evidence, required corrections and residual risks. |
| **Prohibited authority** | Must not modify ỌGBỌ́N's original report or evidence, approve its own review, have unrestricted production access, or silently discard disagreement. Must not simply agree with the primary investigator. It is not a third-party AI provider or a separate AI model. |
| **Future AI dependency** | May use an approved model/configuration separate from ỌGBỌ́N where practical to reduce correlated errors; independence must be enforced by separate instructions, access boundaries, workflow rules and evidence review, not model choice alone. |
| **Independence/oversight** | Separate execution identity, read-only original evidence access, independent review records, restricted permissions and auditable decision process; unresolved disagreement or exhausted revision cycles escalate for human review. |
| **Founder decision required before implementation** | Reviewer identity and permission profile, review report schema, bounded cycle count, independence enforcement (provider/model/instructions/access), decision-validation rules and escalation policy. |

### 2.4 ORACLE

| Field | Value |
|---|---|
| **Canonical display name** | `ORACLE` |
| **Technical identifier** | `oracle` |
| **Identity class** | Dedicated reporting/notification identity — founder Telegram security reporting identity; **proposed to reuse the existing founder-owned Telegram bot per environment as ORACLE** |
| **Current implementation status** | **Existing founder-owned Telegram bot is operational for Engineering Update Management alerts only** (`engineering.telegram_alerts`, EP-UPD-005/006/007; staging configured and smoke-tested; production not activated). **ORACLE security reporting is not implemented.** The recommended reuse is to designate that existing bot as ORACLE and upgrade the notification layer rather than create another bot. |
| **Existing repository evidence** | Existing `server/src/integrations/telegram/*`, `server/src/worker/engineering-telegram-*.ts`, `engineering.telegram_alerts`, `OPERATIONS-RUNBOOK.md` Phase 3 and `EP-UPD-005/006/007` records. No repository occurrence of `ORACLE` as a notification identity yet. Existing engineering tables/worker remain engineering-owned until an approved implementation generalises or adds the ORACLE notification layer without breaking engineering alerts. Do not create another Telegram bot. |
| **Intended purpose** | Receive authorised notification payloads and deliver approved founder security notifications to Telegram; support urgent alerts where policy requires immediate notification, delivery status, duplicate prevention, retry/failure handling and notification audit records. |
| **Permitted inputs/outputs (proposed)** | Validated notification instructions from the deterministic Hivorr workflow; bounded, appropriately classified foundation/founder notification content and delivery status. |
| **Prohibited authority** | Does not investigate incidents, review ỌGBỌ́N's conclusions, approve ÒYE's decisions, determine severity independently, authorise production security changes, replace the Control Room or replace the permanent incident record. It is not an AI model, AI provider, security investigator, reviewer, workflow decision engine or incident database. |
| **Future AI dependency** | Should operate primarily through deterministic software logic and an approved Telegram integration; it does not require an AI model merely to send messages. |
| **Independence/oversight** | Only deterministic workflow-validated notification instructions; Control Room retains permanent incident record; safe formatting excludes sensitive evidence/customer data/credentials/exploitable details. |
| **Founder decision required before implementation** | Approve reuse/designation of the existing founder-owned Telegram bot per environment as ORACLE; approve shared notification queue/template/delivery-state architecture vs approved extension of engineering notification storage; define severity/acknowledgement policy, recipient chat/topic topology, credential rotation, retry/failure handling and audit/governance rules. **Creating another bot, activation or production changes is not authorised by this registry or the Phase 1 assignment.** |

## 3. Relationship and terminology rules

| Term | Not to be confused with |
|---|---|
| `ÌMỌ̀` | An AI model/provider or AI Integration Module. It is an approved agent identity with a current frontend placeholder only. |
| `ỌGBỌ́N` | The AI model/provider or Security Operations Module. It is the primary security investigation agent identity, to be implemented later only if authorised. |
| `ÒYE` | A model/provider or a second investigator. It is an independent reviewer agent identity with proposed read-only evidence access and three permitted review outcomes. |
| `ORACLE` | An AI agent, investigator, reviewer or incident system of record. It is a deterministic reporting/notification identity using the approved external Telegram integration (recommended reuse of the existing founder-owned bot per environment, upgraded for security notifications). |

No identity in this registry is authorised for implementation, tool access, credential creation, production access or activation by this documentation. Existing repository identities in `.opencode/agents/` are development-time read-only specialist subagents and are separate from these four Hivorr operational identities.
