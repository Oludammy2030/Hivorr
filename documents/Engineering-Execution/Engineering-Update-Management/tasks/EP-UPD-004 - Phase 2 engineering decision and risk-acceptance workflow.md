# EP-UPD-004 — Phase 2 engineering decision and risk-acceptance workflow

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-004` |
| **Task title** | Phase 2 engineering decision and risk-acceptance workflow |
| **Parent programme** | Engineering Update Management — Phase 2 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — new privileged workflow, schema/RLS/functions, approval-engine extension, Control Portal decisions UI and new capabilities |
| **Risk level** | High — adds maker-checker decision requests and risk acceptances against engineering inventory and advisories |
| **Execution order** | After `EP-UPD-001`–`EP-UPD-003` |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `ui-ux-product-experience-specialist` |
| **Selection rationale** | New schema/RLS/definer functions and approval-engine extension require architecture, database and security review; new capabilities/endpoints/UI/tests need code, test and UX review. `devops-platform-engineer` not required: no deployment/CI/infrastructure change beyond tests; `financial-systems-reviewer`, `ai-systems-reviewer` and `business-domain-reviewer` not required: no financial logic, AI runtime or business policy/ownership change. |

## 2. Objective

Extend the existing typed approval engine with Phase 2 engineering decisions and risk acceptances. A requester with `admin.engineering.request` can request an `engineering.update_decision` or `engineering.risk_acceptance` against a current installation/advisory; the existing maker-checker approval engine records the request and a different approver with `admin.approval.decide` and `admin.engineering.decide` approves or rejects it. Captured evidence is bound to the request and shown in Control Portal. Decisions are governance records only: they do not install updates, approve deployments or touch GitHub release authority.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Extend existing approval engine with `engineering.update_decision` and `engineering.risk_acceptance` actions, maker-checker and self-decision refusal. | D-UPD-03, Phase 2 scope |
| R-02 | Add `engineering.decisions` with forced RLS, least-privilege grants, bounded evidence snapshot and immutable decision record linked to an approval request. | Database rules |
| R-03 | Add `admin.engineering.request` and `admin.engineering.decide` governance permissions/capabilities; no self-decision and no decision without platform authority. | Phase 2 capabilities |
| R-04 | Capture immutable evidence snapshot at request time (component, current installation/environments, latest release, advisory context). | D-UPD-04 / Phase 2 evidence binding |
| R-05 | Expose bounded decision list in overview plus request/decide endpoints on the Control Portal API with audit records. | Phase 2 |
| R-06 | Add Control Portal Decisions tab: evidence/status list, request form for authorised requesters, approve/reject actions for authorised deciders, truthful "no install/deploy" messaging. | D-UPD-04 |
| R-07 | No installation, deployment, GitHub promotion, Telegram or automated change action is added. | Phase 2 scope |

## 4. Scope and exclusions

Included: migration `supabase/migrations/20261226000500_engineering_add_decisions.sql`, migration of `admin.decide_approval` for engineering actions, engineering schema functions/views, capabilities/permissions, contracts/OpenAPI/client, controller/service, Control Portal decisions tab, tests, schema baseline and records.

Excluded: automatic scoring/priority formula (no unapproved risk policy), automated update/install/deploy, GitHub release integration (Phase 4), Telegram (Phase 3), production changes, dependency upgrades, new external services.

## 5. Dependencies

Completed EP-UPD-001–EP-UPD-003; existing approval engine (`admin.approval_requests`, `approval_steps`, `approval_decisions`, `admin.decide_approval`); existing `engineering` schema; staging import operationalised.

## 6. Affected files

New: `supabase/migrations/20261226000500_engineering_add_decisions.sql`, tests for decisions DB/API/UI.
Modified: `packages/shared/src/capabilities.ts`, `server/src/domain/capabilities.ts`, `server/src/contracts/schemas.ts`, `server/src/openapi/{operations,schemas}.ts`, generated OpenAPI/client, `server/src/modules/engineering/{engineering,engineering.service,index}.ts`, `server/src/api/engineering.controller.ts`, `server/src/modules/admin/approvals.service.ts` (audit target type only), `apps/control/src/{EngineeringUpdatePage,App,api}.tsx/ts`, `supabase/schema-baseline.txt`, `scripts/test-db-migrations.mjs`, tests, `documents/Context/ARCHITECTURE.md`, task/execution records.

## 7. Acceptance criteria

- A requester holding `admin.engineering.request` can create a pending `engineering.update_decision` or `engineering.risk_acceptance`; unauthorised callers are refused.
- Only a different approver holding `admin.approval.decide` and `admin.engineering.decide` can decide; self-decision, duplicate pending and already-decided requests are refused.
- Approved/rejected status is synchronised with the approval request; evidence snapshot is immutable and bounded; current installation and advisory validation are enforced.
- API/OpenAPI/client/UI/DB/RLS/grants tests cover the workflow; no install/deploy authority is introduced.
- Full checks pass and independent specialist reviews have no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings.

## 8. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01–R07 implemented within scope | Execution record |
| DoD-02 | Targeted/full checks and DB migrations pass | Execution record |
| DoD-03 | Independent specialist reviews recorded and findings resolved | Execution record |
| DoD-04 | Explicit founder completion approval recorded | Execution record |

## 9. Security and regression considerations

New capabilities are seeded to founder and governance_admin only. Table uses forced RLS with capability-gated API read; only definer functions write; no worker grants. Responsibilities remain separated: requester cannot decide; approver must hold both existing approval-decision permission and new engineering-decision permission. Evidence is captured server-side from current observations and bounded to 64 KB. Decision records explicitly do not install, deploy or approve releases; GitHub remains the production deployment authority (Phase 4).
