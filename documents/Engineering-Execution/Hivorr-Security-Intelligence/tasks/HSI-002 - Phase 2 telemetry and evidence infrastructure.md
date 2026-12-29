# HSI-002 - Phase 2 telemetry and evidence infrastructure

| Field | Value |
|---|---|
| **Task ID** | `HSI-002` |
| **Task title** | Phase 2 - Telemetry and evidence infrastructure |
| **Programme** | Hivorr Security Intelligence (HSI) |
| **Status** | **COMPLETED — founder completion approval `FOUNDER-HSI-002-2026-12-29` recorded 29 December 2026; all specialist final reviews passed; staging merge authorised (no production activation)** |
| **Date** | 29 December 2026 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — new security telemetry/evidence schema, forced RLS/grants, append-only evidence storage, ingestion service/worker, internal read API |
| **Risk level** | High — security event and investigation evidence integrity, privacy/minimisation, retention/legal hold, access control |
| **Execution order** | Phase 2 of 11 (follows completed Phase 1 assessment; Phase 3+ separately authorised) |
| **Governing documents** | `documents/Engineering-Execution/Hivorr-Security-Intelligence/PHASE-1-ARCHITECTURE-ASSESSMENT.md`, `IDENTITY-REGISTRY.md`, `documents/Context/ARCHITECTURE.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`, `OWASP_APPLICATION_SECURITY_STANDARD.md`, `Database-Migration-and-Supabase-Data-API-Rules.md`, `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer` (additional operational/integration review). No UI specialist (no Control Room UI in Phase 2), no AI specialist (no AI/provider/agent implementation in Phase 2), no financial/business specialist (no financial/business policy change). |

## 1. Objective

Establish the deterministic, secure foundation for HSI security telemetry and evidence: a bounded append-only security event record, private/immutable evidence metadata with integrity and access auditing, a deterministic ingestion path and an internal capability-gated read model. **No AI models, agents, defensive blocking actions, Control Room UI, GitHub issue writes or Telegram/ORACLE changes are in Phase 2.**

### Founder-confirmed decisions (29 December 2026)

The founder answered the Phase 2 decision questions and authorised implementation. Implementation
remediation (29 December 2026) additionally made the signed private upload path explicit, enforced
an approved security-evidence MIME allowlist, verified the stored SHA-256 digest during scanning,
bound definer actors to the transaction identity, added cursor continuation to the bounded list
read model, and removed the client-writable access-audit endpoint so access rows are recorded only
by server-side operations:

| Decision | Founder-confirmed choice |
|---|---|
| Module boundary | **New `security` module/schema** (architecture module list amended to twelve) |
| Initial telemetry sources | **Internal deterministic signals first**; external Cloudflare/WAF/provider ingestion remains separately approved/deferred |
| Retention | **Keep retention periods `[OPEN]`, no automatic deletion**; retention class and legal-hold fields only |
| Tamper-evidence baseline | **Append-only + SHA-256 + access audit now**; full hash-chain/signed manifest deferred |
| Implementation authorisation | **Yes, start Phase 2 implementation** on these terms, with independent specialist review and sequential verification |

## 2. Approved scope (founder-confirmed defaults)

### 2.1 Module/schema decision (recommended: new `security` module/schema)

- Add a dedicated **`security` module/schema** for HSI telemetry/evidence because security operations ownership is distinct from `engineering`, `admin` cases and `platform` audit/outbox. This requires an explicit founder-approved architecture amendment to the currently approved 11-module list.
- Reuse existing `platform.audit_log`, `platform.outbox`/leases, `identity` capability/session/audit patterns, `admin.case_evidence` evidence metadata/access/supersede patterns, `integrations/storage` R2 + `integrations/scanner` ClamAV, and existing OpenAPI/client generation. **Do not duplicate** auth, notification, object storage, audit or evidence-client UI infrastructure.
- Alternative if founder prefers avoiding a new module: extend `admin` governance schema with security-specific tables; this keeps 11 modules but makes `admin` own security telemetry/evidence and is less clean for later HSI operations/review workflows. Recommendation remains dedicated `security` schema with explicit approval.

### 2.2 Proposed foundation tables (final SQL subject to architecture/DB/security review)

| Proposed object | Minimal responsibility | Constraints/security |
|---|---|---|
| `security.events` | Normalised deterministic security event observations from approved sources: event source, event type/category, severity, classification state, request method/resource, auth result, rule/detection source, defensive action/result, protected network identifier (hashed/tokenised or restricted as approved), approximate country where lawful/reliable, user/session reference where appropriate, correlation id, evidence reference, investigation status, bounded JSONB metadata, occurred_at/captured_at, dedupe fingerprint | Forced RLS; API capability-gated select; ingestion/append via least-privilege definer/worker function; no arbitrary update/delete; append-only/immutable trigger; bounded lengths/payload (≤16 KB object); validation/allowlists; no passwords/tokens/secret keys/payment credentials/sensitive auth material/unnecessary PII; indexes for recent/source/correlation/category/severity queries; unique dedupe fingerprint |
| `security.evidence` | Metadata for preserved security evidence objects stored in private R2: storage key, file name/MIME/size/SHA-256, source event/incident ref, classification, retention class, legal hold flag, status active/superseded/quarantined/released, supersedes id, uploaded/registered by, timestamps, integrity digest/version | Forced RLS; private bucket only; signed upload/download through existing R2/scanner patterns; original immutable; corrections supersede with traceable history; no delete while open/legal hold; no public access; access requires proposed security capability; SHA-256 validated; scanner integration before usable |
| `security.evidence_access` (or append-only access events in `platform.audit_log` plus security link) | Every evidence read/export/access attempt with actor/system, purpose/reason, correlation id, timestamp, result | Append-only, immutable; access itself audited; no secret evidence payload in log/audit |

**Not in Phase 2 schema:** `security.incidents` workflow/report/review tables can reuse/align with `admin.cases` and will be finalised in Phase 6/9; ORACLE notification tables/queue in Phase 8; AI run/provider tables in Phase 4/5; no GitHub issue tables in Phase 2. (If telemetry events need a case/incident link, use a typed nullable reference to existing `admin.cases` rather than duplicating the case spine.)

### 2.3 Ingestion and evidence capture

- Add a server-side **deterministic security event service** (module service/repository + bounded append function or equivalent) for approved internal sources. No public/unauthenticated event-ingestion endpoint.
- Define an approved source catalog (initially server-side events/audit/API/worker security signals that can be derived deterministically from existing code; Cloudflare/WAF/provider telemetry ingestion requires separate founder/vendor/credential decision and integration record; do not fabricate Cloudflare data or add credentials in this task).
- Reuse existing R2 private storage and ClamAV scanner patterns for security evidence upload/registration; no public bucket or direct unauthenticated upload.
- Reuse deterministic job-lease/retry patterns only as needed for evidence scanning/ingestion; no AI, no investigation/review, no blocking/containment actions.
- Do not write security events/evidence into `engineering.*` tables or reuse engineering Telegram bot/ORACLE; no Telegram notifications in Phase 2.

### 2.4 Internal read model/API (backend only; no UI)

- Add internal capability-gated read endpoints/services for bounded recent security events and evidence metadata/access status (e.g. proposed `/v1/control/security/events`, `/v1/control/security/evidence`) with pagination caps, minimised fields, audited access and truthful status/classification values. OpenAPI/client generated for later Control Room (Phase 9).
- Add proposed capabilities (e.g. `admin.security.read` and any narrowly scoped ingestion/system capability) via approved role/permission/DB design. Do not widen existing user/staff/partner/admin roles beyond explicit founder approval.
- No Attack Watch UI, no public endpoint, no public IP/evidence display in Phase 2; the internal read model exists to support Phase 9 Control Room later. No evidence download endpoint without approved signed-URL/capability/audit design.

### 2.5 Explicitly excluded from Phase 2

- ỌGBỌ́N/OYE/ÌMỌ̀ execution, AI models/providers/AI Integration Module, deterministic workflow engine, agent orchestration.
- Defensive blocking/WAF/firewall/rate-limit changes or automated containment actions (Phase 3).
- Incident lifecycle/report/review workflow implementation (Phase 6/4/5).
- ORACLE/Telegram notification changes/bot creation/activation (Phase 8).
- GitHub write/issue integration (Phase 7).
- Control Room HSI UI / Attack Watch dashboard (Phase 9).
- Retention deletion/purge, public Attack Watch/IP lists, production changes, Cloudflare/Fly/Supabase account changes.

## 3. Requirements (proposed)

| ID | Requirement |
|---|---|
| R-01 | Implement approved security telemetry/evidence foundation within explicit Phase 2 scope and module/schema decision. |
| R-02 | Force RLS on new security tables with least-privilege API/worker/definer policies/grants; append-only/immutability controls; no worker/API update/delete bypass. |
| R-03 | Enforce bounded, validated, minimised event and evidence records (lengths/payloads/allowed classifications; no secrets/sensitive auth material/unnecessary PII). |
| R-04 | Append-only immutable evidence metadata with SHA-256, private R2 storage/signed URLs, malware scan integration and supersede/version history; no deletion while open/legal hold; retention class recorded but no automatic deletion pending founder retention decision. |
| R-05 | Deterministic bounded event ingestion/dedupe from approved source catalog; no public ingestion endpoint; duplicate suppression/correlation semantics tested. |
| R-06 | Record evidence access/export attempts with actor/purpose/correlation/audit; read/export access capability-gated and audited. |
| R-07 | Internal read API/client bounded/paginated/truthful statuses and minimised fields; no public/UI exposure; no fake healthy/configured/verified states. |
| R-08 | Provide tamper-evidence baseline: append-only controls, SHA-256/evidence digest, immutable supersede/audit; document whether full hash-chain/manifest is implemented or deferred with founder approval. |
| R-09 | Add comprehensive DB/unit/integration/API/RBAC/evidence-storage tests and staging-compatible verification; no production/telemetry-provider changes. |
| R-10 | Document API-19/DAT-33/architecture/runbook/records updates; preserve existing modules, UI, auth, permissions, CI/deployment behavior. |

## 4. Dependencies and decisions (confirmed 29 December 2026)

- **Founder approval of this task brief:** confirmed 29 December 2026 (implementation authorised).
- **Module/schema decision:** approved dedicated `security` module/schema.
- **Telemetry source scope:** confirmed internal deterministic signals first (approved catalogue: `api`, `worker`, `security_service`, `admin_audit`, `identity_auth`); external Cloudflare/WAF/provider ingestion deferred to a separately approved integration.
- **Retention values/legal hold:** confirmed retention periods remain `[OPEN]`; Phase 2 records retention class (`unset`, `standard`, `extended`) and legal-hold flag and applies no automatic deletion.
- **Tamper-evidence scope:** confirmed append-only metadata + SHA-256 evidence digests + append-only access auditing in Phase 2; hash-chain/signed manifest deferred.
- **Evidence storage/access capabilities:** private R2 `security/` key prefix; approved capabilities `admin.security.read` (founder, governance_admin, auditor) and `admin.security.manage` (founder, governance_admin); no public bucket, no public endpoint, no download endpoint.
- **Telemetry provider/SIEM:** not in Phase 2; no Cloudflare/WAF credentials or provider data are added.

## 5. Implementation plan (after task brief approval)

1. Write/adjust architecture and database design for the approved `security` schema, tables, capabilities, RLS/grants/functions and internal read contracts; obtain specialist planning/review as required.
2. Add forward migration(s), schema baseline update, DB tests (`test-db-migrations.mjs`) for RLS/grants/immutability/constraints/access audit/evidence supersede/scan hooks.
3. Implement security module service/repository/contracts, bounded deterministic ingestion/append path, R2 evidence metadata/private signed storage + scanner integration and append-only access records.
4. Implement capability-gated internal read endpoints + OpenAPI/client generation; no UI.
5. Implement unit/integration/security/validation/redaction tests; document limitations/runbook and update architecture/integration records.
6. Independent specialist reviews, remediation, second/final reviews, final verification and explicit founder completion approval; no push/merge until approved.

## 6. Testing and verification requirements

- Targeted unit/integration tests for validation/bounds/minimisation/dedupe/correlation/access audit/evidence metadata/scanning/retention class.
- `pnpm test:db` against disposable migrated DB: forced RLS/least-privilege grants/append-only/encryption-related constraints/evidence access audit/supersede; 132+ migrations and updated schema baseline.
- Contract/OpenAPI/client tests; API auth/capability/audience/truthful status tests; no public exposure.
- Full Vitest suite, typecheck, lint, boundaries, migration lint, docs/config/format/security scans, build/server/tests as applicable.
- No live production/Cloudflare/Fly/Supabase/GitHub write changes or test attacks; staging verification only if separately authorised.

## 7. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Approved Phase 2 scope R-01–R-10 implemented | Execution record/diff |
| DoD-02 | DB migration/RLS/grants/immutability/evidence/read API tests pass; full verification recorded | Command output |
| DoD-03 | All required specialists complete independent review on final revision; no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings | Execution record |
| DoD-04 | Explicit founder completion approval recorded before `COMPLETED`/merge | Approval reference |
