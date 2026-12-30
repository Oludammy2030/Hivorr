# HSI-004 - Phase 4 ỌGBỌ́N investigation capability foundation

| Field | Value |
|---|---|
| **Task ID** | `HSI-004` |
| **Task title** | Phase 4 - ỌGBỌ́N investigation capability foundation (deterministic run/report/validation; provider invocation deferred) |
| **Programme** | Hivorr Security Intelligence (HSI) |
| **Status** | **COMPLETED — internal deterministic foundation implemented, verified, all specialist final reviews PASS and founder completion approval `FOUNDER-HSI-004-2026-12-30` recorded 30 December 2026; merged to `staging` after required checks (merge evidence recorded separately); no external AI provider calls/credentials or production changes** |
| **Date** | 30 December 2026 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — forward migration, investigation run/report schema, capability, report validation, AI provider seam |
| **Risk level** | High — evidence-linked investigation integrity, untrusted model-output handling, tool boundary, privacy/minimisation |
| **Execution order** | Phase 4 of 11 (follows completed/merged HSI-003; Phase 5 and later separately authorised) |
| **Governing documents** | Phase 1 assessment, `IDENTITY-REGISTRY.md`, `ARCHITECTURE.md`, security/OWASP/database standards, sequential protocol |
| **Selected specialists** | `code-reviewer`, `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer`; `ai-systems-reviewer` selected for the provider seam and AI safety boundary |

## 1. Objective

Establish the deterministic Phase 4 foundation for the ỌGBỌ́N (`ogbon`) primary security
investigator identity: registered investigation runs, evidence-linked structured report validation
and immutable report versions, read-only approved tool policy, capability-gated internal API, and
a fail-closed AI provider adapter seam. **No external AI provider/model call, credential, prompt
execution, agent orchestration, ỌGBỌ́N/OYE runtime invocation, ORACLE/Telegram, GitHub write,
Control Room UI/Attack Watch, retention deletion or production change is included in this task.**

Provider selection, model/data-processing/residency/retention decisions and any live AI execution
remain separately founder-approved and are not fabricated or silently configured here. The
fail-closed `UnconfiguredAiProvider` truthfully reports `not_configured`; runs and reports can be
registered/validated but no AI output is generated.

## 2. Approved scope

- Forward migration `20261230000100_security_add_investigation_foundation.sql`:
  - `security.investigation_runs`: registered `ogbon` investigation runs linked to existing
    `security.events`, active `security.evidence` and optional `admin.cases`; fixed agent identity
    `ogbon`; truthful status/provider state; bounded input refs/reason; append-only audit.
  - `security.investigation_reports`: append-only immutable report versions with structured
    validated report JSON, referenced evidence ids, canonical SHA-256 digest, version/supersedes
    history and validation status; forced RLS, least-privilege grants and guard triggers.
  - Actor-bound definer functions to register runs and submit validated reports with permission,
    event/evidence existence/active-status, subset/evidence-ref, truthfulness and digest checks.
  - New capability `admin.security.investigate` seeded to founder and governance_admin only;
    `admin.security.read` for reads.
- Pure report contract/validation helpers in the `security` module:
  - structured report schema requiring executive summary, facts (with evidence refs), hypotheses
    (with confidence/evidence refs), unknowns, attacker assessment (objective/target/technique/
    access-or-data support/confidence/unknowns), defensive assessment, impact, root cause,
    remediation recommendations, outstanding questions and conclusion;
  - strict separation of facts/hypotheses/unknowns; evidence refs required; secret/PII/raw-network
    identifier rejection; bounded sizes; untrusted-output validation only (never execution).
- `server/src/modules/security/investigation.ts`: `OGBON_TOOL_POLICY` read-only tool allowlist
  (no write/production/external/notification/repository tools) and deterministic helpers.
- `server/src/integrations/ai/index.ts`: provider-neutral `AI_PROVIDER` token/interface and
  fail-closed `UnconfiguredAiProvider` (no network, no SDK, no credentials); no config keys added.
- Internal control-only capability-gated, rate-limited, audited API:
  - `GET /v1/control/security/investigations` (bounded cursor/status)
  - `POST /v1/control/security/investigations` (`admin.security.investigate`)
  - `GET /v1/control/security/investigations/:id`
  - `GET /v1/control/security/investigations/:id/reports`
  - `POST /v1/control/security/investigations/:id/reports` (`admin.security.investigate`)
  - OpenAPI/client regenerated; schema baseline regenerated.
- Tests: DB RLS/grants/triggers/functions/validation/versioning/append-only; report schema and
  attacker-assessment validation; facts/hypotheses/unknowns separation; prompt-injection/untrusted
  content treated as data/validation rejection; tool policy no dangerous tools; provider seam
  fail-closed; service/controller gating/pagination/audit; contract/OpenAPI.

## 3. Explicit exclusions

No external AI model/provider calls or credentials, model selection/routing/cost runtime, agent
orchestration/workflow execution engine, live ỌGBỌ́N/OYE invocation, Phase 5 independent review
records, ORACLE/Telegram, GitHub writes, Control Room UI/Attack Watch, retention deletion, external
telemetry ingestion, Cloudflare/WAF or production changes.

## 4. Requirements

| ID | Requirement |
|---|---|
| R-01 | Registered `ogbon` investigation run foundation linked to existing events/active evidence/cases, with truthful status/provider state and append-only audit. |
| R-02 | Structured evidence-linked report validation and immutable versioned report storage; facts/hypotheses/unknowns separated; attacker objective/target/technique assessment with confidence/support/unknowns; rejected invalid/prompt-injection/secret-bearing output never stored as a report. |
| R-03 | Read-only tool allowlist and fail-closed provider seam; no external calls/credentials/AI execution in this foundation. |
| R-04 | Internal capability-gated/audited/rate-limited API only; no public endpoint/UI/notification/GitHub/blocking action. |
| R-05 | DB/unit/controller/contract/OpenAPI tests and full verification; documentation/records updated. |

## 5. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01–R-05 implemented within authorised internal scope | Execution record/diff |
| DoD-02 | DB/unit/API/contract/full verification pass | Command output |
| DoD-03 | Independent specialists complete initial, second and final reviews with no unresolved HIGH/MEDIUM | Execution record |
| DoD-04 | Explicit founder completion approval before `COMPLETED`/merge | Approval reference |
