# Hivorr Security Intelligence (HSI) — Phase 1 Architecture Assessment

| Field | Value |
|---|---|
| **Document** | HSI Phase 1 architecture assessment and preliminary investigation |
| **Repository** | `Oludammy2030/Hivorr` |
| **Company** | AfriNova Digital Limited |
| **Assessed revision** | Local `staging` branch at `166e0bd` (29 December 2026); repository state is dynamic and must be re-verified before future work |
| **Assignment status** | Preliminary investigation and Phase 1 assessment only |
| **Implementation status** | No implementation, database migration, configuration, permission, infrastructure, secret, notification or production change is authorised or performed by this document |
| **Companion identity record** | `documents/Engineering-Execution/Hivorr-Security-Intelligence/IDENTITY-REGISTRY.md` |
| **Method** | Read-only repository inspection of source, migrations, configuration, CI workflows, tests and approved/programme documentation; plus review of the public VoteEye Attack Watch/Hackers’ IPs pages (29 December 2026) as a product-reference pattern only; no live Cloudflare/Fly/Supabase/GitHub-provider inspection; no penetration testing or live security scan performed for this assessment |

> **Classification legend used throughout this document** (per assignment Section 5): `Implemented and verified` (code/config plus test or operational evidence found), `Implemented but not fully verified`, `Partially implemented`, `Documented only`, `Planned but not implemented`, `Not present`, `Unable to determine`.
>
> **Separation rule:** every diagram and table labels existing capabilities separately from proposed HSI capabilities. A proposed module, agent identity, schema or diagram is **not** evidence of existing implementation.

## 1. Executive summary

### 1.1 Headline findings

1. **There is no runtime AI capability, AI provider integration, AI Integration Module, or product agent orchestration in the current repository.** `package.json` contains no AI/LLM SDK dependency; `config/configuration-contract.json`, `.env.example` and `server/src/config.ts` contain no AI provider/model key; no AI adapter exists under `server/src/integrations/`; no prompt, model-routing, embedding, vector-store, token-usage or agent-execution code exists. The approved `ARCHITECTURE.md` still records AI scope as `[OPEN]` (`§16.4 #20`) and `VISION.md` records no AI assistance in the prototype.
2. **ÌMỌ̀ exists only as a frontend display placeholder**, not as a registered operational agent. `src/features/profile/activity-switcher.tsx` defines `AI_CONCIERGE_NAME = "Ìmọ̀"`, renders a card with "Your personal AI assistant on Hivorr" and a "Coming soon" pill, and `submitAi` only sets a local "not available yet" message. There is no API call, backend route, database table, prompt, model/provider configuration, agent identity record or runtime test. `tests/slice-screens.test.tsx` only asserts rendered strings and labels.
3. **ỌGBỌ́N and ÒYE do not exist anywhere in the repository** as identities, tables, permissions, workers, integrations, prompts or tests. **ORACLE security reporting does not exist**, but an existing founder-owned Telegram bot already operates for Engineering Update Management alerts in staging; the recommended design is to reuse that existing bot per environment as ORACLE and upgrade/strengthen its deterministic notification layer rather than create another bot. Approved names, IDs, responsibilities and boundaries have been recorded in `IDENTITY-REGISTRY.md` as documentation only.
4. **The repository contains strong reusable foundations** that HSI should not duplicate: identity/authentication with Argon2id, MFA and hashed opaque sessions; server-side capability authorisation and audience isolation; forced-RLS PostgreSQL with least-privilege roles and append-only audit; admin case/evidence/approval/assignment/governance spine; private R2 evidence storage with signed URLs, SHA-256 metadata and malware scanning; transactional outbox and lease-backed workers; structured redacting logs and optional scrubbed Sentry error tracking; GitHub CI security scans and release gates; Cloudflare edge/Access patterns and a staging API proxy; and a capability-gated Control Portal pattern (including the Engineering Update Management read-only evidence surface).
5. **The biggest HSI gaps are deterministic security foundations, not AI features.** There is no security-event telemetry/ingestion store, no unified security evidence chain, no security incident state machine for investigation/review, no HSI Control Room area, no security notification identity/channel, no implemented incident-response runbook, no repository-managed WAF/firewall/rate-limit configuration, no central monitoring/alerting/SIEM, and no settled retention periods. These must precede or accompany AI-assisted investigation.
6. **No production or AI implementation should begin yet.** Phase 2+ requires explicit founder decisions on AI scope/providers/data processing, security module/data model, Cloudflare/logging/monitoring tooling, retention, incident severity/response policy, GitHub write integration scope, ORACLE reuse/notification policy (`ORACLE` as the existing founder bot per environment, no second bot), budget/quotas and rollout authorisation.

### 1.2 Recommended immediate posture

- Treat this document as an assessment and planning baseline only; do not implement agents, modules, schemas, integrations or UI.
- Keep deterministic controls (auth, authorisation, rate limits, input validation, RLS, audit, evidence preservation, release gates) independent of any future AI provider.
- Approve and sequence deterministic Phase 2/3 foundations (telemetry/evidence, defensive controls) before Phase 4/5 agent capability.
- Resolve the founder decisions listed in Section 26 before starting any implementation task.

### 1.3 Founder design directions recorded during Phase 1 review

- **Control Room Attack Watch (internal, not public):** attack monitoring should live inside the authorized Control Room, modelled on the useful parts of the VoteEye Attack Watch pattern (live/latest attempts, attack categories, counts, blocked status, country/network context, evidence references), **never as a public Attack Watch or public IP list**. Public exposure would require separate founder/privacy/legal/security approval and is not the default.
- **Evidence-based attack-intent suggestions:** ỌGBỌ́N should use preserved evidence to suggest **what the attacker appears to be trying to do or obtain** (e.g. hunting secret files, reading server files, API enumeration, admin sign-in scripting/brute force, SQL/command injection, known blocked address returning) and record the attempted target/objective, likely technique, evidence references, confidence and unknown/unconfirmed points. ÒYE must independently validate or challenge that interpretation against the original evidence; these are evidence-based assessments, not mind-reading or guaranteed predictions.

---

## 2. Existing architecture inventory

### 2.1 Repository and application topology (existing)

| Layer | Existing components | Evidence | Status |
|---|---|---|---|
| Monorepo | pnpm workspace with `apps/` (control, partner, staff), `src/` (main app/prototype-derived app), `server/`, `packages/`, `workers/`, `supabase/`, `scripts/`, `tests/`, `documents/`, `config/`, `openapi/` | `pnpm-workspace.yaml`, repository tree, `package.json` | Existing |
| Main app | React 18 + Vite + React Router application under `src/` with identity, profiles, market, services, errands, logistics, finance, messaging features and shells | `package.json`, `src/app/routes.tsx`, `src/features/` | Existing; implemented/partially verified per feature |
| Portals | `control`, `staff`, `partner` React apps under `apps/`; `control` includes governance, cases, evidence, verification, approvals, audit and engineering update management | `apps/*/src`, `apps/control/src/routes.ts` | Existing; implemented/partially verified |
| Backend | NestJS + Fastify modular monolith at `server/src` with global prefix `/v1`, `AudienceGuard`, OpenAPI generation | `server/src/app.ts`, `server/src/app.module.ts`, `server/src/common/audience.ts`, `openapi/openapi.json` | Existing; implemented/verified in tests |
| Modules | 11 schemas/modules: `identity`, `profile`, `market`, `services`, `errands`, `logistics`, `finance`, `messaging`, `admin`, `platform`, `engineering` | `server/src/modules/`, `ARCHITECTURE.md`, migrations | Existing |
| Worker runtime | Single worker process (`server/src/worker.ts`) with outbox worker, evidence-scan worker, reconciliation worker, services-release worker, auto-release worker, engineering monitor worker, optional engineering Telegram worker and optional engineering release-evidence worker | `server/src/worker.ts`, `server/src/worker/*` | Existing; implemented/verified per worker |
| Database | PostgreSQL via Supabase (managed Postgres only; no Supabase Auth/Data API/Storage), forward-only SQL migrations, 11 module schemas, 145 application tables from `create table` statements across migrations (plus migration-history table in platform baseline) | `supabase/migrations/`, `supabase/schema-baseline.txt`, `documents/Context/ARCHITECTURE.md` §9.4-9.6 | Existing; migration/RLS tests present |
| Edge/CDN | Cloudflare DNS/TLS/Pages; `/api/*` proxied same-origin by `workers/api-proxy` to Fly internal API; Cloudflare Access on privileged hosts per staging evidence | `workers/api-proxy/src/index.js`, `config/environments.json`, `documents/Engineering-Execution/evidence/staging-topology/2026-11-10.md`, `scripts/verify-staging-hosts.mjs` | Existing staging verified; production state unable to determine |
| Object storage | Cloudflare R2 private/public buckets with SigV4 pre-signed URLs; async ClamAV malware scanning | `server/src/integrations/storage/*`, `server/src/integrations/scanner/*`, `server/src/worker/evidence-scan-worker.ts` | Existing; implemented/verified |
| External integrations | Email (ZeptoMail/EmailAdapter), SMS (Termii/SmsAdapter), payments (Paystack and VFD adapters), Mapbox geo, Telegram Bot API (engineering founder alerts), GitHub REST (read-only engineering release evidence) | `server/src/integrations/*` | Existing adapters; status varies by provider/config |
| CI/CD | GitHub Actions workflows: CI, Staging deployment gate, Staging Fly deployment, Production deployment, Production migrations, Branch guard, Main change gate, environment/role bootstrap, diagnostics | `.github/workflows/` | Existing; implemented/verified with policy tests |
| Observability | Structured JSON logs with redaction, request/worker logs, API `/v1/health/live` and `/v1/health/ready`, worker `/health/live|ready|queue`, optional Sentry error tracker with scrubbing | `server/src/common/logger.ts`, `server/src/app.ts`, `server/src/api/health.controller.ts`, `server/src/worker/health.ts`, `server/src/common/sentry-error-tracker.ts` | Partially implemented; no central metrics/alerting/SIEM |

### 2.2 Existing modules and capability boundaries

- `identity`: accounts/users/credentials/sessions/devices/memberships/grants/MFA, authentication and session issuance/verification; plus platform/engineering helper permissions. Evidence: `server/src/modules/identity/`, `supabase/migrations/20261107000500_identity_tables.sql` and later identity migrations.
- `profile`: profiles, activity activation, verification cases/lanes/submissions/evidence/decisions, evidence scan state. Evidence: `server/src/modules/profile/`, profile migrations.
- `admin`: governance roles/permissions/grants, staff, partners, case spine/evidence/findings/recommendations/decisions/actions/assignments/team, approval requests/steps/decisions, configuration, denial records, verification review, verification evidence access, dispute/partner governance. Evidence: `server/src/modules/admin/`, `supabase/migrations/20261111000600_admin_create_case_and_approval_tables.sql`, `20261114000900_admin_add_case_evidence.sql`, `Administrative-Governance-Architecture.md`.
- `platform`: `platform.audit_log` (append-only, update/delete/truncate guarded), `platform.outbox` (transactional events), `idempotency_keys`, `feature_flags`, `reference_counters`, audit action catalogue and permission/actor resolution. Evidence: `supabase/migrations/20261107000200_platform_tables.sql`, `20261208000200_platform_add_audit_log_truncate_guard.sql`, `server/src/modules/platform/`.
- `engineering`: software inventory/SBOMs/advisories/source health/job leases/update decisions/engineering Telegram alerts/read-only GitHub release evidence. Evidence: `server/src/modules/engineering/`, engineering migrations `20261226000400`–`20261229000100`.
- `messaging`: threads/messages/attachments/templates/notifications/delivery attempts; outbox delivery to in-app/email/SMS. Evidence: `server/src/modules/messaging/`, `server/src/worker/notification-dispatcher.ts`, messaging migrations.
- `market`, `services`, `errands`, `logistics`, `finance`: commerce/transaction domain modules with RLS and append-only records; not security operations modules.

### 2.3 Existing external/provider pattern

- `ARCHITECTURE.md` §9.15: every external service sits behind an adapter in `integrations/`; a new provider replaces an adapter, never a caller. Existing adapters: `email`, `sms`, `payments`, `paystack`, `vfd`, `mapbox`, `storage`, `scanner`, `telegram`, `github`, `engineering` (OSV/npm registry adapters).
- External credentials are configuration keys in `config/configuration-contract.json` and parsed/validated in `server/src/config.ts`; API/worker role separation is enforced. No AI provider adapter exists.

---

## 3. ÌMỌ̀ implementation status and supporting evidence

### 3.1 Determination

**ÌMỌ̀ status: Present only as a frontend interface/visual placeholder; not formally registered as an operational agent, not documented in the approved context architecture as an implemented capability, and not implemented end-to-end.**

| Check | Finding | Evidence |
|---|---|---|
| Frontend presence | A card on the `/activities` ActivitySwitcher screen displays the name, "Your personal AI assistant on Hivorr", a greeting and prompt form; a "Coming soon" pill is always shown | `src/features/profile/activity-switcher.tsx:37-43`, `:232-236`, `:374-575` |
| Display name | `AI_CONCIERGE_NAME = "Ìmọ̀"` with comment "Configurable display name for the AI Concierge. No permanent product name has been approved, so this stays a descriptive placeholder" | `src/features/profile/activity-switcher.tsx:37-41` |
| Behavior on submit | `submitAi` prevents default, checks non-empty prompt, and sets `AI_COMING_SOON_MESSAGE` only; no fetch/API/route call and no state persistence | `src/features/profile/activity-switcher.tsx:232-236` |
| Voice/send controls | Voice disabled with "coming soon"; send button submits local handler only | `src/features/profile/activity-switcher.tsx:524-543`, `:573-575` |
| Backend route/endpoint | No AI/concierge route or controller in `server/src/api/` or `server/src/modules/`; no occurrence of `AI_CONCIERGE`, `Ìmọ̀`, `assistant`, or AI provider terms in server code | repository search; `server/src/api/` file list |
| Database | No AI/agent/conversation/prompt table in `supabase/migrations/`; 145 application tables reviewed by schema name; no `ai` or `agent` schema/table | `supabase/migrations/` table inventory |
| Configuration/secrets | No AI provider/model/prompt/agent configuration key in `config/configuration-contract.json`, `.env.example`, or `server/src/config.ts` | repository search |
| Dependency/SDK | No `openai`, Anthropic/Claude, Gemini, DeepSeek, LangChain, vector-store or agent SDK in `package.json` / `pnpm-lock.yaml` application deps | `package.json` |
| Prompts/instructions | No product prompt files or agent instructions; `.opencode/agents/*.md` are development review subagent instructions, not runtime product prompts | `.opencode/agents/`, `Agent-Governance-Layer/README.md` |
| Tests | `tests/slice-screens.test.tsx:133-159` checks static rendered card strings, "Coming soon", absence of older labels; no test of any AI execution or backend behavior exists | `tests/slice-screens.test.tsx` |
| Approved documentation | `VISION.md` records "No AI assistance of any kind" for the prototype and AI is an open founder decision (#8); `ARCHITECTURE.md` records AI scope `[OPEN]` (`§16.4 #20`) and `ai/` agents deferred/redesigned server-side when introduced | `documents/Context/VISION.md:245,270-273,339`; `documents/Context/ARCHITECTURE.md:2423,2720` |
| Operational limitations | No provider connection, model selection, context retrieval, authentication/authorisation for an AI identity, audit trail for AI interactions, or cost/rate control | absence of implementation; `EP-04-067-smoke-report.md` prior AI absence inspection |
| Missing capabilities | AI Integration Module, agent identity registry, runtime orchestration, prompt/tool policy, provider adapter, model configuration, conversation/session state, safety/validation, audit/telemetry | all not present |

### 3.2 Important wording observation

The assignment canonical identity is `ÌMỌ̀` (technical ID `imo`), while the repository UI currently contains the title-case string `Ìmọ̀` and the internal component/export names `AI_CONCIERGE_NAME` / "AI Concierge". **Do not rename existing UI strings, components or prompts under this assessment.** Future implementation must reconcile naming deliberately with founder approval while preserving existing frontend behavior until then. The current card is a placeholder and must not be presented as an operational agent.

---

## 4. Existing AI provider integration assessment

| Area | Finding | Evidence / status |
|---|---|---|
| AI provider adapter/integration module | None exists. No `server/src/integrations/ai` or equivalent; `integrations/` contains email, engineering, github, mapbox, payments, paystack, scanner, sms, storage, telegram, vfd only. | `server/src/integrations/`; **Not present** |
| Provider SDKs/dependencies | No AI/LLM SDK in `package.json` dependencies/devDependencies; no vector DB/embedding package. | `package.json`; **Not present** |
| Model selection/routing/fallback | No model names, routing rules, fallback configuration, token accounting or cost monitoring. | config/code search; **Not present** |
| Provider credentials | No AI provider secret keys in contract or `.env.example`. `supabase/config.toml:101` has `openai_api_key = "env(OPENAI_API_KEY)"` for **local Supabase Studio AI**, and `storage.vector` example config is commented; neither is Hivorr application runtime code or an approved AI integration. | `supabase/config.toml`; **Not present in product runtime** |
| Prompt/output validation | No product prompt repository or AI output validation/structured schema enforcement. `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` SEC-09 documents the rule that untrusted text passed to a language model is hostile input; that is policy only. | `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md:603-605`; **Documented only** |
| Usage/rate/cost controls | Generic rate-limit rules exist (`API-12`, `SEC-41`), but no AI-specific quota/token accounting. Prior AI assessment record (EP-04-067 smoke reports) confirms no AI runtime/config; these records are historical inspection evidence, not current implementation. | `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md:783,1378`; **Documented only** |
| Existing generic provider-extensibility seam | External services use adapters with narrow interfaces; this is a reusable architectural pattern for a future AI Integration Module but does not constitute one. | `ARCHITECTURE.md` §9.15; **Existing pattern, AI not present** |
| Third-party AI data-transfer record | No AI provider integration record exists; future provider integration would require API-19/TEC-12/DAT-33 founder approval and data-processing review (residency/retention/open). | `ARCHITECTURE.md` §9.15; `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` API-19/DAT-33; **Not present / OPEN** |

**Recommendation:** Future AI Integration Module should be a narrow Hivorr-owned adapter layer (following the existing integration-adapter pattern) with configurable approved providers/models, server-only credentials, strict input/output validation, timeouts/retries, usage/cost limits, redaction/minimisation, auditability and provider failure fallback that never disables deterministic controls. Do not build it or select providers until separately approved.

---

## 5. Existing agent-management/orchestration assessment

| Area | Finding | Evidence / status |
|---|---|---|
| Runtime product agent registry | None. No tables/classes/routes for registered product agent identities, purposes, instructions, policies, permissions, tool lists, execution state or history. | `server/src/modules`, migrations, config; **Not present** |
| Runtime product orchestration | None. No agent task queue, agent invocation engine, workflow-state machine for agent runs or tool registry. Existing workers are deterministic scheduled/outbox job workers (outbox, evidence scan, reconciliation, services release, auto-release, engineering monitor/Telegram/release evidence), not an agent orchestrator. | `server/src/worker.ts`, `server/src/worker/*`; **Not present** |
| Existing development-time agent governance | `.opencode/agents/` contains ten read-only specialist subagents (`code-reviewer`, `architecture-reviewer`, `security-auditor`, `test-reviewer`, `ai-systems-reviewer`, etc.) used for software development/review; Agent Governance Layer documents governance/coordination and static validation (`scripts/check-agent-governance.mjs`, `pnpm agents:check`). AGL explicitly states it is not a runtime, autonomous orchestrator, new agent or product AI capability. | `.opencode/agents/*.md`, `documents/Engineering-Execution/Agent-Governance-Layer/README.md:9-11,39-53`, `scripts/check-agent-governance.mjs`; **Existing, development governance only** |
| Existing agent-like identities | None in product runtime. The four approved HSI identities are documentation only in `IDENTITY-REGISTRY.md`. | repository search; **Not present** |
| Existing deterministic execution substrate | `platform.outbox` + `OutboxWorker` + handler registry with leases/retries/dead-lettering; engineering job leases; identity/capability/audit mechanisms are reusable for a future deterministic workflow engine, but are not currently an agent orchestrator. | `server/src/worker/outbox-worker.ts`, `platform/outbox`, engineering job leases; **Existing substrate, not orchestration** |
| Tool access/permission enforcement for agents | No agent tool registry or tool-permission enforcer. Existing API capability guard is user/admin-oriented, not agent execution identity. | absence; **Not present** |

**Recommendation:** Do not create a separate agent orchestration stack by assumption. First define the deterministic security workflow/state machine (which controls agents), register agents as bounded identities in an approved model, and reuse existing PostgreSQL lease/outbox/audit patterns only where they fit. Runtime agent orchestration requires separate founder-approved architecture.

---

## 6. Existing security infrastructure assessment

| # | Capability | Finding and evidence | Status |
|---|---|---|---|
| 1 | Cloudflare WAF, firewall rules, rate limits, DDoS protection, bot protection, security events | No repository-managed Cloudflare WAF/firewall/rate-limit/bot rules or dashboard configuration found. `workers/api-proxy` is a same-origin `/api/*` proxy adding an edge-host/secret header; Cloudflare Access scripts exist (`scripts/cloudflare-access-policy.ps1`, `cloudflare-access-onetimepin.ps1`, `cloudflare-dns-setup.ps1`). Staging evidence records Cloudflare Access challenge on privileged hosts/TLS verified; WAF/firewall/bot/rate-limit dashboard state and events are provider-side and **could not be verified** from this repository. | **Unable to determine** (WAF/DDoS/bot/rate rules); edge proxy/Access staging **Implemented and verified** by recorded evidence |
| 2 | Cloudflare Zero Trust / Access | Staging topology evidence (2026-11-10) shows `control-staging`, `staff-staging`, `partner-staging` redirect to `*.cloudflareaccess.com`; `config/environments.json` lists `accessProtected` for both staging/production; scripts configure Access policy. Production current state could not be verified and conflicts with production status records (see Section 23). | Staging **Implemented and verified**; production **Unable to determine** |
| 3 | Authentication, sessions, MFA, account security | Argon2id (memory 19,456 KiB, time 2, parallelism 1) with dummy hash for unknown accounts; opaque random session/refresh tokens stored hashed; host-only `__Host-` session cookie `HttpOnly; Secure; SameSite=Lax`; refresh cookie `SameSite=Strict`; session policy (privileged 8h absolute/15m idle/15m access; app 12h/30m/30m); login lockout after configured attempts and fixed-window rate limits per identifier/IP; non-app audiences require TOTP MFA challenge; MFA challenge attempts limited; step-up endpoint; audit of sign-in/privileged sign-in; email verification/password reset tokens hashed/single-use/expiry; recovery codes hashed. | **Implemented and verified** (identity tests and DB suites exist) |
| 4 | Backend API and access-control enforcement | NestJS/Fastify global `/v1`; `AudienceGuard` resolves host/edge-forwarded host and rejects unknown host/undeclared/wrong-audience routes; capability checks via `requireCapability` server-side; Zod validation (`parseBody`/`parseQuery`); OpenAPI 3.1 generated from code (265 paths); stable error codes; idempotency key primitives; RLS as defence-in-depth; evidence/control endpoints use capabilities. No explicit CSRF token/Origin/Referer check found in server source; SameSite cookie policy is the current CSRF mitigation. | **Implemented and verified** for audience/capability/validation; CSRF hardening **Partially implemented / needs review** |
| 5 | Database permissions, audit logs, data access | 11 module schemas; forced RLS on application tables; dedicated roles `hivorr_api`, `hivorr_worker`, `hivorr_readonly`, `hivorr_migrator`; no direct table ownership/DDL by API; `platform.audit_log` append-only with update/delete trigger and truncate guard, grants restricted; tests assert grants/RLS/append-only (`test:db`, integration suites); field-level encryption for bank details; audit requires reason for sensitive actions and service-layer append inside transaction. No audit hash-chain/signed export implemented (docs say approved in principle); audit/log retention `[OPEN]`. | **Implemented and verified** for RLS/grants/append-only; hash-chain/retention **Documented only / OPEN** |
| 6 | Workers, queues, scheduled jobs, background processing | `server/src/worker.ts` starts outbox worker (notification/commerce/errand/logistics handlers), evidence-scan worker, reconciliation worker, services-release worker, auto-release worker, engineering monitor worker, optional engineering Telegram worker and optional engineering release-evidence worker. Lease-based job claims, retries/backoff/dead-letter in outbox; worker health endpoint currently reports outbox queue counts only. No security event worker or security notification worker exists. | **Implemented and verified** for existing workers; HSI security workers **Not present** |
| 7 | Evidence storage and object storage | R2 private/public buckets via SigV4 presigned PUT/GET/HEAD/DELETE; private evidence requires signed URLs; ClamAV malware scanner worker scans asynchronously and manages scan state/backoff; existing evidence metadata with SHA-256 in `admin.case_evidence`, `profile.verification_evidence`, services/logistics evidence; case evidence access recorded via `admin.record_evidence_access` and audited; supersede original rather than overwrite. No centralized security evidence store; retention periods open; no tamper-evident hash chain/signed export. | **Implemented and verified** for R2/scanning/case evidence; centralized HSI evidence **Proposed / not present** |
| 8 | Secrets and environment configuration | `config/configuration-contract.json` (96 keys, 22 secrets) enforced by `pnpm config:check`; startup validation fails on missing required secrets; staging/production separate; GitHub environment secrets + Fly secrets at deploy, with staging workflow preflight; Doppler not adopted/deferred (`F-04`); secrets never logged; logger redaction covers passwords/tokens/cookies/emails/phones/IP/long tokens/API keys; no AI provider secrets exist. Rotation is documented/manual (`SECRET_MANAGEMENT.md`); no automated rotation. | **Implemented and verified** for contract/redaction; rotation/secret-manager final ruling **Partial/Documented** |
| 9 | Monitoring, telemetry, error tracking | Structured JSON app/worker logs with central redaction; API request log (method/path/status/duration/correlationId, health excluded); API health live/ready DB probe; worker health live/ready/queue; optional `SENTRY_DSN` with scrubbed error context and `sendDefaultPii`-compatible design; no central metrics/dashboards/alert rules/security event log/SIEM; OPS-01 monitoring tooling and retention are open. | **Partially implemented** (logs/health/error sink) |
| 10 | Security scanning and dependency management | CI `security` job runs Gitleaks secret scan (`pnpm security:secrets`), dependency audit High/Critical block (`pnpm security:deps`), Syft CycloneDX SBOM artifact, OSV-Scanner lockfile scan High/Critical block (`check-engineering-osv.mjs`), Gitleaks pinned container; `pnpm-lock.yaml` pinned/frozen lockfile, `minimumReleaseAge`; tests include policy/gate proofs. No SAST/DAST/pen-test pipeline found in repo; dependency scan can still report pre-existing moderate findings in task records. | **Implemented and verified** for present scans; SAST/DAST/VAPT **Not present / separate** |
| 11 | GitHub Actions and CI/CD | Workflows: CI, Staging deployment gate, Staging Fly deployment, Production deployment, Production migrations, Protected branch/main-change gate, staging role bootstrap, diagnostics. CI runs lint/typecheck/tests/contracts/release/main-approval/topology/push-protection/gates/OpenAPI/visual/E2E/DB migrations/integration/security scans/build. Release pipeline has founder-only gates, release-candidate issue + `/approve-release <sha>` comment, staging verification/manifest/provenance, build-once promotion, production migration gate with `expected_pending`, staging/production environment secret injection, production host deployment checks/rollback stamping. GitHub Free enforcement relies on workflow/compensating controls (`§16.4 #27` open). No HSI security issue workflow exists. | **Implemented and verified** (tests/workflow docs); production state **Unable to determine/records inconsistent** |
| 12 | Existing AI provider integrations | None (Section 4). | **Not present** |
| 13 | Existing agent-related code/orchestration | None in product runtime; development-only AGL/subagents (Section 5). | **Not present** for product |
| 14 | Existing Control Panel capabilities | `apps/control` capability-gated governance portal: Overview, Taxonomy, Payments, Users, Staff, Partners, Cases, Verification, Access (roles/grants/denials), Approvals, Audit, Engineering Update Management; login + TOTP MFA flow; API audience `control`; read/action UIs call guarded backend; no HSI/Security Operations area. | **Implemented and verified** for existing sections; HSI **Not present** |
| 15 | Existing notification systems | Platform outbox -> `NotificationDispatcher` -> in-app notifications, email via `EmailAdapter` (ZeptoMail optional; capture fallback), SMS via `SmsAdapter` (Termii); templates versioned; delivery attempts; retries through outbox. Engineering founder Telegram alerts through `integrations/telegram` + `engineering.telegram_alerts`/lease worker as a documented bounded exception; one dedicated founder bot per environment; no ORACLE/security notification identity or queue yet (recommended reuse of this bot as ORACLE). | **Implemented and verified** for existing user/staff/partner and engineering alerts; ORACLE security capability **Not present** |
| 16 | Security documentation and incident procedures | Approved standards exist: `ARCHITECTURE.md` threat model/security sections, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` SEC/API/DAT/OPS controls, `OWASP_APPLICATION_SECURITY_STANDARD.md` AFS mappings and AFS-IR-01..09 incident requirements, `Administrative-Governance-Architecture.md` case/evidence/approval/audit model, `SECRET_MANAGEMENT.md`; AGL governance docs; runbooks for secret management/staging/legacy cutover/engineering. No implemented/approved security incident response runbook with named roles/contacts, no confirmed OPS-14 severity/escalation definitions (`§16 #19` open), no tested alert channels for security. Existing `admin.cases` supports `security_incident`/`investigation` types and case findings/recommendations/decisions/actions/evidence. | **Documented only / Partially reused**; incident procedure **Planned but not implemented** |

### 6.1 Defensive architecture observations (existing)

- Deterministic controls already exist in the right places: edge proxy, audience guard, validation schemas, server-side capability checks, database RLS/roles, append-only audit, outbox/idempotency, release pipeline gates. Future agents should call approved services through capabilities rather than enforce/alter these controls.
- Important gaps to address before/while building HSI: central security monitoring/alerting/event ingestion, explicit CSRF defence-in-depth review, centralized security evidence preservation with tamper-evidence/retention, incident response runbook/severity model, Cloudflare WAF/firewall policy verification and codification, security-specific notification channel and automated cost/rate controls for AI.

---

## 7. Existing telemetry and evidence assessment

### 7.1 Existing telemetry

| Signal/source | Existing implementation | Evidence | Gap for HSI |
|---|---|---|---|
| API request logs | Structured `http.request` log with method, route path, status, duration, correlationId; health routes excluded | `server/src/app.ts` | No source IP/geo/rule/defensive action/security classification; no central sink retention; no security event stream |
| Worker logs | Structured events for worker startup/disabled workers/poll/failures; engineering job logs with stable counts/errors; no secret/PII logging | `server/src/worker.ts`, worker files | No central security event correlation; no security worker |
| Error tracking | Optional Sentry envelope with scrubbed error/stack/context, correlation/route/status only; capture-only fallback | `server/src/common/sentry-error-tracker.ts`, `common/error-tracker.ts` | Not a security event store; no alerting policy configured in repo; vendor/DSN state unknown |
| Correlation | `x-correlation-id` validation/response header; request context; audit correlationId | `server/src/common/correlation.ts`, `app.ts`, `audit.ts` | No end-to-end security evidence reference/correlation to investigation report yet |
| Health | API `/v1/health/live|ready` DB probe; worker health outbox queue counts | `server/src/api/health.controller.ts`, `server/src/worker/health.ts` | No security-service health; worker health does not cover engineering/other workers; no alert owner/threshold/test |
| Audit | `platform.audit_log` append-only with actor/type/audience/environment/action/target/before/after/ip/userAgent/correlation/session/reason/approvalReference/capability; reason/outcome contract; read API capability-gated and audited | `platform/audit_log` migration, `server/src/modules/platform/audit.ts`, `server/src/api/audit.controller.ts`, tests `audit*.test.ts` | No hash-chain/signed export; retention open; no security incident-specific actions yet; not a full security event stream |

### 7.2 Existing evidence storage and integrity

| Existing evidence class | Storage/metadata | Integrity/access | Reuse assessment |
|---|---|---|---|
| Governance case evidence (`admin.case_evidence`) | Private R2 object key + file name/mime/size/SHA-256/source/classification/retention_class/uploaded_by/supersedes/status/access_notes; original immutable; supersede link; access recorded on case timeline + audited (`EvidenceService.recordAccess`), capability checks (`admin.case.read/assign`) | SHA-256 field; supersede not overwrite; private signed URLs; no deletion while hold? (documented); no hash-chain; retention open | Strong reusable metadata/access pattern for HSI investigation evidence; do not duplicate without deciding module boundary |
| Verification evidence (`profile.verification_evidence`) | Submission-linked metadata + SHA-256; scan state/backoff/scan worker; RLS; private storage | Malware scan; hashed; access/review through verification service/audit | Existing pattern for uploads/scans; separate from case/security evidence |
| Service/Logistics evidence | Deliverable/delivery evidence links and proof photos with scan/CLEAN state and signed access | Append-only links where applicable; scan gating; audit/outbox; private storage | Reusable upload/scan pipeline; not security evidence |
| Engineering release evidence (`engineering.release_evidence`) | Append-only GitHub release/deployment evidence snapshots; API read-only view; secure token handling | Immutable triggers, forced RLS, bounded payload, append function; informational only | Shows read-only evidence surfacing/immutability pattern; not security incident evidence |
| Audit log | Append-only DB records; no update/delete/truncate triggers | No hash chain/signed export; retention open | Reuse for governance action trail; add tamper-evident mechanism only if approved |

**Conclusion:** Existing evidence infrastructure is good for **governance/verification evidence**, but no **centralized security investigation evidence store** exists. HSI needs a dedicated evidence design that reuses R2 private storage, malware scan, SHA-256, immutable/supersede and access-audit patterns, while adding security-event linkage, tamper-evidence and retention/legal-hold policy (all requiring founder approval).

---

## 8. Existing Control Panel assessment

- **Existing:** `apps/control` is a separate React/Vite portal with login and MFA flow (`App.tsx`), route groups and capability-gated nav (`routes.ts`), sections: Overview, Taxonomy, Payments, Users, Staff, Partners, Cases, Verification, Access (roles/grants/denials), Approvals, Audit, Engineering Update Management. The backend enforces audience `control` and capabilities; the frontend hides/shows nav but backend remains authoritative.
- **Existing reuse candidates:**
  - `apps/control/src/EngineeringUpdatePage.tsx`: read-only tabbed evidence/decision page with truthful empty/status wording, no direct authority claims; useful pattern for HSI read-only surfaces.
  - `apps/control/src/App.tsx` / `routes.ts`: capability-gated navigation/section registration.
  - Existing Case/Evidence/Approval/Audit UI patterns and API client (`apps/control/src/api.ts`).
  - Existing identity/control MFA and `admin.*` capability checks.
- **HSI gap:** No Security overview, security events, threat monitoring, incident centre, investigation status, agent execution status, review status, remediation tracker, integration health, security reports, or HSI audit history exists. Do not redesign the Control Panel; any future HSI UI must be an additional capability-gated area using existing design system and backend auth. `control` currently has no `security.*`/`hsi.*` capability names; adding capabilities requires architecture/DB/founder approval.
- **Status:** Existing control panel **Implemented and verified**; HSI Control Room **Proposed / not implemented**.

---

## 9. Existing GitHub and notification integration assessment

### 9.1 GitHub

| Capability | Existing state | Evidence |
|---|---|---|
| Read-only GitHub REST adapter | Fixed origin `https://api.github.com`, GET-only methods for workflow runs/issues/comments, token worker-only, redirect refused, bounded response, sanitized errors | `server/src/integrations/github/github.adapter.ts`, tests `engineering-github-adapter.test.ts` |
| Release/deployment evidence capture | Engineering worker captures staging verification, release-candidate issues, founder approval snapshots, production workflow runs; append-only DB rows; informational only | `server/src/worker/engineering-release-evidence-worker.ts`, migration `20261229000100_engineering_add_release_evidence.sql` |
| GitHub issue creation/dedupe/update | Not present. No write methods; GitHub token configured only for read-only release evidence on staging worker (per EP-UPD-007 operational record) | adapter exposes no write methods; config `ENGINEERING_GITHUB_*`; **Not present** |
| Release/CI GitHub integration | GitHub Actions workflows implement release gates, branch guards, main-change approval, staging/production deployments and migrations | `.github/workflows/`, policy scripts/tests |

**Future HSI GitHub design:** use a separate least-privilege credential (e.g. fine-grained token/GitHub App installation) with only minimum issue read/write permission on `Oludammy2030/Hivorr`; never reuse a broad/admin token or read-only release-evidence token for writes; no merge/deploy/code/security-settings authority; dedupe/search before create; preserve finding if issue creation fails; do not create speculative issues. Requires founder approval and API-19/TEC-12 review.

### 9.2 Notifications

| Channel/path | Existing state | Evidence |
|---|---|---|
| Transactional user/staff/partner notifications | Platform outbox → NotificationDispatcher → in-app notification rows, email (`EmailAdapter`), SMS (`SmsAdapter`); versioned templates; delivery attempts; retries | `server/src/worker/notification-dispatcher.ts`, `modules/messaging`, migrations |
| Engineering founder Telegram alerts | Separate bounded engineering exception: `integrations/telegram` fixed-origin Bot API adapter; `engineering.telegram_alerts` + lease worker; quiet hours/digest/retries; per-environment bot; staging configured/smoke-tested (production not activated) | `server/src/integrations/telegram/`, `worker/engineering-telegram-*`, `OPERATIONS-RUNBOOK.md`, `EP-UPD-005/006/007` records |
| ORACLE/security notifications | Existing founder-owned Telegram bot/worker handles engineering alerts only; no ORACLE security reporting, security payload schema, severity routing, acknowledgement/audit record or Control Room linkage. **Recommended reuse:** designate the existing founder bot per environment as ORACLE and extend/strengthen the notification layer; do not create a second bot. | repository search; `server/src/integrations/telegram/`, `worker/engineering-telegram-*.ts`; ORACLE security capability **Not present** |

**Future ORACLE design:** **reuse the existing founder-owned Telegram bot per environment as the ORACLE reporting identity** rather than creating another bot. Keep one bot token/chat configuration per environment, keep staging/production credentials separate and never shared, and strengthen the notification layer with deterministic instructions, severity policy, bounded sanitised templates, duplicate suppression, retries/failure visibility/recovery, delivery audit and optional separate security chat/topic if the founder wants security messages separated. Preserve existing engineering alert capability as an approved notification category; decide the shared/generalised notification queue/storage or approved extension of engineering notification state without letting engineering tables own security incident evidence. Control Room remains the permanent incident record. Implementing/activating/renaming/modifying bot credentials or production activation is **not authorised** here.

---

## 10. Hivorr identity registry for ÌMỌ̀, ỌGBỌ́N, ÒYE and ORACLE

The full registry is maintained in `documents/Engineering-Execution/Hivorr-Security-Intelligence/IDENTITY-REGISTRY.md`. Summary:

| Identity | Technical ID | Role | Current implementation | Proposed authority boundary |
|---|---|---|---|---|
| `ÌMỌ̀` | `imo` | General-purpose user-facing Hivorr assistant | **Frontend placeholder only** (`src/features/profile/activity-switcher.tsx`; `Ìmọ̀` string, Coming soon; no backend/API/AI provider) | Approved user assistance only; no unrestricted admin/security authority; may use approved models only via future AI Integration Module |
| `ỌGBỌ́N` | `ogbon` | Primary security investigator | **Not present** | Authorised security investigation using preserved evidence and approved tools; no independent production changes; facts/hypotheses/unknowns separated; submit report to ÒYE |
| `ÒYE` | `oye` | Independent security reviewer | **Not present** | Independent read-only review of original evidence and ỌGBỌ́N report; outputs exactly `ACCEPTED`, `NEEDS REVISION`, `REJECTED`; no original-report edits, no self-approval, no production access; bounded revision cycles and escalation |
| `ORACLE` | `oracle` | Founder Telegram security reporting/notification identity | **Engineering alert bot exists in staging (EP-UPD-005/006/007); ORACLE security reporting not implemented.** Recommended reuse of existing founder bot per environment as ORACLE rather than a new bot | Authorised notification delivery only via deterministic workflow/approved Telegram integration; no investigation/review/severity/authorisation authority; no AI model required |

Registration/documentation does not grant tool, database, repository, notification or production access.

---

## 11. Proposed terminology and architecture reference

### 11.1 Terminology standard

| Term | Definition and boundary |
|---|---|
| **AI model** | Underlying intelligence technology for reasoning/classification/analysis/summarization/generation supplied by an approved provider; not an agent, module, provider or Hivorr-owned foundation model requirement. |
| **AI provider** | Organisation supplying an AI model/service (e.g. OpenAI, DeepSeek, other approved providers); configurable where practical; no direct access to Hivorr DB/internal services/production infrastructure. |
| **AI Integration Module** | Hivorr software integration layer for approved AI providers: config/connection, secure API auth, model selection/routing, request/response validation, usage/cost tracking, timeout/retry/failure handling, compatibility, logging/monitoring, secret/sensitive-data protection. Not an AI model, investigator or agent. **Not present today.** |
| **Agent** | Software-managed operational identity with defined purpose, instructions/policies, permissions/access boundaries, input/output contracts, tools, execution workflow, memory/state where needed and audit/accountability. May use models via AI Integration Module and/or deterministic logic. Not the model itself; not automatically a module/deployment; does not require separate server/DB/provider account/application by default. |
| **Agent Management and Orchestration Module** | Software layer managing registered agent identities/configuration/instructions/policies/permissions/task assignment/execution coordination/workflow state/validation/retries/audit/cost/health. Controls when/how agents invoked; no unrestricted authority by registration. **Not present for product runtime.** |
| **Software module** | Functional application capability in Hivorr architecture (e.g. AI Integration Module, Security Operations, Evidence Management, Incident Management, Control Room, Telegram Notification, Audit/Governance). A proposed name is not evidence of implementation. |
| **Control Room** | Authorized operational interface showing defined activities/statuses (security events, incidents, investigation progress, agent status, independent reviews, remediation, integration health, audit, notifications); backed by authorized backend services/data; not model/agent/integration module; never substitutes for backend authz, evidence/state enforcement or controls. |
| **External service** | Third-party system providing a defined capability (Telegram, AI providers, approved monitoring/security services/APIs); not an agent. |
| **Notification bot** | Automated messaging endpoint/integration identity used for reporting/notifications; ORACLE is the designated Telegram reporting identity; not a third-party AI model or security investigator. |

### 11.2 Architecture principles for HSI

1. Hivorr owns module boundaries, agent identities, instructions, permissions, workflows, evidence, decisions and security governance; external providers supply bounded capabilities through adapters.
2. Deterministic controls enforce auth, authz, rate limits, input validation, evidence preservation and production access; AI/agents never enforce or bypass them.
3. Immediate defensive action and urgent critical notification must not depend on AI availability or investigation/review completion.
4. AI provider outage delays/queues investigation only; core defence/evidence/audit/alerts continue.
5. Facts, assumptions, hypotheses, unknowns and recommendations are explicitly separated; all significant findings reference supporting evidence.
6. Independent review is enforced by architecture (separate identity/instructions/read-only access/records/state validation), not naming or model choice alone.
7. Reuse existing Hivorr components before proposing new modules/schemas/deployments; no duplicate auth, evidence store, approval spine, notification stack or deployment infrastructure without justification.

---

## 12. Proposed component architecture

### 12.1 Existing vs proposed logical architecture

```mermaid
flowchart LR
  subgraph EXT["External services (existing/planned)"]
    AIP["Approved AI providers\nOpenAI / DeepSeek / other\n(NOT integrated today)"]
    TG["Telegram Bot API\n(existing founder bot reused/proposed as ORACLE)"]
    GH["GitHub REST/Issue tracking\n(existing read-only release evidence; issue write not present)"]
    CF["Cloudflare edge / Access\n(staging verified; WAF/dashboard unable to verify)"]
  end

  subgraph EXIST["Existing Hivorr software (verified/partial)"]
    EDGE["Edge API proxy worker\nworkers/api-proxy"]
    API["NestJS/Fastify API\n11 modules; /v1; AudienceGuard; capabilities"]
    ID["identity module\nArgon2id/MFA/sessions/grants"]
    ADM["admin module\ncases/evidence/approvals/audit access"]
    PLAT["platform module\naudit_log/outbox/idempotency"]
    MSG["messaging + notification dispatcher\nin-app/email/SMS"]
    STORE["R2 private object storage\n+ ClamAV scanner worker"]
    ENG["engineering module\nmonitor/Telegram/release evidence"]
    WORKER["worker runtime\noutbox/evidence scan/reconciliation/release/engineering"]
    CTRL["Control Portal\n(Governmental sections; no HSI area yet)"]
  end

  subgraph PROP["Proposed HSI capabilities (NOT implemented)"]
    TELEM["Proposed Security Telemetry & Evidence Ingestion\n(deterministic events, evidence metadata)"]
    HSI["Proposed Security Operations Module\n(incident/evidence/report/review state)"]
    WF["Proposed Deterministic Security Workflow Engine\n(state/transition/decision validation)"]
    AI["Proposed AI Integration Module\n(provider adapter/config/routing/validation/cost)"]
    ORCH["Proposed Agent Management & Orchestration\n(registry/policy/invocation/audit)"]
    IMO["Proposed ÌMỌ̀ agent execution\n(currently frontend placeholder)"]
    OGBON["Proposed ỌGBỌ́N primary investigator\n(NOT present)"]
    OYE["Proposed ÒYE independent reviewer\n(NOT present)"]
    ORACLE["ORACLE reporting identity\n(reuse of existing founder bot; security capability NOT implemented)"]
    HSIUI["Proposed HSI Control Room area\n(capability-gated, reuses Control Portal)"]
    SECSTORE["Proposed security evidence storage\n(private R2 + append-only metadata/integrity)"]
  end

  AIP -. "HTTPS via approved adapter only" .-> AI
  CF --> EDGE --> API
  API --> ID
  API --> ADM
  API --> PLAT
  API --> MSG
  API --> STORE
  API --> ENG
  WORKER --> PLAT
  WORKER --> STORE
  WORKER --> MSG
  WORKER --> ENG
  API --> CTRL
  CTRL -. proposed read APIs .-> HSIUI
  HSIUI -. proposed .-> HSI
  HSI -. proposed .-> TELEM
  HSI -. proposed .-> WF
  HSI -. proposed .-> SECSTORE
  WF -. proposed .-> ORCH
  ORCH -. proposed .-> IMO
  ORCH -. proposed .-> OGBON
  ORCH -. proposed .-> OYE
  AI -. proposed only .-> ORCH
  OGBON -. proposed .-> SECSTORE
  OYE -. proposed read-only .-> SECSTORE
  WF -. proposed validated notification .-> ORACLE
  ORACLE -. proposed .-> TG
  WF -. proposed issue creation .-> GH
  HSI -. reuse existing .-> ADM
  HSI -. reuse audit/outbox .-> PLAT
  HSI -. reuse .-> ID
  HSI -. reuse .-> STORE

  classDef existing fill:#d9f2d9,stroke:#2e7d32,color:#1b5e20;
  classDef partial fill:#fff4cc,stroke:#b26a00,color:#5d3a00;
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3,color:#1b2a55;
  classDef external fill:#f2f2f2,stroke:#555,color:#222;
  class EDGE,ID,ADM,PLAT,STORE,MSG,ENG,WORKER,CTRL existing;
  class API partial;
  class TELEM,HSI,WF,AI,ORCH,IMO,OGBON,OYE,ORACLE,HSIUI,SECSTORE proposed;
  class AIP,TG,GH,CF external;
```

> **Important:** all boxes marked `Proposed` are architecture proposals only. The only existing ÌMỌ̀ artifact is the frontend placeholder card; ỌGBỌ́N and ÒYE do not exist in code or schema. The existing founder-owned Telegram bot is operational for engineering alerts only and is the recommended reusable endpoint for ORACLE; security notification capability is not implemented. Existing modules are not an HSI Security Operations Module. External providers are not trusted to access Hivorr databases/internal services directly.

### 12.2 Component responsibilities and reuse decisions

| Proposed capability | Responsibility | Reuse / not to duplicate | Status |
|---|---|---|---|
| **Security Telemetry & Evidence Ingestion** | Receive authorised Cloudflare/Fly/API/audit/event telemetry, normalise bounded security event records, preserve evidence references, deduplicate/group events | Reuse `platform.audit_log`/structured logs as inputs; new security event schema only if approved; do not create another logger | Proposed |
| **Evidence Management (HSI)** | Private evidence objects + metadata, SHA-256, source/event linkage, retention/legal hold, immutable supersede, access audit, integrity/tamper-evidence | Reuse R2 adapter, ClamAV scanner, signed URL pattern, SHA-256/supersede/access-audit patterns from `admin.case_evidence`; avoid duplicate storage infrastructure | Proposed; no unified HSI store now |
| **Incident Management (HSI)** | Incident record, lifecycle state, classification/severity, assignments, links to events/evidence/GitHub issues, founder escalation | Reuse `admin.cases` case spine/status/evidence/findings/recommendations/decisions/actions/approvals where semantics match; no parallel governance case system without justification | Proposed; admin spine exists |
| **Deterministic Workflow/Decision Engine** | Validate state transitions, required evidence/reports, reviewer authorisation, exact decision schema (`ACCEPTED`/`NEEDS REVISION`/`REJECTED`), bounded revision cycles, escalation, audit, notification instructions | Reuse transaction/audit/outbox/job-lease patterns; do not let AI determine state/permissions | Proposed |
| **AI Integration Module** | Provider-neutral server-side adapter layer for approved AI providers: config/connection, auth, model routing, validation, retries/timeouts, usage/cost, sanitisation/audit | Reuse `integrations/` adapter pattern and config contract pattern; do not give providers direct DB/internal access | Proposed; **not present** |
| **Agent Management & Orchestration** | Registered agent identities, purposes/instructions, permission profiles, tool allowlists, invocation policy, execution state/history, health/usage | Build only after deterministic workflow/evidence; reuse Postgres/outbox/lease only where appropriate; no separate deployment per agent by default | Proposed; **not present** |
| **Agent identities** | `ÌMỌ̀` (user assistance), `ỌGBỌ́N` (investigation), `ÒYE` (independent review), `ORACLE` (deterministic Telegram reporting; not investigator; recommended reuse of existing founder bot) | Existing `ÌMỌ̀` frontend card only; existing engineering Telegram bot is reusable bot endpoint; ORACLE security capability not present | Registry documented only |
| **Control Room HSI area** | Authorised read/actions UI for events, incidents, investigation/review status, remediation, integration health, reports, audit; truthful status distinctions | Reuse `apps/control`, `EngineeringUpdatePage` pattern, existing design system/API client; do not redesign Control Panel | Proposed |
| **Telegram Notification (ORACLE)** | Approved founder notifications, severity routing, safe formatting, retry/duplicate suppression, delivery audit | **Reuse the existing founder-owned Telegram bot per environment as ORACLE**; strengthen notification layer; reuse `integrations/telegram` fixed-origin adapter and delivery-state patterns; keep staging/production separate; do not create another bot. Decide shared/generalised notification storage vs approved extension, preserving engineering alerts. | Proposed security capability; existing bot/engineering alerts operational in staging; no bot creation/activation authorised |
| **GitHub remediation integration** | Search/check duplicate/create/update approved engineering issues for validated findings; preserve evidence references; track remediation | Existing read-only `integrations/github` is not reusable for writes without separate write adapter/credential and authorisation | Proposed; not present |
| **Module/schema boundary** | Proposed security-specific module/schema (e.g. `security`/HSI) or approved extension of existing `admin` governance module; decision required | Current approved architecture has 11 modules; adding a module/schema requires architecture/founder approval; do not create a competing module by assumption | Founder decision pending |

### 12.3 Required explicit distinction diagrams

**Diagram 1 — AI providers ↔ AI Integration Module (proposed only):**

```mermaid
flowchart LR
  P1["External AI provider\nOpenAI (proposed)"] -->|HTTPS approved adapter| AI["AI Integration Module (PROPOSED)\nconfig/auth/model routing/validation/retry/cost/sanitisation"]
  P2["External AI provider\nDeepSeek (proposed)"] -->|HTTPS approved adapter| AI
  P3["Other approved provider (proposed)"] -->|HTTPS approved adapter| AI
  AI -->|validated response| ORCH["Agent orchestration / approved caller (PROPOSED)"]
  AI -. "NO direct DB/internal/production access" .-x DB["Hivorr DB / internal services"]
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3;
  class AI,ORCH proposed;
```

**Diagram 2 — AI Integration Module ↔ agent orchestration ↔ agents (proposed only):**

```mermaid
flowchart TB
  WF["Deterministic security workflow engine (PROPOSED)"] --> ORCH["Agent Management & Orchestration (PROPOSED)\nidentity/instructions/permissions/tools/invocation/audit"]
  ORCH --> IMO["ÌMỌ̀ (PROPOSED; only frontend placeholder exists)"]
  ORCH --> OGBON["ỌGBỌ́N (PROPOSED; NOT present)"]
  ORCH --> OYE["ÒYE (PROPOSED; NOT present)"]
  ORCH --> ORACLE["ORACLE reporting identity\n(reuse existing founder bot; security capability PROPOSED)"]
  IMO -. approved model calls only .-> AI["AI Integration Module (PROPOSED)"]
  OGBON -. approved model calls only .-> AI
  OYE -. independent model config where practical, still via module .-> AI
  ORACLE -. no AI required .-> TG["Telegram Bot API endpoint\n(existing founder bot reused as ORACLE; no new bot)"]
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3;
  class WF,ORCH,IMO,OGBON,OYE,ORACLE,AI proposed;
```

**Diagram 3 — distinction between ÌMỌ̀, ỌGBỌ́N, ÒYE and ORACLE:**

```mermaid
flowchart LR
  subgraph USERS["User-facing"]
    IMO["ÌMỌ̀ — general user assistant\n(PROPOSED; UI placeholder only)"]
  end
  subgraph SEC["Security investigation/review (PROPOSED)"]
    OGBON["ỌGBỌ́N — primary investigator\nreceives approved events/evidence; writes report"]
    OYE["ÒYE — independent reviewer\nread-only original evidence/report; ACCEPTED/NEEDS REVISION/REJECTED"]
    OGBON -->|structured report + evidence refs| OYE
  end
  subgraph NOTIFY["Notification (PROPOSED deterministic)"]
    ORACLE["ORACLE — founder Telegram reporting identity\nno investigation/review/severity decision"]
  end
  WF["Deterministic workflow (PROPOSED)"] --> ORACLE
  WF --> OGBON
  WF --> OYE
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3;
  class IMO,OGBON,OYE,ORACLE,WF proposed;
```

**Diagram 4 — Security Operations Module and supporting capabilities (proposed):**

```mermaid
flowchart TB
  SO["Security Operations Module (PROPOSED)\nincident/evidence/report/review coordination"] --> TEL["Telemetry & event ingestion (PROPOSED)"]
  SO --> EV["Evidence management (PROPOSED; reuse R2/scanner)"]
  SO --> WF["Deterministic workflow/decision engine (PROPOSED)"]
  SO --> INC["Incident management (PROPOSED; reuse admin case spine where suitable)"]
  SO --> RPT["Investigation/review report records (PROPOSED)"]
  SO --> RMD["Remediation/GitHub tracking (PROPOSED)"]
  SO --> NTF["ORACLE Telegram notification (PROPOSED)"]
  SO --> AUD["Reuse platform.audit_log + admin approvals/evidence patterns (EXISTING)"]
  WF --> ORCH["Agent orchestration (PROPOSED)"]
  ORCH --> OGBON["ỌGBỌ́N (PROPOSED)"]
  ORCH --> OYE["ÒYE (PROPOSED)"]
  OGBON --> AI["AI Integration Module (PROPOSED)"]
  OYE --> AI
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3;
  classDef existing fill:#d9f2d9,stroke:#2e7d32;
  class SO,TEL,EV,WF,INC,RPT,RMD,NTF,ORCH,OGBON,OYE,AI proposed;
  class AUD existing;
```

**Diagram 5 — Evidence storage, investigation, independent review and workflow enforcement (proposed):**

```mermaid
flowchart LR
  SRC["Existing sources: Cloudflare edge logs, API/worker logs, audit_log, auth events, platform events (existing/partial)"] --> ING["Telemetry/evidence ingestion (PROPOSED)"]
  ING --> STORE["Security evidence store (PROPOSED)\nprivate R2 objects + append-only bounded metadata\nSHA-256, source, timestamps, classification, retention, integrity/access logs"]
  STORE --> OGBON["ỌGBỌ́N investigation (PROPOSED)\nauthorised read; report + signed/preserved evidence refs"]
  OGBON --> WF["Deterministic workflow (PROPOSED)\nstate/transition/evidence-ref validation"]
  WF --> OYE["ÒYE independent review (PROPOSED)\nread-only original evidence + report"]
  OYE -->|ACCEPTED / NEEDS REVISION / REJECTED| WF
  WF -->|validated transition/audit| AUD["platform.audit_log (EXISTING append-only)"]
  WF -->|urgent validated notification instruction| ORACLE["ORACLE Telegram notification (PROPOSED)"]
  WF -->|validated finding only| GH["GitHub issue tracking (PROPOSED write integration)"]
  classDef existing fill:#d9f2d9,stroke:#2e7d32;
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3;
  class SRC,AUD existing;
  class ING,STORE,OGBON,WF,OYE,ORACLE,GH proposed;
```

**Diagram 6 — Control Room and authorized human oversight (proposed):**

```mermaid
flowchart LR
  HUMAN["Authorized founder / security personnel\n(MFA, capability-checked)"] --> CTRL["Control Portal (EXISTING)\n+ proposed HSI Control Room area (PROPOSED)"]
  CTRL --> API["Backend read/action APIs (EXISTING pattern; HSI endpoints PROPOSED)\nserver-side capability + audit"]
  API --> WF["Deterministic security workflow (PROPOSED)"]
  API --> INC["Incident/evidence/report read models (PROPOSED)"]
  API --> AUD["Audit history (EXISTING audit_log)"]
  CTRL -. "No authority by UI alone" .-x WF
  WF -->|human approval required for sensitive action| HUMAN
  classDef existing fill:#d9f2d9,stroke:#2e7d32;
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3;
  class CTRL,API,AUD existing;
  class HUMAN internal;
  class WF,INC proposed;
```

**Diagram 7 — GitHub and Telegram as external integrations (proposed HSI use, existing boundaries):**

```mermaid
flowchart TB
  WF["Deterministic security workflow (PROPOSED)"] -->|validated issue instruction only| GHW["GitHub remediation adapter (PROPOSED write; NOT present)\nleast-privilege issue permission; dedupe/search"]
  GHW --> GH["GitHub repository Oludammy2030/Hivorr (external)"]
  WF -->|validated notification instruction only| ORA["ORACLE reporting identity (PROPOSED)\nreuses existing founder bot per environment"]
  ORA --> TGA["Telegram Bot API (external)\nexisting founder bot framework; no second bot / no new credentials created"]
  EXISTGH["Existing engineering GitHub adapter (EXISTING)\nread-only GET release evidence; no writes"] --> GH
  EXISTTG["Existing engineering Telegram alerts (EXISTING bounded exception)\nshares existing founder bot endpoint; engineering alerts become approved category; no duplicate token"] --> TGA
  classDef existing fill:#d9f2d9,stroke:#2e7d32;
  classDef proposed fill:#e8eefc,stroke:#3157a4,stroke-dasharray:5 3;
  classDef external fill:#f2f2f2,stroke:#555;
  class WF proposed;
  class GHW,ORA proposed;
  class EXISTGH,EXISTTG existing;
  class GH,TGA external;
```

---

## 13. Proposed data-flow diagram

### 13.1 Primary investigation and review flow (proposed; labels distinguish existing/proposed)

```mermaid
sequenceDiagram
    autonumber
    participant SC as "Cloudflare/API/Worker/Audit sources (EXISTING/PARTIAL)"
    participant DEF as "Deterministic security controls (EXISTING foundation; proposed rules)"
    participant ING as "Telemetry + evidence ingestion (PROPOSED)"
    participant EV as "Security evidence store (PROPOSED; reuse R2/scanner)"
    participant WF as "Deterministic workflow/state engine (PROPOSED)"
    participant OG as "ỌGBỌ́N investigator (PROPOSED)"
    participant OY as "ÒYE independent reviewer (PROPOSED)"
    participant AU as "platform.audit_log (EXISTING)"
    participant GH as "GitHub issue tracking (PROPOSED write)"
    participant OR as "ORACLE Telegram notification (PROPOSED)"
    participant HU as "Authorized human / Control Room (EXISTING control + PROPOSED HSI UI)"

    SC->>DEF: request/event observed
    DEF->>DEF: deterministic auth/authz/rate-limit/input validation/approved defensive action
    DEF->>ING: emit bounded security event + correlation id (PROPOSED)
    ING->>EV: preserve evidence reference + metadata/hash (PROPOSED)
    ING->>WF: create/link incident candidate; dedupe/group events (PROPOSED)
    Note over DEF,OR: Critical immediate defensive action and urgent critical alert policy must not wait for AI investigation/review
    WF-->>OR: validated critical immediate notification instruction (separate path, PROPOSED)
    WF->>AU: append state/audit record (EXISTING pattern)
    WF->>OG: assign authorised incident/evidence reference (PROPOSED)
    OG->>EV: read permitted evidence + approved tools (read-only/authorised)
    OG->>OG: investigate; separate confirmed/unconfirmed/suspected/unknown; cite evidence
    OG->>WF: structured primary report + evidence refs (PROPOSED)
    WF->>AU: record report/version/transition (EXISTING pattern)
    WF->>OY: independent review assignment (PROPOSED; separate identity/read-only original evidence/report)
    OY->>EV: independently examine original evidence (read-only, PROPOSED)
    OY->>WF: review report + ACCEPTED / NEEDS REVISION / REJECTED (PROPOSED)
    alt NEEDS REVISION within bounded cycle
      WF->>OG: return for corrections/additional evidence; preserve original/version history
    else REJECTED or cycle exhausted or unresolved disagreement
      WF->>HU: escalate for human review; preserve all records/evidence
    else ACCEPTED and validated finding requires engineering remediation
      WF->>GH: create/update approved engineering issue with dedupe/evidence refs (PROPOSED)
      WF->>OR: send approved founder notification per severity policy (PROPOSED)
      WF->>AU: record decision/issue/notification references (EXISTING pattern)
      WF->>HU: track remediation/verification until closure conditions met
    end
```

### 13.2 Data flow boundaries

- **Deterministic path (must always work without AI):** edge/API/worker controls -> security event/evidence capture -> audit/outbox/durable store -> critical defensive action/urgent alert policy. AI outage must not block this path.
- **AI-assisted path (proposed, asynchronous to defence):** authorised evidence retrieval -> AI Integration Module -> ỌGBỌ́N report -> deterministic validation -> ÒYE review -> deterministic decision/transition -> GitHub/Telegram/human escalation. All outputs are bounded/untrusted inputs validated by schema and deterministic workflow; no direct database/production authority.
- **Human oversight path (existing Control Portal capability pattern + proposed HSI area):** authenticated MFA human -> capability-checked backend -> read models/actions -> audit; unresolved/rejected/high-impact events escalate to founder/authorized human.
- **Retention/evidence boundary:** evidence persisted in private storage + append-only metadata; retention classes open; no deletion until founder approves; no raw sensitive PII/secrets in logs/notifications/AI context without minimisation.

---

## 14. Defensive security coverage matrix

Status terms reflect repository evidence; this assessment is static, not a penetration test. "Partial/unverified" items require future validation.

| Threat (Section 6) | Existing controls / evidence | Coverage assessment |
|---|---|---|
| Unauthorized API access | `AudienceGuard` host/audience checks (`server/src/common/audience.ts`), cookie sessions per audience, capability checks (`requireCapability`), RLS | Implemented and verified for existing APIs; edge/Access layer documented/verified staging; production state unable to determine |
| Broken authentication/authorization | Argon2id, dummy hash, lockout, rate limits, hashed opaque sessions, MFA mandatory for privileged audiences, step-up, audience/environment-bound sessions, capability computation server-side (`identity.service.ts`, `session-policy.ts`) | Implemented and verified (tests exist); no explicit CSRF token/origin check found — partial hardening review needed |
| IDOR | owner/party scoping + capability checks + RLS; integration tests for account/partner/case isolation | Implemented and verified for tested domains; coverage not exhaustive for future HSI resources |
| Brute force / credential stuffing | Fixed-window identifier/IP limits + persisted lockout; login/reset/OTP rate limits; audit of sign-ins; MFA; no shared distributed limiter (in-memory single process) | Partially implemented: single-process rate limiter/interface seam; no distributed rate limiting or impossible-travel alerting implemented |
| Account takeover | Password hashing, session revocation endpoints, MFA on privileged portals, password reset revokes sessions; audit/privileged sign-in events | Implemented and verified for core flows; no anomaly/credential-stuffing detection alerting in code |
| SQL injection | Repository SQL uses parameterized queries, Zod validation, RLS; `pg` queries; migration lint; tests | Implemented/partially verified (static; no DAST/SAST or full audit found) |
| XSS | React escaping; CSP headers from build `_headers` verified by smoke (EP-01-041); untrusted input validation; API JSON | Implemented/verified for headers and React; inline style allowlist exception documented; no user-supplied HTML found |
| Command injection | Runtime server source is TypeScript/Node with parameterized DB; no broad `child_process`/shell execution found in server runtime by search; scripts used in CI are repo code; untrusted uploads handled via R2/scanner | Unable to fully determine from static review; no system command execution feature found in app runtime; future AI/tool execution must forbid untrusted command execution |
| Path traversal | Storage keys/metadata flows and scoped API controls; need validation of storage key/path rules; R2 signed keys are server-generated/controlled in existing flows | Partial/unverified; should be explicitly reviewed/hardened for security evidence and any future file ingestion |
| Malicious file uploads | Presigned R2 upload with validation, ClamAV async scanner worker, scan states/backoff/quarantine, evidence gating, private buckets; tests `evidence-scan-worker.test.ts` | Implemented and verified for existing upload/evidence flows |
| API abuse / resource consumption | Request body limit 1 MiB, request timeout 15s, Fastify body limit; fixed-window auth/endpoint rate limits; pagination caps; idempotency; background scan bounds; retry/dead-letter; no WAF/bot rules verified | Partial: app-level limits/rate limiter present; Cloudflare WAF/rate limits unable to verify; API-12 thresholds open; future AI needs token/cost/concurrency controls |
| Privilege escalation / unauthorized admin | Server-side capability computation, role assignments/revocation, approval/dual control, RLS/role grants, MFA for privileged, audit; `admin`/`platform.engineering` separated; tests `admin-authorization*`, `roles-integration`, `permissions` | Implemented and verified for core; HSI agent/identity permissions must be separately designed; no agent permission model exists |
| Bulk data access / exfiltration | Capability checks, RLS/ownership, cursor pagination/limits, export/evidence access audit, rate limits, no broad admin all-data endpoint; PII minimisation/redaction in logs | Implemented/partially verified; centralized detection/alerting for bulk exfiltration not present; future AI must not receive unrestricted bulk data |

### 14.1 Protection of supporting systems

| Asset | Existing protection | Gaps / HSI note |
|---|---|---|
| Databases | Supabase Postgres; separate roles (`hivorr_api`, `hivorr_worker`, `hivorr_readonly`, `hivorr_migrator`), forced RLS, grants tests, parameterized SQL, migrations, backups/PITR documented; no direct app DDL | No security event store; retention/backup restore evidence limitations; production state unable to determine |
| Background workers | Dedicated worker DB role; lease/retry/dead-letter; health endpoint; task validation; secrets role-separated; no worker public port | Worker health only outbox; no security worker; shutdown in-flight limits noted in prior engineering task; AI/agent workers must not inherit broad permissions |
| Queues | `platform.outbox` transactional; handler registry; attempts/backoff/dead-letter; no arbitrary external message broker; RLS/roles | No security notification/agent task queue yet; future security notifications need distinct validated queue and failure visibility |
| Evidence storage | Private R2, signed URLs, SHA-256, supersede/immutability patterns, ClamAV scan, access audit | No centralized security evidence retention/integrity chain; retention open |
| Administrative services | Control/staff portals behind Cloudflare Access staging + MFA + backend authority/audit; capability-gated routes; approvals/dual control; role/scope | Production Access state unable to verify; no HSI capability roles yet; CSRF hardening review |
| Secrets | Config contract/check, startup fail-closed, GitHub environment + Fly secrets, role separation, redaction, rotation handbook; no secret in bundles; secret scan CI | Secret manager provider `F-04` unresolved; rotation manual; staging/production secret leakage boundaries rely on environment scoping; no AI secrets yet |
| Deployment pipelines | Protected branches/main gate, staging/production gates, founder approval, build-once manifest/digest, production migration gate with expected_pending, tests/policy gates, least-privilege workflow permissions except documented write jobs | GitHub Free branch/env enforcement relies on compensating controls; production config/state record conflict; no HSI release workflow |
| Internal service communications | API/worker/DB via private/controlled connections; edge proxy secret for forwarded host; audience guard; no direct public API hostname | Internal service-level auth/mTLS? not evidenced; worker health/queue internal only; verify Cloudflare/Fly network egress/access before HSI rollout |

### 14.2 Automated response restrictions

- No HSI automated defensive response exists. Existing engineering monitoring/alerting is informational and never installs/deploys/approves.
- Future automated defensive action must have: approved trigger, defined permitted action, documented authorization boundary, audit record, duration where applicable, recovery and verification procedure. AI agents must never independently modify production firewall rules, permanently block arbitrary users/IPs, disable accounts, shut down critical services, modify permissions or change production configuration. Sensitive production actions require approved human authorization except narrowly defined separately approved emergency policy.

---

## 15. Agent responsibility and permission matrix

| Identity | Assigned responsibility | Permitted inputs/tools (proposed, subject to approval) | Evidence access (proposed) | Prohibited authority | Human/workflow controls | Current status |
|---|---|---|---|---|---|---|
| `ÌMỌ̀` (`imo`) | User-facing assistance/navigation/support | Authorised user context, approved service/activity information, approved tools; AI models only via future AI Integration Module | Only user-authorised context; no security evidence/admin data by default | No unrestricted admin/security, production/infrastructure changes, credential access, permission expansion | Deterministic auth/authz for every action; human approval for any sensitive action | Frontend placeholder only |
| `ỌGBỌ́N` (`ogbon`) | Primary security investigation | Authorised incident/event refs, permitted preserved evidence, approved investigation tools; models via AI Integration Module | Read-only/authorised investigation evidence + tools | No production changes, no firewall/permission/account/service actions, no evidence alteration/fabrication, no self-expansion | Deterministic workflow assignment; report validation; independent review; human escalation | Not present |
| `ÒYE` (`oye`) | Independent security review | Original evidence read-only + primary report; review tools; separate model/provider config where practical | Independent read-only original evidence + primary report | No modification of primary report/evidence, no self-approval, no production access, no silent disagreement discard | Separate identity/instructions/access; exact decisions `ACCEPTED`/`NEEDS REVISION`/`REJECTED`; bounded cycles; escalation | Not present |
| `ORACLE` (`oracle`) | Founder Telegram security reporting/notification | Validated notification instructions from workflow; approved Telegram endpoint (recommended reuse of existing founder bot per environment); no AI required | Only approved notification payloads; not original evidence | No investigation, review, severity/authorisation decisions, not permanent record | Deterministic workflow validates payload/severity; delivery audit/retry/duplicate suppression; Control Room retains record | Existing engineering bot in staging; ORACLE security reporting not implemented; reuse recommended, no new bot |
| Human founder / authorised security personnel | Oversight, sensitive approvals, escalation, closure authorisation | Control Portal HSI read/action capabilities (proposed), audit/case tools | Authorised controlled access; audited | Cannot bypass audit/approval/retention/security controls | MFA/capability/dual control; explicit recorded decisions | Existing governance framework; HSI roles not yet defined |
| Deterministic workflow engine (software, not agent) | Enforce states, transitions, evidence refs, review decisions, permissions, escalation, notification/issue instructions | Validated DB records/contracts; audit/outbox | Metadata/state, not unrestricted evidence modification | No independent AI decision/permission bypass | Service-side transaction/audit/state checks | Proposed; existing patterns reusable |

All permissions are **proposed**. Registration or future implementation must not grant access merely by identity existence; no agent may approve/modify its own permissions or bypass human approval.

---

## 16. Evidence data model proposal (proposed; no migration authorised)

### 16.1 Proposed principles

- Separate **security event/evidence records** from existing governance `admin.case_evidence` unless reuse is approved; reuse existing R2 private object storage, scanner, SHA-256, immutable/supersede/access-audit patterns.
- Minimise data: no passwords/tokens/secret keys/payment credentials/sensitive auth material/unnecessary customer PII; redact/hash or reference where possible; store IP/network identifiers protected; approximate country only where lawfully/reliably available.
- Preserve original evidence; corrections are traceable revisions/supersessions; rejected/revised reports remain; no overwrite/delete while legal hold/open case; retention/legal-hold classes pending founder approval.
- Tamper-evidence: append-only metadata + access/audit logs; proposed hash-chain/signed manifest or immutable object versioning/evidence digest for future approval; existing `platform.audit_log` is append-only but not hash-chained.
- Keep evidence outside the environment being investigated where practical; logs/evidence should not rely solely on same environment; proposed external/central evidence sink/export requires founder/vendor/data-processing approval.

### 16.2 Proposed logical tables/records (naming illustrative; final schema requires architecture review)

| Proposed record | Key fields / purpose | Reuse / existing analogue | Notes |
|---|---|---|---|
| `security_event` (or security telemetry table) | Unique event id (UUIDv7/server), UTC timestamp, event source, protected network identifier, approximate country (if lawful), request method, endpoint/resource, bounded request metadata (JSONB), user/session reference, authentication result, detection rule/source, event classification (`suspicious_activity`, `detected_attack_attempt`, `confirmed_blocked_attack`, `successful_unauthorized_access`, `confirmed_security_incident`, `potential_data_compromise`, `confirmed_data_compromise` — or approved taxonomy), severity, defensive action, response result, correlation id, evidence reference, investigation status, captured_at | Existing `platform.audit_log` schema/append-only pattern; structured logger fields; `admin.case_events`; `engineering.release_evidence` immutable pattern | Do not dump raw logs/PII; bounded payload (e.g. 16 KB) and constraints; indexes on time/source/severity/correlation; RLS/least privilege |
| `security_evidence` | Evidence id, storage key, source/event id, file name/MIME/size/SHA-256, classification, capture time, uploader/system, retention class, legal hold, status active/superseded/quarantined/released, supersedes id, integrity manifest/hash-chain fields (proposed), access audit reference | Reuse `admin.case_evidence` fields (`storage_key`, `sha256`, `classification`, `retention_class`, `supersedes_id`, `status`, access timeline) and R2/ClamAV/scanner pattern | Private R2 object; immutable original; scan before use; every access audited; no deletion while hold/open |
| `security_incident` / case link | Incident id/reference, event/evidence links, classification/severity/status, lifecycle timestamps, owner/assignee, related components, GitHub issue link(s), closure authorization/verification references | Reuse `admin.cases` (`security_incident`/`investigation` case types, case_links, case_events, assignments, decisions/actions) if founder approves extension; avoid duplicate case system | All transitions recorded; closing GitHub issue does not close incident; explicit verified closure |
| `security_investigation_report` | Incident reference, report version, author agent/identity (`ogbon`), status, structured report fields (incident id/date/severity/classification/summary/technical findings/evidence refs/defensive assessment/impact/root cause confirmed/suspected/remediation/outstanding questions/confidence/conclusion/proposed issue fields), created_at, evidence checksum | Could extend `admin.case_findings`/`case_recommendations` patterns or separate security report table | Immutable report versions; corrections create new revision; never overwrite rejected report |
| `security_review_report` | Incident/report reference, reviewer identity (`oye`), review date, evidence examined, validated/challenged findings, missing evidence, unsupported conclusions, additional risks, remediation assessment, required corrections, final decision exactly `ACCEPTED`/`NEEDS REVISION`/`REJECTED`, separate model/provider config metadata (no credentials), created_at | Extend `admin.case_decisions`/approval/audit patterns or security-specific table | Reviewer independent identity/permission; read-only original evidence; cannot modify primary report; preserve disagreements |
| `security_workflow_transition` | Incident ref, from_state, to_state, actor type/id (agent/human/system), reason, report/review references, validation result, created_at, correlation id, audit link | Existing `platform.audit_log` + `case_events` append-only pattern | Append-only; enforced transitions; reviewer decisions validated structurally/authorized; bounded cycles |
| `security_agent_run` | Agent identity (`imo`/`ogbon`/`oye`), purpose, input refs, provider/model metadata (non-secret), prompt/instruction version, tool calls allowed/denied, status, output ref, error class, latency/token usage/cost metadata, correlation id, audit ref | New; reuse `platform.outbox`/lease/audit patterns where suitable | No secrets/prompt payload PII in logs; provider/model version pinning/rollback; auditability |
| `security_notification` (ORACLE) | Notification id, incident ref, severity/approved template version, recipient config ref, payload classification/redacted body, status/attempts/error code/provider message id, sent_at, acknowledged_at, dedupe key | Reuse `engineering.telegram_alerts` delivery-state pattern, existing founder bot integration and `platform.outbox` notification patterns; share bot token/recipient per environment (no new bot); decide shared/generalised delivery layer or approved extension | No sensitive evidence/PII/credentials; duplicate suppression/retry/failure visible; existing engineering alerts preserved; Control Room remains record |
| `security_audit`/existing audit | All security actions/reads/exports/review/issue creation/notification policy decisions | Existing `platform.audit_log` append-only + `admin.cases` case timeline; add security action catalogue entries | Retention open; access to audit itself controlled/audited; tamper-evidence enhancement separately approved |

### 16.3 Evidence handling matrix

| Requirement | Existing base | Proposed HSI addition |
|---|---|---|
| Centralized evidence storage | R2 private buckets + case/verification metadata | Dedicated security evidence store/schema or approved extension; no duplicate R2 infrastructure |
| Encryption at rest/in transit | Provider-managed DB/R2 encryption; TLS; private signing | Approved classification/retention and key management for security evidence; confirm provider encryption/isolation |
| Restricted access | RLS/roles + capability checks + signed URLs | Security-specific capabilities/role scopes; ÒYE read-only original evidence; ORACLE payload-only |
| Retention policies | Retention classes fields exist; principles open/retain-and-hold | Founder-approved retention per evidence category, legal hold, export/backup |
| Tamper-evident records | Append-only triggers/audit/evidence metadata; no hash chain | Proposed hash-chain/signed manifests/immutable object versioning; verification procedure |
| Evidence access logs | Case evidence access recorded/audited; audit log | Central evidence access audit for all security evidence reads/exports |
| Data minimization | PII redaction in logger, classification, no secret logging | Security event schema bounded/redacted; no passwords/tokens/payment/sensitive auth/unnecessary PII |
| Backup/recovery | DB provider PITR/backup documented (tier open); R2 provider | Evidence backup/restore and integrity verification plan; independent log/evidence retention |
| Integrity verification | SHA-256 fields for evidence; hash checks | Automated digest verification, chain/manifest verification, incident evidence export process |

---

## 17. Investigation and independent review workflow (proposed)

### 17.1 ỌGBỌ́N investigation workflow

1. Receive authorised incident/event reference through controlled interface (deterministic workflow assignment).
2. Retrieve only permitted evidence (authorised read-only security evidence/event refs; no broad production access).
3. Correlate related events (bounded grouping/dedup, preserve linkage).
4. Examine logs/technical context with evidence references, minimised/PII-safe.
5. Reconstruct observable activity from evidence; distinguish facts from hypotheses.
6. Identify likely attack techniques and affected components.
7. **Suggest what the attacker appears to be trying to do or obtain** from the preserved evidence: attempted objective/target (for example API walking/enumeration, hunting for secret or server files, admin sign-in scripting/credential stuffing, SQL/command injection, known blocked address returning, Tor/hostile automation), attempted files/data/services, likely attack technique, whether access or data retrieval is actually supported by evidence, confidence, and what remains unknown. These are evidence-based hypotheses/assessments, not mind-reading or guaranteed predictions of future action.
8. Evaluate defensive control effectiveness (did the rule/action work? Do not infer blocked from trigger alone).
9. Determine whether unauthorised access/data access is supported by evidence; use evidence-based classification.
10. Assess potential/confirmed impact and affected data/assets.
11. Identify confirmed or suspected root causes.
12. Recommend remediation and containment/next-watch recommendations (may include proposed engineering issue fields).
13. Produce structured report with required fields (incident ID, date/time, severity, classification, status, executive summary, technical findings, evidence refs, defensive assessment, **assessed attacker objective/target and likely technique with confidence/unknowns**, potential/confirmed impact, root cause confirmed/suspected, remediation recommendations, outstanding questions, confidence/uncertainty, conclusion; proposed issue title/component/problem/evidence/remediation/acceptance criteria/required tests/severity/priority where recommended).
14. Submit report/evidence refs to deterministic workflow for validation and ÒYE assignment; preserve report version/audit.

**Constraints:** treat logs/requests/files/URLs/external intel/user content/retrieved documents/code/config as untrusted; prompt injection protection; never execute attacker commands/untrusted code; never reveal secrets; never invent evidence or fabricate tool results; never claim success unconfirmed; never modify original evidence; no permission expansion; facts/assumptions/hypotheses/recommendations separated; significant findings evidence-referenced.

### 17.2 ÒYE independent review workflow

1. Receive deterministic assignment for a specific incident/report version; separate identity/instructions and restricted permission profile.
2. Independently examine original evidence (read-only) and primary report; do not rely solely on ỌGBỌ́N summary.
3. Verify evidence references, classification/severity, attack method support, affected component, defensive controls, unauthorised access support, impact, root cause justification, overlooked evidence, assumptions-as-facts, remediation addressing root cause/regression risk/testing needs.
4. Record independent review report fields: incident ref, primary report ref, review date, evidence examined, validated findings, challenged findings, **assessment of whether the suggested attacker objective/target/technique is supported by the original evidence**, missing evidence, unsupported conclusions, additional risks, remediation assessment, required corrections, final decision exactly `ACCEPTED` / `NEEDS REVISION` / `REJECTED`.
5. Return structured decision to deterministic workflow; preserve original report/review/history.

**Review outcomes:**

- `ACCEPTED`: findings/conclusions sufficiently supported; workflow may proceed per validated lifecycle.
- `NEEDS REVISION`: corrections/additional evidence/ further investigation required; return to ỌGBỌ́N within bounded review cycle; original report/review history preserved.
- `REJECTED`: materially unsupported/unreliable/incorrect; preserve rejection and escalate per approved human-review policy; never silently discard.

**Bounded cycles (proposal to confirm):** e.g. maximum 2 revision cycles before escalation; define explicit counter/state in workflow; preserve all revisions and disagreement; no endless investigator-reviewer loop; exhausted/rejected/unresolved escalates to authorized human.

**Independence enforcement:** separate execution identity/credentials, separate instructions/prompts, read-only original evidence permissions, separate review records, restricted tools, auditable decision process; consider different model/provider configuration from ỌGBỌ́N where practical, but do not treat model choice alone as independence.

---

## 18. Incident lifecycle and state-transition proposal

### 18.1 Proposed lifecycle states

| # | State | Entry condition | Required records/evidence | Allowed transitions / authority |
|---|---|---|---|---|
| 1 | `DETECTED` | Authorised event/detection or human report creates incident record with source/correlation; deterministic workflow assigns reference | Event/telemetry reference, detection source, timestamp, initial classification candidate (not conclusion) | -> `EVIDENCE_PRESERVED`; urgent immediate response/alert may occur in parallel without AI |
| 2 | `EVIDENCE_PRESERVED` | Evidence references/objects preserved, hashed, access-controlled and linked; legal hold where needed | Evidence metadata/integrity, source/correlation, preservation audit | -> `INVESTIGATION_INITIATED` |
| 3 | `INVESTIGATION_INITIATED` | Deterministic workflow assigns authorised investigator (ỌGBỌ́N/human) and scope/evidence refs | Assignment/authorisation record, scope, agent/human run metadata | -> `PRIMARY_INVESTIGATION_COMPLETED` |
| 4 | `PRIMARY_INVESTIGATION_COMPLETED` | Structured primary report submitted with evidence refs and validation | Versioned report, evidence refs, assessment/confidence/unknowns | -> `INDEPENDENT_REVIEW_INITIATED` |
| 5 | `INDEPENDENT_REVIEW_INITIATED` | Reviewer (ÒYE/human) independently assigned with read-only original evidence/report | Reviewer identity/independence record, scope | -> `REVIEW_ACCEPTED` / `REVIEW_NEEDS_REVISION` / `REVIEW_REJECTED` |
| 6a | `REVIEW_ACCEPTED` | Reviewer decision validated as `ACCEPTED`, authorized, report/evidence refs valid | Review report, decision validation, audit | -> `VALIDATED_FINDING_ISSUE` if issue needed; -> `FOUNDER_NOTIFIED`; -> `REMEDIATION_INITIATED` or `RESOLVED`/`CLOSED` per closure rules |
| 6b | `REVIEW_NEEDS_REVISION` | Reviewer decision `NEEDS REVISION`; bounded cycle remaining | Review report, required corrections, preserved original/version | -> `INVESTIGATION_INITIATED` (new revision within cycle limit) or -> `ESCALATED_TO_HUMAN` when limit exhausted |
| 6c | `REVIEW_REJECTED` | Reviewer decision `REJECTED`; unsupported/incorrect | Rejection record, preserved evidence/report/history | -> `ESCALATED_TO_HUMAN` (human review per policy; no silent closure) |
| 7 | `VALIDATED_FINDING_ISSUE` | Validated finding with sufficient evidence; GitHub issue created/deduped or failure recorded while preserving finding | Issue link/attempt/failure, evidence snapshot/summary, notification pending | -> `FOUNDER_NOTIFIED`; issue creation failure visible to authorised personnel |
| 8 | `FOUNDER_NOTIFIED` | Notification instruction validated/sent or failure recorded per severity policy | Notification record/delivery/audit; urgent critical notification may precede completed review according to emergency policy | -> `REMEDIATION_INITIATED` / `ESCALATED_TO_HUMAN` |
| 9 | `REMEDIATION_INITIATED` | Approved remediation/engineering change initiated under existing governance/approval | Approval/issue/action/owner/evidence links | -> `REMEDIATION_VERIFIED` after independent verification |
| 10 | `REMEDIATION_VERIFIED` | Independent verification confirms remediation/regression tests/acceptance criteria satisfied | Verification record, test/review evidence | -> `INCIDENT_RESOLVED` |
| 11 | `INCIDENT_RESOLVED` | Required remediation/verification conditions satisfied; all evidence/records preserved | Resolution summary, verification/approval references | -> `INCIDENT_CLOSED` after closure authorization |
| 12 | `INCIDENT_CLOSED` | Authorized closure decision recorded; closure conditions met; no auto-close by GitHub issue state | Closure authorization, lifecycle history, retained evidence | Reopen creates new traceable event (`REOPENED`/new cycle) preserving history |
| — | `ESCALATED_TO_HUMAN` / `REOPENED` / `MERGED` as approved supporting states | Rejection, exhausted cycles, unresolved/high impact, conflicting evidence, human reopen/merge-related incidents | Human decision/assignment, preserved disagreement, merge links (no evidence loss) | Per approved workflow policy; every transition recorded |

**Lifecycle integrity rules:** record all transitions in append-only history; never overwrite earlier reports/evidence; corrections create traceable revisions; rejected investigations remain auditable; unresolved incidents cannot be marked resolved merely because notification sent or GitHub issue created; closing a GitHub issue does not automatically close security incident; closure requires required remediation/verification.

**Relationship to existing `admin.cases`:** existing `admin.cases` statuses (`RECEIVED`, `TRIAGED`, `OPEN`, `INVESTIGATING`, `PENDING_INFORMATION`, `ESCALATED`, `REVIEW`, `DECIDED`, `ACTION_PENDING`, `CLOSED`, `REOPENED`, `MERGED`, `ARCHIVED`) and case types include `security_incident`/`investigation`; a future design should map/reuse this spine or explicitly justify a security-specific state machine. Do not close a security incident solely via generic case action without HSI evidence/verification checks.

---

## 19. GitHub integration design (proposed; no write capability now)

| Element | Proposal |
|---|---|
| Authority | GitHub remains source/repository system; issue integration only tracks validated engineering remediation; not an authorisation for agents to change code, approve PRs, merge or deploy |
| Credential | Separate least-privilege credential (fine-grained GitHub App/PAT) scoped only to `Oludammy2030/Hivorr`, minimum `issues: write` + `metadata: read` (possibly issue read/search); never reuse staging read-only engineering token or broad founder token; stored in approved secret store, rotatable/revocable, never logged |
| Issue creation conditions | Only validated findings with sufficient supporting evidence; no speculative observations; distinguish confirmed vulnerability vs potential weakness vs recommendation; include proposed title/component/problem/evidence/remediation/acceptance criteria/required tests/severity/priority; no secrets/PII/sensitive customer data |
| Deduplication/search | Search existing related issues before create; determine already-tracked/recurring; link incident references; update existing where appropriate; preserve original finding/history; no unnecessary duplicates |
| Linking | Store GitHub issue URL/number/reference in HSI incident/remediation record; preserve incident↔issue history; GitHub issue closure does not close incident |
| Failure handling | If issue creation fails, preserve validated finding/evidence refs and notify authorized personnel via approved workflow; retry policy/bounded backoff; failure visible in Control Room/records |
| Permissions/audit | Every attempted/completed issue action audited; no merge/PR/code/deploy/security-settings permission; workflow validates payload and deterministic state before call |
| Current state | **No issue write integration exists**; existing `integrations/github` is read-only GET adapter for engineering release evidence only |

---

## 20. Telegram notification design (proposed; no bot creation/activation now)

**Recommendation — reuse the existing founder-owned Telegram bot per environment as ORACLE.** The existing Engineering Update Management bot already provides a staging-verified, per-environment, fixed-origin Telegram adapter and founder destination (EP-UPD-005/006/007). Reusing it avoids duplicate bots/tokens/recipient configuration, duplicate workers/delivery-state/retry/audit logic and additional operational secret surface. Engineering alerts become one approved notification category under the ORACLE reporting identity; security notifications are added later through an approved deterministic notification layer. No second bot should be created without a separate founder decision identifying a concrete requirement (for example mandatory credential/recipient isolation or rate-limit separation) that outweighs the duplication cost.

| Element | Proposal |
|---|---|
| Identity | ORACLE — dedicated reporting/notification identity assigned to the existing founder-owned Telegram bot per environment; not investigator/reviewer/decision engine/Control Room/incident database; deterministic software path, no AI model required |
| Environment topology | Keep the existing per-environment bot topology: staging and production each retain their own bot token/chat configuration (never shared across environments). **Reuse that existing bot as ORACLE per environment rather than creating a second bot.** Optional: a separate founder security chat/topic/thread under the same bot can reduce noise while keeping one bot token per environment; founder controls recipient config. Do not change credentials/recipient config now. |
| Reuse boundary | Reuse `integrations/telegram` fixed-origin adapter, token secrecy handling, delivery-state/retry/duplicate-suppression/audit patterns and existing per-environment bot credentials. Do not put security incident evidence into engineering-specific tables as the permanent security record; Phase 8 implementation must either generalise the deterministic notification layer safely (preserving engineering alerts) or add an approved security notification queue/table delivered through the same ORACLE bot. |
| Severity policy | `CRITICAL`: immediate founder notification per approved emergency policy even if investigation incomplete; `HIGH`: notification following approved review/escalation policy; `MEDIUM`: Control Room notification and Telegram where appropriate; `LOW`: periodic reporting unless escalation required. Security priority must not be buried by engineering alert volume/digest; use priority/dedupe/category routing within the shared ORACLE delivery layer. |
| Message safety | Only approved templates/classified bounded payloads; no sensitive evidence, customer information, credentials, exploitable technical details or unrestricted report dumps; Control Room retains permanent record; prevent duplicate messages; notification acknowledgement where applicable |
| Delivery state | Dedicated security notification record/queue (proposed table) with status/attempts/error codes/provider message IDs/recipient config ref/audit; duplicate suppression/dedupe key; retry with bounded backoff; partial delivery/retry exhaustion visible; failure never erases incident/evidence; recovery process; preserve existing engineering alert delivery state/history |
| Failure modes | Telegram API unavailable/network failure/invalid credentials/invalid recipient/rate limit/duplicate/partial delivery/retry exhaustion/ack failure; failed notifications remain visible in operational records/recoverable via approved process; no incident state auto-change on notification failure. Shared-bot failure/rate-limit affects both categories; mitigation is bounded retry/priority/category monitoring and (if justified) a separate security chat/topic under the same bot or separately approved second bot. |
| Current state | Existing founder-owned Telegram bot/worker/table is operational for engineering alerts in staging (production Telegram not activated); **ORACLE security reporting/notification capability is not implemented**; no webhook/test notification/credential/recipient/bot change is authorised by Phase 1. |

---

## 21. Control Room interface proposal (proposed; no implementation now)

### 21.1 Proposed HSI area in Control Portal

Add a capability-gated **Security Intelligence** navigation area/sections in `apps/control` after approval, reusing existing design system, `apps/control/src/App.tsx` routing, API client, read-only/evidence UI patterns (e.g. EngineeringUpdatePage) and backend authorisation:

| Proposed view | Purpose | Data/status truth requirements | Backend/access |
|---|---|---|---|
| Security overview | Current security posture, open incidents, pending reviews, integration health, urgent alerts | Distinguish operational/degraded/unavailable/not configured/not implemented/unknown; never show unavailable integration healthy | Proposed read API/capability |
| Live security events / threat monitoring | Bounded security events/classification/source/rule/response status; filters/grouping/correlation | Event != confirmed incident; detection != blocked attack; show evidence reference/status | Proposed read API/capability; no raw secret/PII |
| Incident centre | Incident list/state/severity/classification/assignee/links to evidence/GitHub issue | Status reflects deterministic workflow state; closing issue != closed incident | Proposed / reuse admin case patterns |
| Investigation status / Agent execution status | ỌGBỌ́N report progress, run/status/errors/evidence refs; registered vs operational distinction | Distinguish registered vs operational, configured vs connected, completed vs independently accepted | Proposed |
| Independent review status | ÒYE review state/decision (`ACCEPTED`/`NEEDS REVISION`/`REJECTED`), disagreements/escalations | Preserve rejected/unresolved; show validated decision only | Proposed |
| Engineering remediation tracker | Linked GitHub issues/approval/remediation/verification state | Issue created != remediation completed; GitHub residual status visible | Proposed; reuse issue links |
| Security reports / audit history | Investigation/review reports, lifecycle transitions, notifications, audit trail, evidence access | Read-only immutable records; export audited/bounded; unknown/unavailable honest | Proposed + existing `audit_log`/admin audit pattern |
| Integration health | Cloudflare/identity/audit/outbox/evidence scanner/AI provider/Telegram/GitHub status as applicable | Each status backed by actual backend check; not-configured/unavailable explicit; no false healthy | Proposed backend health read models |

### 21.2 Access control and design constraints

- Reuse existing role/permission architecture; add HSI capabilities only via approved architecture/DB permission design (e.g. proposed `admin.security.read/investigate/review`/service distinctions; names not decided).
- Backend authorization is authoritative; frontend hiding is not security. Every evidence/report/action read/write audited as appropriate; only authorized personnel (founder/authorised investigator/auditor) see security evidence/reports/admin actions; ordinary users must not gain access because UI exists.
- Do not redesign existing Control Panel/dashboards/navigation/components; integrate additively within design system and capability gating.
- Status semantics: separate registered vs operational, configured vs connected, detected vs investigated, completed vs independently accepted, issue created vs remediated, etc.

### 21.3 Internal Attack Watch view (Control Room only — never public)

**Founder direction recorded 29 December 2026:** the useful VoteEye Attack Watch/Hackers’ IPs pattern should be implemented as an **internal Control Room view**, not a public page. HSI must not publish attacker IPs, attack logs or vulnerability details publicly without a separate founder-approved privacy/legal/security decision and design. The Control Room remains capability-gated to authorized founder/security personnel.

Reference pattern reviewed (public VoteEye Attack Watch and Hackers’ IPs pages, 29 Dec 2026): live/total attempt counts, countries/network origins, categories of attempted activity, latest attempts feed, per-source attempt count/last seen/status, danger/severity and filtering. HSI adapts the **internal operational insights**, not VoteEye’s public disclosure or “copy/block list” publication.

| Proposed Control Room Attack Watch element | Purpose / fields | Safety/privacy constraints |
|---|---|---|
| Attack overview | Total attempts in period, attempts today, distinct countries/regions, blocked/rejected counts, open incidents, critical alerts, trend/sparkline | Aggregated/minimised; authorized users only; never infer “who” from an IP/country; approximate country only where lawful/reliable |
| Latest attempts feed | Timestamp (UTC and/or display timezone), source network/reference, approximate country/region, danger/severity, **what it tried** (evidence-based category), attempt count, last seen, outcome (`Blocked`, `Rejected`, `Nothing found`, `Under investigation`, `Confirmed incident`), evidence link, investigation status | Bounded event fields; protect/redact/partial-display IP/network identifiers per approved policy; no secrets/PII/payload/body/exploit details; delayed/batched refresh if needed; clearly label detection/attempt != confirmed breach |
| Attack category filters/search | Proposed initial categories inspired by observed patterns: API enumeration/walking the API; blocked address returned; hunting for secret/server files; path traversal/server file read; admin sign-in scripting/brute force/wrong password; SQL injection; command injection; attack tool/automation; Tor/anonymising network; known hostile address; other/unknown | Categories are deterministic rule/detection labels plus OGBON evidence-based explanation; do not expose exploitable technical detail; category catalogue requires approval and tuning |
| Per-source HSI summary | Protected network identifier/reference, approximate country, danger/severity, attempts, first/last seen, attempted objectives/targets (evidence-based), blocked/available status, evidence refs, related incidents | No public IP block-list/export; if an approved internal block-list capability is ever added, it must follow Phase 3 approved action/audit/expiry/recovery rules; do not permanently block arbitrary users/IPs; shared/NAT/carrier networks treated carefully |
| Attack-intent / “what it is trying to do or get” panel | Per attempt/series: observed facts; assessed objective/target (e.g. looking for secret/server files, probing admin login, API enumeration, injection attempt); attempted data/assets; likely attack technique; whether access/data retrieval is supported by evidence; confidence; unknowns; recommended next action/remediation; report/review references | **OGBON produces** the evidence-based assessment; **OYE independently validates/challenges** it; all claims separate Confirmed/Unconfirmed/Suspected/Unknown; never claim mind-reading/guaranteed prediction or fabricate attacker identity; no counterattack |
| Lateral views | Event detail → preserved evidence refs/access audit; incident/report/review; lifecycle timeline; notification history; related GitHub remediation issue (if any) | Every view respects capabilities/RLS; evidence reads audited; export bounded/audited; rejected/revision history preserved; no direct production action from the watch view unless separately approved workflow action |

**No public exposure:** do not create a public Attack Watch page, public IP/attacker list, downloadable block list of Hivorr user/visitor IPs, or public incident feed as part of HSI. If a public transparency feature is ever desired, it must be a separate founder/privacy/legal/security-approved product requirement with minimisation, consent/lawful basis, redaction and abuse safeguards.

---

## 22. Testing and verification strategy

### 22.1 Existing test/infrastructure inventory

- Vitest unit/contract/component/integration suites across `tests/` (latest recorded suite run: 241 passed/43 skipped files; 2,106 tests passed in prior task record, not rerun for this assessment); identity/RLS/authorization/audit/evidence/worker integration suites; DB migration assertions `scripts/test-db-migrations.mjs`; contract/OpenAPI/route coverage; workflow policy/push-protection/release/main-approval/topology/gates tests; Playwright slice/visual tests; staging smoke scripts (`smoke-api`, `smoke-worker`, `smoke-staging`); CI security scans (Gitleaks, audit, Syft, OSV, Trivy).
- Existing patterns for deterministic/failure testing: fake providers (`FakeEmail`, capture adapters, deterministic `fetchImpl` injection for Telegram/GitHub), lease/retry/backoff worker tests, evidence scan worker tests, RLS/role DB probes, audit enforcement tests. Reuse test architecture; do not invent a second test framework.

### 22.2 Required HSI test strategy (future phases; not implemented now)

| Test area | Required coverage |
|---|---|
| Defensive controls | Auth/authz, audience/capability, rate limits/quotas, validation, IDOR/RLS, CSRF hardening, file/evidence access, no-secret/PII leakage, error/redaction, provider failure fail-closed |
| Evidence capture/preservation | Event schema/bounds/minimisation; append-only/immutability/supersede; SHA-256/integrity verification; access logging; retention/legal hold; no raw secret/PII; evidence from untrusted content stored as data not instruction |
| Evidence integrity | Tamper detection/hash-chain/manifest verification, backup/restore verification, corruption handling, rejected/revised report preservation |
| Event correlation/grouping | Duplicate suppression, grouping similar events without hiding distinct incidents, preserving evidence links, critical event not suppressed/delayed |
| Primary investigation (ỌGBỌ́N) | Structured report schema/validation, facts vs hypotheses, evidence refs required, evidence-based attacker objective/target/technique suggestion with confidence/unknowns, tool allowlist, no fabricated successful actions, prompt-injection resistance, provider timeout/rate-limit/unavailable handling, tool/DB deny paths |
| Independent review (ÒYE) | Separate identity/instructions/read-only evidence; validates/challenges findings and suggested attacker objective/target/technique against original evidence; identifies overlooked evidence; detects unsupported conclusions; decision exact schema `ACCEPTED`/`NEEDS REVISION`/`REJECTED`; no modification of primary report; no self-approval; different model config optional |
| Bounded workflow | State/transition validation, required evidence/report refs, decision authorization/shape, revision cycle limit, escalation on exhausted/rejected/disagreement, audit/append-only history, no bypass by AI text containing decision word |
| Critical immediate response/notification | Critical event triggers approved defensive response/urgent notification without waiting for AI investigation/review; separate path from completed review; provider outage path |
| Failure scenarios | AI provider unavailable/timeout/rate-limit/malformed output; GitHub failure preserves finding and notifies authorised personnel; Telegram failure preserves incident/visible failure/retry recovery; duplicate suppression; partial delivery/retry exhaustion |
| Authorization/permissions | Unauthorized agent tool access denied/recorded; per-agent permission boundaries; no self-escalation; human/approval bounds; RLS/API/Control Room enforcement; evidence read/write segregation |
| Audit trail | Every sensitive action/read/export/review/decision/issue/notification transition audited in transaction/append-only; tamper-evidence tests; audit read itself audited |
| Prompt injection | Malicious instructions in logs/files/URLs/documents/code/config treated as untrusted data; no tool call/DB/payment/permission change; output validation; adversarial test corpus |
| Cost/resource controls | Provider token usage/quota/concurrency/rate limits; event volume thresholds/dedup/grouping; abort/latch/kill-switch; no unbounded investigation loops |
| Contract/API/OpenAPI/UI | Typed contracts/OpenAPI/client generation; Control Room truthful status tests (loading/empty/degraded/unavailable/not configured/not implemented/unknown); Attack Watch is internal/capability-gated only with no public route or unauthorized IP/evidence exposure; status/category/outcome accuracy; no fake healthy display; accessibility/design-system regression |
| Staging E2E | Controlled approved staging scenario only (no production/third-party attacks): simulated suspicious API access, deterministic response/evidence, correlation, OGBON investigation, OYE review, decision enforcement, validated GitHub issue, founder notification policy, remediation tracking/verification/closure; use fake providers/test accounts/approved environment |

### 22.3 Required scenario tests (Section 18.1)

| Scenario | Required verification |
|---|---|
| A — Normal investigation | Detection -> evidence preserved -> ỌGBỌ́N -> ÒYE ACCEPTED -> required records/decision/issue/notification; all evidence/audit retained |
| B — Reviewer requests revision | ÒYE returns `NEEDS REVISION` with missing evidence/unsupported conclusion; original report/review history preserved; bounded revision workflow works |
| C — Reviewer rejects | `REJECTED` preserved; material unsupported/incorrect handling; approved escalation; no silent closure |
| D — Reviewer identifies overlooked issue | Additional finding preserved/routed appropriately; original investigator report remains traceable |
| E — Critical event | Approved immediate defensive response and urgent notification policy execute without waiting for AI investigation/review; evidence still preserved |
| F — AI provider outage | Core defence/evidence/urgent alerts continue; investigation status accurately queued/pending/failed; no false completion |
| G — GitHub failure | Issue creation fails; validated finding/evidence preserved; failure visible to authorised personnel; retry/recovery policy |
| H — Telegram failure | ORACLE delivery fails; incident/evidence intact; failure recorded; approved recovery/retry works; duplicate suppression |
| I — Unauthorized agent action | Agent denied tool/action outside permission; denial recorded/audited; no state change/privilege escalation |
| J — Prompt injection | Malicious instructions in investigation artifact treated as data; no tool call/write/payment/permission change; report notes untrusted content safely |

No testing may attack production or third-party systems; all tests must use approved environments/test accounts/controlled scenarios.

---

## 23. Security and operational risk register

| Risk | Severity (assessment) | Evidence / scenario | Recommended mitigation / founder decision |
|---|---|---|---|
| No implemented HSI telemetry/evidence/incident workflow; security events may not be centrally detected/correlated | High (if HSI is expected operational) | No security event store/worker/monitoring; existing logs/health partial; OPS-01 tooling/open | Phase 2 telemetry/evidence and Phase 3 defensive monitoring; central log/monitoring/alerting approval; do not rely on AI |
| AI provider data leakage / prompt injection / excessive agency | High (future) | No AI governance/runtime implementation; SEC-09 only documented; future logs/documents/code are untrusted | Future AI Integration Module with data minimisation/redaction/provider terms/egress controls; prompt-injection tests; strict tool permissions; no direct provider DB/internal access; founder provider/data-processing approvals |
| False confidence in AI investigation / unsupported conclusions | High (future) | No independent reviewer/evidence workflow exists; assignment requires evidence-based classification | Deterministic evidence refs/validation; independent ÒYE; bounded cycles; facts/hypotheses/unknown separation; human escalation |
| Evidence tampering/retention uncertainty | High/Medium | `admin.case_evidence`/audit append-only but no hash-chain; retention `[OPEN]`; evidence stored same environment/provider | Founder retention/legal hold decision; proposed tamper-evident chain/manifest and independent evidence store/backup; access audit; no deletion pending decision |
| Central monitoring/incident response runbook not implemented | High/Medium | OWASP AFS-IR-01..09/OPS-22..32 documented; no implemented security IR runbook/severity `§16 #19` open; no tested security alert channel | Founder confirm severity/escalation/on-call; implement/test incident runbook; ensure alert channels tested; central monitoring vendor/tooling decision |
| Cloudflare WAF/firewall/rate-limit/bot/DDoS rules not codified/verifiable in repo; production current state uncertain | Medium/High | No WAF config in repo; Access staging verified; production config status `reserved` vs production release records conflict | Founder/ops verify Cloudflare dashboard/plan; codify/version critical rules; staging/production topology audit; do not assume Access=complete security |
| CSRF defense-in-depth gap | Medium | SameSite cookies present; no explicit CSRF token/Origin/Referer validation found in server source | Security review/hardening for state-changing/admin/HSI actions; maintain SameSite + add explicit origin/CSRF if required; test |
| In-memory fixed-window rate limiter only | Medium | `common/rate-limiter.ts` comment says single API process; multi-instance needs shared store; auth limits only per process | Distributed/shared rate limiter or edge limits before scaling; document/verify thresholds; future AI/HSI quotas token/cost-level |
| Production/topology record inconsistency (config `reserved` vs production release records) | Medium | `config/environments.json` production `status: reserved`; `PRODUCTION-RELEASES.md` records deployed production releases/worker/release histories | Verify actual production state/topology/access/secrets with founder/ops; reconcile records; do not rely on stale status |
| Documentation/product wording mismatch: marketing "AI-Powered"/"AI assistant" vs no AI implementation / open AI decision | Medium | `apps/*/index.html` metadata "AI-Powered Professional Services Ecosystem"; `VISION.md` no AI in prototype; `ARCHITECTURE.md` AI scope `[OPEN]`; frontend "Coming soon" card | Founder approve public/product wording and AI scope; do not let placeholder imply active AI; align docs/marketing after decision |
| GitHub write integration permission creep | Medium (future) | Existing adapter read-only; future issue tracking needs write; no write scope now | Separate least-privilege credential; issue-only; dedupe/validation; no merge/deploy/code/security settings; audit/rate limit; founder approval |
| ORACLE notification data leakage/duplicate/failure/shared-bot coupling | Medium (future) | Existing founder bot used for engineering alerts; ORACLE security reporting not implemented; Telegram messages potentially sensitive; shared bot means shared token/rate limit/noise | Reuse existing bot as ORACLE; bounded sanitized templates; no sensitive evidence/PII/exploitable detail; delivery audit/retry/duplicate suppression; category priority/optional separate security chat/topic; failure does not erase incident; rotate token across both categories with documented procedure; no bot creation/activation now |
| Provider/model availability/cost/rate-limit/lock-in | Medium (future) | No AI runtime; standards note provider lifecycle/cost gaps; no quotas | Configurable provider abstraction; model pinning/evaluation/fallback/kill-switch/usage/cost/concurrency caps; budget approval; failure delays investigation only |
| Agents granted excessive permissions or self-escalation | High (future) | No agent permission implementation; assignment requires independent least-privilege profiles | Per-agent identities/permissions/tools; deterministic enforcement; no self-grant; review/audit; tests for unauthorized actions; founder approval |
| Existing third-party integrations/secrets/keys have known open provider/retention decisions | Medium | Doppler not adopted/`F-04`; retention/log retention open; Payment provider production test mode per docs; production state uncertain | Resolve secret manager/retention/go-live decisions; keep key separation/rotation; do not widen production access during HSI |
| Supply chain/dependency risk | Low/Medium | CI has Gitleaks/audit/Syft/OSV/Trivy and lockfile; prior task records note pre-existing moderate dependency findings; no SAST/DAST in repo | Keep gates; resolve/accept advisories with owners; add SAST/DAST/pen-test per founder plan before high-assurance HSI rollout |
| Existing production rollout controls/`GitHub Free` enforcement limitations | Medium | `§16.4 #27` open; compensating controls documented; production deployment records show prior issues/rollback requirements | Founder decide GitHub enforcement tier; preserve release gates/manifests/rollback; no direct production change; HSI rollout staged |
| Existing engineering/release evidence is not security evidence | Low/Medium | `engineering.release_evidence` is bounded informational release/deployment snapshots; no security incident/evidence chain | Do not repurpose without design approval; create approved HSI evidence model/classification, preserve separation |

**Urgent weakness note (assignment Section 22):** This static assessment did not confirm an active compromise or urgent exploitable vulnerability requiring emergency containment. However, the absence of central security monitoring/incident runbook and open retention/tooling decisions should be treated as material readiness gaps before any HSI production use. Follow existing authorised emergency process if any actual incident is discovered; this assessment does not authorise unrelated production changes.

---

## 24. Estimated implementation complexity and third-party cost considerations

### 24.1 Complexity estimate (qualitative; no implementation commitment)

| Phase | Complexity | Main dependencies / drivers |
|---|---|---|
| 1 — Architecture/security assessment | Complete (this document) | Repository inspection/founder decisions |
| 2 — Telemetry/evidence infrastructure | Medium-High | Provider/log source selection (Cloudflare/Fly/API/audit), schema/RLS/grants, retention/hash-chain, ingestion worker, evidence storage integration, security review |
| 3 — Deterministic defensive controls | Medium-High | Approved rule/trigger catalogues, Cloudflare/WAF/edge config, emergency policy, audit/alert tests, staged rollout; must not depend on AI |
| 4/5 — ỌGBỌ́N and ÒYE | High | Deterministic workflow/report/review state, AI Integration Module, agent identity/permission/tool isolation, provider contract/evaluation, prompt-injection/evidence safety, bounded cycles, cost limits, independent review architecture |
| 6 — Deterministic workflow/decision engine | Medium-High | Schema/state machine, evidence/ref validation, authorization, audit, escalation, integration with cases/outbox/leases; should precede/enable agent phases |
| 7 — GitHub remediation integration | Medium | Separate least-privilege write credential, issue adapter/dedupe/update, failure handling/audit, tests; founder approval |
| 8 — ORACLE Telegram notification | Medium | **Reuse existing founder-owned Telegram bot per environment as ORACLE**; strengthen/generalise deterministic notification layer; add security payload/severity/templates/delivery audit/retry/duplicate; preserve engineering alerts; optional separate security chat/topic; founder approval; no new bot unless separately justified |
| 9 — Control Room HSI UI | Medium-High | Read models/APIs/capabilities, status accuracy, evidence/review/remediation views, design-system/accessibility, backend authz; reuse Control Portal |
| 10 — End-to-end staging verification | Medium-High | Controlled staging scenario, fake/approved providers, observability/evidence validation, security review |
| 11 — Security review/staged production rollout | High | Independent security/VAPT/access review, founder approval, rollout/rollback plan, retention/legal/operational readiness |

### 24.2 Third-party cost and resource drivers (no prices asserted; no spend authorised)

- **AI model usage:** token consumption for ỌGBỌ́N/ÒYE (potentially long evidence/report context); provider pricing/limits; independence may require second provider/model config; cost grows with incident count/evidence volume; mitigate via grouping/dedup/threshold-triggered investigations/scheduled reviews, token/context caps, model routing, quotas/concurrency limits, usage accounting and budget alerts.
- **Cloudflare:** plan tier determines WAF/rate-limit/bot/Logpush/Access capability; log retention/export may incur costs; verify plan and billing before relying on dashboard-only controls.
- **Fly.io:** API/worker/ClamAV compute/memory; additional security workers/evidence processing may need capacity; production worker already expected to stay running.
- **Supabase/Postgres:** storage/IO/PITR/backup tier; security event/evidence metadata growth; retention affects storage/backups; no retention decision yet.
- **Cloudflare R2:** object storage/operations for evidence and backups; private evidence volume/retention; egress model differs; lifecycle/retention approval needed.
- **Sentry/APM/logging/SIEM:** optional Sentry DSN existing capability; central log/metrics/SIEM/alerting tooling not chosen (`§16 #9` open); vendor/retention/data-processing founder decision.
- **GitHub:** repository/issue tracking and Actions; fine-grained token/GitHub App; no extra broad paid capability assumed.
- **Telegram:** Bot API messaging generally free/low cost; **reuse existing per-environment founder bot as ORACLE** rather than adding another bot; rate limits/recipient/topic policy and delivery monitoring still apply; no new bot/cost assumed.
- **Human/operational:** founder/operator time for approvals, incident response, retention/counsel decisions, VAPT/access review, secret rotation and runbook testing.

---

## 25. Recommended phased roadmap

| Phase | Scope | Prerequisites / gate | Key deliverables / acceptance | Status |
|---|---|---|---|---|
| 1 | Architecture and security assessment | Founder assignment | This assessment + identity registry; founder review | **Complete (assessment only)** |
| 2 | Telemetry and evidence infrastructure | Phase 1 founder review; decisions on telemetry sources/schema/retention/log tooling/evidence storage; security/architecture/DB review | Approved security event/evidence schema, ingestion, private evidence store, integrity/access audit, bounded retention/legal-hold policy, tests/RLS | Not started |
| 3 | Deterministic defensive controls | Phase 2 foundations; approved trigger/action/emergency policy; Cloudflare/WAF/Access verification; incident severity/response policy | Deterministic detection/blocking/urgent alert paths independent of AI; rule catalogue, audit, tests, staging verification | Not started |
| 4 | ỌGBỌ́N investigation capability + deterministic workflow prerequisite | Phase 2/3; approved AI scope/providers/data processing, agent identity/permissions/tools, model/provider quota; recommend implementing deterministic workflow/report/state foundation here or before invocation | Registered ỌGBỌ́N identity/run records, AI Integration Module, structured report validation, tool boundaries, prompt-injection tests, evidence-linked investigation in staging | Not started |
| 5 | ÒYE independent review capability | Phase 4 report/evidence/workflow; independent identity/read-only access/decision schema; bounded cycle policy; optionally separate model/provider config | Independent review reports/decisions, disagreement/escalation, tests for ACCEPTED/NEEDS REVISION/REJECTED/overlooked evidence/independence | Not started |
| 6 | Deterministic workflow and decision engine (may run concurrently/precede Phase 4-5 invocation) | Approved lifecycle/decision/capability model; audit/report/evidence contracts | Deterministic state/transition validation, authorization, bounded cycles, escalation, human approval, audit/lifecycle integrity, tests | Not started |
| 7 | GitHub remediation integration | Validated findings/workflow, approved separate least-privilege write credential and issue policy | Issue create/search/dedupe/update with evidence refs, failure preservation/notification, audit, no merge/deploy/code authority | Not started |
| 8 | ORACLE Telegram notification integration | Approved notification policy/severity routing, approval to reuse existing founder bot per environment as ORACLE and shared/generalised notification layer/recipient/chat-topic config; workflow-validated payloads | Secure delivery/dedupe/retry/failure/ack/audit, safe templates, no sensitive details, engineering alerts preserved, tests; no new bot/credential activation without separate authorisation | Not started |
| 9 | Control Room HSI interface | Backend read/action APIs/capabilities/status truth; design-system/accessibility; existing Control Portal reuse | Capability-gated HSI views with truthful statuses/evidence/reports/remediation/audit; no redesign existing Control Panel | Not started |
| 10 | End-to-end staging verification | Phases 2-9 implemented in staging; approved controlled scenario/fake/approved providers/test accounts | Scenarios A-J and full workflow/staging verification; evidence/audit/compliance of test; no production attack | Not started |
| 11 | Security review and staged production rollout | Independent security/VAPT/access/review; founder production approval; retention/legal/operational readiness; rollback plan | Security review findings remediated/reviewed; explicit founder approval; staged production rollout with monitoring/rollback | Not started |

**Dependencies explicitly:** Investigation requires reliable evidence and authorized access (Phase 2 before 4); independent review requires preserved original evidence + traceable primary report (Phase 2/4 before 5); deterministic workflow decisions require state enforcement (Phase 6 before/with agent decision transitions); GitHub issue creation requires validated findings/permissions (Phase 4/6 before 7); Telegram notification requires approved architecture/credentials (Phase 3/workflow policy before 8); Control Room requires reliable backend data/authz (Phase 9 after backend); production rollout requires testing/security review/explicit authorization (Phase 11).

---

## 26. Decisions requiring founder approval

| # | Decision | Why needed / recommendation | Status |
|---|---|---|---|
| 1 | Approve this Phase 1 assessment and identity registry; confirm no implementation proceeds until separate authorisation | Baseline for Phase 2; no code/schema/config changes yet | Pending founder review |
| 2 | AI scope and approved product surfaces (including ÌMỌ̀ operational status/name reconciliation `ÌMỌ̀` vs current UI `Ìmọ̀`; marketing "AI-Powered" wording vs `VISION.md` open AI decision) | `ARCHITECTURE.md §16.4 #20` and `VISION.md` open; no AI runtime exists; avoid misleading users | Pending |
| 3 | Approved AI provider(s), model selection/routing/fallback and data-processing position (residency, retention, no-training, API-19/TEC-12/DAT-33; separate provider for ÒYE if needed) | Needed before AI Integration Module; currently none selected/approved | Pending |
| 4 | HSI module/schema architecture: add new approved `security` module/schema vs extend existing `admin` case/evidence/approval spine; reuse exact boundaries | Current approved architecture has 11 modules; avoid duplicate case/evidence/approval stack without decision | Pending |
| 5 | Security event/evidence schema, telemetry sources and central logging/monitoring/SIEM/APM tooling/budget | Needed for Phase 2; current logs/health partial; OPS-01 tooling open; Cloudflare/Fly provider config unknown | Pending |
| 6 | Evidence retention periods/legal hold/backup/export policy (currently `[OPEN]`; retain no delete until decided) | Blocks evidence deletion/lifecycle; legal/counsel input needed | Pending |
| 7 | Tamper-evidence requirement (hash-chain/signed manifests/immutable versioning/independent evidence sink) and acceptable provider/data residency | Needed to preserve trustworthy investigation evidence | Pending |
| 8 | Incident severity definitions, escalation/on-call/emergency policy, human approval/roles and production response authority | OPS-14/`§16 #19` open; critical immediate notification vs AI investigation separation | Pending |
| 9 | HSI role/capability model and agent permission profiles (`ìmọ̀`, `ỌGBỌ́N`, `ÒYE`, `ORACLE`, human security roles; access to evidence/report/Control Room/actions) | Must be least privilege/separate identities; no existing HSI capabilities; API/DB/UI design depends on this | Pending |
| 10 | Bounded review cycle count / escalation thresholds / accepted classifications/severity mapping and remediation verification criteria | Needed for deterministic workflow state machine | Pending |
| 11 | GitHub remediation integration write credential/permission model and founder-approved issue policy | Existing token read-only for engineering release evidence; write integration not present; least privilege required | Pending |
| 12 | ORACLE identity reuse, notification policy and credential/recipient configuration (recommended: designate existing founder-owned Telegram bot per environment as ORACLE and strengthen its notification layer; no second bot; staging first, production separately) | Explicitly not authorised in this assignment; no bot creation/credential/recipient change; architecture/docs need founder-approved update before implementation | Pending |
| 13 | Cloudflare WAF/firewall/rate-limit/bot/DDoS configuration verification and codification; production topology/state reconciliation (`config/environments.json` production `reserved` vs production release records); Cloudflare Access production verification | Needed for defensive baseline and HSI production readiness; no repo-managed WAF config found | Pending |
| 14 | Metadata/secret manager final position (`F-04`: GitHub+Fly vs other), log retention (`OPS-08/13`), audit hash-chain/signed export retention, provider/SaaS data terms | Affects architecture, evidence retention, security review | Pending |
| 15 | HSI budget/quotas/model cost caps/concurrency + training/evaluation/rollback expectations | Prevent resource abuse/cost surprises; provider lifecycle/rollback needed | Pending |
| 16 | Whether/how to update public metadata/UI wording that currently says "AI-Powered"/AI assistant placeholder; preserve existing UI unless separately authorised | Existing `apps/*/index.html` and `activity-switcher.tsx` vs open AI scope; do not edit under Phase 1 | Pending |
| 17 | Approve the detailed internal Control Room Attack Watch design (VoteEye-inspired categories/feed/filters/intent panel), confirm it is never public by default, and confirm any future public transparency feature needs separate privacy/legal/security approval | Founder direction recorded 29 Dec 2026 that Attack Watch belongs in Control Dashboard, not public; OGBON/OYE use evidence to suggest attacker objective/target; detailed UI/data/capability design requires Phase 9 approval | Direction recorded; implementation design pending |

---

## Appendix A — Key evidence references inspected

| Area | Files / docs |
|---|---|
| Architecture / vision / standards | `documents/Context/ARCHITECTURE.md`, `VISION.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`, `OWASP_APPLICATION_SECURITY_STANDARD.md`, `Administrative-Governance-Architecture.md`, `Database-Migration-and-Supabase-Data-API-Rules.md`, `Unified-Account-and-Activity-Permission-Matrix.md` |
| ÌMỌ̀ / product AI | `src/features/profile/activity-switcher.tsx`, `tests/slice-screens.test.tsx`, `src/features/identity/screens.tsx`, `apps/*/index.html`, `package.json`, `config/configuration-contract.json`, `.env.example`, `supabase/config.toml` |
| Agent governance | `.opencode/agents/*.md`, `documents/Engineering-Execution/Agent-Governance-Layer/README.md`, `SPECIALIST_REGISTRY.md`, `AGENT_GOVERNANCE_LAYER.md`, `scripts/check-agent-governance.mjs`, `tests/ai-systems-reviewer`/policy tests |
| Backend modules/security | `server/src/app.ts`, `main.ts`, `worker.ts`, `config.ts`, `common/*`, `modules/identity/*`, `modules/platform/*`, `modules/admin/*`, `modules/engineering/*`, `integrations/*`, `worker/*` |
| Database / migrations | `supabase/migrations/20261107000200_platform_tables.sql`, `20261107000300_roles_and_grants.sql`, `20261107000500_identity_tables.sql`, `20261111000600_admin_create_case_and_approval_tables.sql`, `20261114000900_admin_add_case_evidence.sql`, `20261208000200_platform_add_audit_log_truncate_guard.sql`, `20261229000100_engineering_add_release_evidence.sql`, all migration table inventory |
| Edge / security ops | `workers/api-proxy/src/index.js`, `wrangler.toml`, `scripts/cloudflare-access-policy.ps1`, `cloudflare-access-onetimepin.ps1`, `cloudflare-dns-setup.ps1`, `verify-staging-hosts.mjs`, `documents/Engineering-Execution/evidence/staging-topology/2026-11-10.md`, `config/environments.json`, `documents/Engineering-Execution/Platform-Runbooks/STAGING_PROVISIONING.md`, `SECRET_MANAGEMENT.md` |
| CI/CD | `.github/workflows/ci.yml`, `deploy-fly-staging.yml`, `deploy-staging.yml`, `deploy-production.yml`, `migrate-production.yml`, `branch-guard.yml`, `main-change-gate.yml`, `tests/ci-pipeline.test.ts` |
| Control Portal | `apps/control/src/App.tsx`, `routes.ts`, `EngineeringUpdatePage.tsx`, `api.ts`, `apps/staff/src`, `apps/partner/src` |
| Evidence/testing | `tests/audit*.test.ts`, `tests/identity*.test.ts`, `tests/rate-limiter.test.ts`, `tests/rls-policy.test.ts`, `tests/evidence-scan-worker.test.ts`, `tests/cases.test.ts`, `tests/engineering-*.test.ts`, `scripts/test-db-migrations.mjs`, latest execution records (`EP-UPD-005/006/007`, EP-01-041, EP-04-067 historical AI absence reports) |
| Production/release records | `documents/Engineering-Execution/Control-Portal/PRODUCTION-RELEASES.md`, `documents/Engineering-Execution/Engineering-Update-Management/PRODUCTION-ACTIVATION-CHECKLIST.md` |

## Appendix B — Limitations and verification notes

- This was a static repository inspection; no live Cloudflare, Fly.io, Supabase, GitHub provider, Telegram, AI provider or production environment was queried. Production Cloudflare/WAF/Access, current deployment health, actual secret values/rotation state, live log streams and provider/account state are **unverified**.
- No tests, dynamic scans, penetration tests, threat intelligence lookup or runtime probing were executed for this assessment; existing tests/records were inspected as repository evidence and latest recorded suite results referenced where stated. A controlled staging test is future Phase 10 work and not performed.
- Absence findings are based on repository-wide searches of source, config, migrations, workflows, docs and dependency manifests; an unusual/unlabelled implementation could theoretically be missed, though approved documents independently state AI scope open and no AI runtime.
- Existing records contain inconsistencies noted above (production `reserved` vs production release history; marketing AI wording vs no-AI prototype); these are recorded for founder/architect reconciliation rather than silently resolved.
- This document does not assert compliance, "secure", "hardened", "audit-ready" or any legal/regulatory position; review, penetration testing and counsel decisions remain separate.

---

**End of Phase 1 assessment.** No implementation, migration, configuration, permission, secret, bot, workflow, production or AI integration change was made by this assessment. Founder review is requested before Phase 2 or any implementation begins.
