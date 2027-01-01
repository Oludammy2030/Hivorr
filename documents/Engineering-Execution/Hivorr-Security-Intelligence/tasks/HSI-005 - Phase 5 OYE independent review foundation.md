# HSI-005 - Phase 5 ÒYE independent review foundation

| Field | Value |
|---|---|
| **Task ID** | `HSI-005` |
| **Task title** | Phase 5 - ÒYE (`oye`) independent review capability foundation (deterministic review records, decisions, bounded cycles and escalation; provider invocation deferred) |
| **Programme** | Hivorr Security Intelligence (HSI) |
| **Status** | **COMPLETED — internal deterministic OYE review foundation implemented, verified, all specialist final reviews PASS and founder completion approval `FOUNDER-HSI-005-2026-12-30` recorded 30 December 2026; merged to `staging` after required checks (merge evidence recorded separately); no external AI provider calls/credentials or production changes** |
| **Date** | 30 December 2026 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — forward migration, independent review records/schema, new capability, decision/cycle enforcement, read-only evidence on the run |
| **Risk level** | High — independent review integrity, separation of duties (no self-approval), evidence linkage, append-only records, bounded cycles, escalation |
| **Execution order** | Phase 5 of 11 (follows completed/merged HSI-004; Phase 6 and later separately authorised) |
| **Governing documents** | Phase 1 assessment (§13–§16), `IDENTITY-REGISTRY.md` §2.3 (`oye`), `ARCHITECTURE.md`, security/OWASP/database standards, sequential protocol |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `ai-systems-reviewer`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer` |

## 1. Objective

Establish the deterministic Phase 5 foundation for the ÒYE (`oye`) independent security
reviewer identity: immutable append-only review records linked to a specific validated ỌGBỌ́N
report version, exact review decisions (`ACCEPTED`, `NEEDS REVISION`, `REJECTED`), documented
findings/challenges/missing evidence/required corrections/residual risks, read-only original
evidence references, separation from the report submitter (no self-approval), bounded review cycles
(maximum three rounds with deterministic escalation), capability-gated/audited control API, and a
canonical review digest verified at the database boundary. **No external AI provider/model call,
credential, prompt execution, agent orchestration, ORACLE/Telegram, GitHub write, Control Room UI,
blocking action, retention deletion or production change is included.**

## 2. Phase 5 foundation parameters (recorded for founder approval)

- Reviewer identity: fixed `oye` (`reviewer_identity = 'oye'`).
- New capability: `admin.security.review` seeded to founder and governance_admin only; writes
  require both `admin.security.review` and `admin.security.read` (enforced at controller, DB
  definer function and service pre-check/read RLS).
- Separation of duties: the actor submitting a review must not be the actor who submitted the
  reviewed report version and must not be the run registrant; the service and database definer
  function enforce both (`security_oye_review_self_approval_forbidden` and
  `security_oye_review_registrant_forbidden`).
- Decisions: exactly `ACCEPTED`, `NEEDS REVISION`, `REJECTED`.
  - `ACCEPTED` requires no `requiredCorrections`.
  - `NEEDS REVISION` requires at least one `requiredCorrections` entry.
  - `REJECTED` is terminal and requires human escalation.
- Bounded cycles: maximum 3 review rounds per investigation run; a `NEEDS REVISION` decision at
  round 3 sets `escalation_required = true` and no round 4 is accepted; `ACCEPTED`/`REJECTED` are
  terminal for the run and block further review records and further report versions.
- Reviews only target the latest report version for the run (stale report version is rejected);
  each new round must target a newer report version than the previously reviewed version.
- Review evidence references must be a subset of the run's active clean security evidence; the
  stored `evidence_refs` equals the review's top-level `evidenceRefs` set exactly (no duplicates or
  extras, covered by the canonical digest) and nested review evidence references must be included
  in that top-level set.
- Review JSON is strict/key-allowlisted at the service and DB boundaries (unknown instruction-like
  keys rejected); secrets/credentials/raw-IPv4/email/JWT patterns are rejected best-effort.
- No AI provider is configured or invoked; `UnconfiguredAiProvider` remains fail-closed and Phase 5
  services never call it.

These parameters are the internal deterministic foundation defaults and remain subject to explicit
founder approval at completion; no live AI reviewer/provider is authorised.

## 3. Approved scope

- Forward migration `20261230000700_security_add_oye_review_foundation.sql`:
  - `security.investigation_reviews`: append-only immutable review records (run, report, round,
    reviewer identity `oye`, decision, structured review JSON, evidence refs, canonical SHA-256
    digest, escalation flag, submitter/timestamp), forced RLS, API select policy, definer-only
    policies, least-privilege grants and update/delete/truncate guards.
  - `security.oye_review_digest(jsonb)` canonical digest helper (security definer, pinned
    search_path, execute to `hivorr_api` only) built on `security.canonical_jsonb`.
  - Actor-bound definer function `security.submit_oye_review(...)` enforcing
    `admin.security.review`, self-approval separation, latest-report targeting, terminal/exhausted
    state, active clean evidence subset, nested evidence linkage, strict core structure, decision
    rules, secret/PII/raw-IPv4/email/JWT guards, canonical digest verification and deterministic
    escalation/cycle computation.
  - Capability `admin.security.review` seeded to founder and governance_admin only.
- `server/src/modules/security/review.ts`: strict `oyeReviewSchema`, decision/outcome constants,
  semantic checks, evidence collection and canonical digest helpers.
- Service/controller/contracts/OpenAPI/client for:
  - `GET /v1/control/security/investigations/{id}/reviews` (`admin.security.read`, audited)
  - `POST /v1/control/security/investigations/{id}/reviews` (`admin.security.review`, audited,
    rate-limited)
- Tests: schema/decision/sensitivity/digest tests, service/controller gating/audit/error mapping,
  DB RLS/grants/triggers/functions/decision rules/separation/cycle/terminal/stale/evidence
  negatives, digest parity fixture, OpenAPI/route/audience/workspace contracts.

## 4. Explicit exclusions

No external AI model/provider calls or credentials, prompt execution, model selection/routing/cost
runtime, agent orchestration/workflow engine, live ÒYE/ỌGBỌ́N invocation, ORACLE/Telegram, GitHub
writes, Control Room UI/Attack Watch, blocking actions, retention deletion, Cloudflare/WAF or
production changes.

## 5. Requirements

| ID | Requirement |
|---|---|
| R-01 | Append-only immutable OYE review records linked to a specific validated report version and investigation run, with exact decisions and canonical digest. |
| R-02 | Independent reviewer identity `oye`; no self-approval (reviewer must differ from report submitter/run registrant); read-only evidence references active clean evidence on the run; documented validated findings, challenged conclusion/attacker assessment, missing evidence, required corrections, residual risks. |
| R-03 | Decision validation: ACCEPTED requires no corrections; NEEDS REVISION requires at least one correction; REJECTED terminal; bounded 3 rounds; deterministic escalation on REJECTED or cycle exhaustion; stale report versions rejected. |
| R-04 | Capability-gated/audited/rate-limited internal API only; no public endpoint/UI/notification/GitHub/blocking action. |
| R-05 | DB/unit/controller/contract/OpenAPI tests and full verification; documentation/records updated. |

## 6. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01–R-05 implemented within authorised internal scope | Execution record/diff |
| DoD-02 | DB/unit/API/contract/full verification pass | Command output |
| DoD-03 | Independent specialists complete initial, second and final reviews with no unresolved HIGH/MEDIUM | Execution record |
| DoD-04 | Explicit founder completion approval before `COMPLETED`/merge | Approval reference |
