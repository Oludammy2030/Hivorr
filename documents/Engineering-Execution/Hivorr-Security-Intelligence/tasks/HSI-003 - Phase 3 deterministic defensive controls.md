# HSI-003 - Phase 3 deterministic defensive controls

| Field | Value |
|---|---|
| **Task ID** | `HSI-003` |
| **Task title** | Phase 3 - Deterministic defensive controls foundation |
| **Programme** | Hivorr Security Intelligence (HSI) |
| **Status** | **COMPLETED — founder completion approval `FOUNDER-HSI-003-2026-12-29` recorded 29 December 2026; full verification and final specialist reviews passed; staging merge authorised (no external provider or production changes)** |
| **Date** | 29 December 2026 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — forward migration, deterministic rule/action catalogue, action audit, internal read API |
| **Risk level** | High — defensive control decisions and audit integrity; must stay deterministic, bounded and non-destructive |
| **Execution order** | Phase 3 of 11 (follows completed/merged Phase 2 `HSI-002`; Phases 4–11 separately authorised) |
| **Governing documents** | Phase 1 assessment, `ARCHITECTURE.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`, `OWASP_APPLICATION_SECURITY_STANDARD.md`, database migration rules, sequential protocol |
| **Selected specialists** | `code-reviewer`, `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer` |

## 1. Objective

Extend the Phase 2 `security` telemetry foundation with deterministic defensive control
catalogues and an auditable deterministic decision path independent of AI. Phase 3 is internal
foundation only: no external Cloudflare/WAF/provider calls or credentials, no production
changes, no automated external containment, no AI/agents, no ORACLE/Telegram, no GitHub writes,
no Control Room UI/Attack Watch, and no retention deletion.

## 2. Authorised scope

- Forward migration `security_add_defensive_controls`:
  - Extend `security.events.defensive_action` to the approved deterministic action catalogue
    (`none`, `observed`, `rejected`, `rate_limited`, `blocked`, `quarantined`).
  - Add append-only approved `security.defensive_rules` catalogue (seeded by migration, forced
    RLS, read-only to the API).
  - Add append-only `security.defensive_actions` decision/audit records with forced RLS,
    least-privilege grants and definer functions for bounded rule reads and action recording.
- Deterministic pure rule evaluator in the `security` module: exact category/event-type/
  severity-threshold/priority matching, no AI, no randomness, no external side effects.
- Integrate deterministic evaluation into `SecurityService.recordEvent`: matched rule determines
  the event's defensive action/result and appends a deduplicated defensive-action record.
  External enforcement is not claimed: non-observed actions are recorded with truthful
  `unknown` execution result until a separately approved enforcement adapter exists.
- Internal capability-gated read API for approved rules and defensive actions (Control audience,
  `admin.security.read`, rate-limited, audited, bounded cursor pagination); OpenAPI/client
  regenerated; no public endpoint.
- Tests: DB RLS/grants/immutability/function validation/seed catalogue; domain evaluation;
  service integration/dedupe; controller gating; OpenAPI/route/audience; docs/runbook/records.

## 3. Founder confirmation and safe defaults

The founder authorised Phase 3 implementation on 29 December 2026. Because no Cloudflare/WAF
account/credential change, production change or automated external blocking authority was
provided, this task implements the safe internal deterministic foundation first. The following
remain separately authorised/deferred: external Cloudflare/WAF rule changes or credentials,
production blocking/containment, automated permanent IP/account blocks, AI/agents, ORACLE
notifications, Control Room UI, GitHub writes, retention deletion and external telemetry
ingestion. Retention periods remain `[OPEN]`.

## 4. Requirements

| ID | Requirement |
|---|---|
| R-01 | Deterministic approved defensive rule/action catalogue and append-only decision audit within the approved `security` schema, reusing Phase 2 RLS/grant/definer patterns. |
| R-02 | Pure default-deny/deterministic rule evaluation; no AI/random/external calls; duplicate events/actions deduplicated. |
| R-03 | Truthful action/result states; no false claim of external enforcement; approval-required rules recorded clearly. |
| R-04 | Internal capability-gated/audited read API only; no public ingestion/download/action-execution endpoint. |
| R-05 | Tests and documentation covering migration/RLS/immutability/validation/evaluation/service/API/contract and explicit exclusions. |

## 5. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01–R-05 implemented on approved internal scope | Execution record/diff |
| DoD-02 | DB/unit/API/contract/full verification pass | Command output |
| DoD-03 | Independent specialist reviews and final targeted reviews pass with no unresolved HIGH/MEDIUM | Execution record |
| DoD-04 | Explicit founder completion approval before `COMPLETED`/merge | Approval reference |
