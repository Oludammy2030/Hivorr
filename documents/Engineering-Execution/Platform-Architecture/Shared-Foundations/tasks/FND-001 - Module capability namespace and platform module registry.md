# FND-001 — Module capability namespace and platform module registry

> Prepared from `TASK_TEMPLATE.md` for the Shared Foundations cross-phase workstream (EES v2.2
> §8.1 `FND-<nnn>` exception). **Status: Awaiting founder approval to begin — G0 draft.** Do not
> implement until the founder records approval to start this task.

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `FND-001` |
| **Task title** | Module capability namespace and `platform` module registry |
| **Parent** | Shared Foundations cross-phase workstream (not an EP phase) |
| **Priority** | Critical — unblocks FND-002, FND-003 and EP-09/EP-10 entry prerequisites |
| **GOV-09 class** | `[FOUNDER]`/`[REVIEW]`: new module/schema and capability/grant logic; highest engaged rule wins — founder-approved planning decisions recorded 30 Dec 2026 cover the module-capability model; implementation change requires architect review plus second review for capability logic |
| **Execution order** | 1 of 4 (FND workstream) |
| **Governing plan** | `SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md`; authorising gate `SHARED-FOUNDATIONS-ENTRY-RECORD.md` (EES v2.2 §8.1) |
| **Risk level** | High-risk for authorisation boundaries (capability model); database migration with RLS/grants |
| **Selected specialists** | `code-reviewer` (mandatory); `architecture-reviewer` (module boundary/registry design); `security-auditor` (authorisation/deny paths/RLS); `test-reviewer` (deny-path/contract tests); `database-reviewer` (migration/RLS/grants). `ai-systems-reviewer` not required — no AI runtime/prompt/provider code in this task. |
| **Selection rationale** | New module schema + capability namespace + authenticated availability endpoint change the authorisation boundary and database surface; architecture/security/database/test review is required. AI review is not required because this task adds no AI provider/agent behaviour. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Full diff, callers, capability computation, registry endpoint, tests | n/a — post-implementation mandatory |
| `architecture-reviewer` | Module boundary, registry ownership in `platform`, capability namespace fit with §9.2/§9.6 matrix, anti-coupling | Advisory context: EES governance review 30 Dec 2026; task-level design review at G0/G2 |
| `security-auditor` | Authorisation/deny paths, RLS/grants, availability endpoint information disclosure, audit | Post-implementation mandatory |
| `test-reviewer` | Deny-branch/contract/regression test adequacy | Post-implementation mandatory |
| `database-reviewer` | Migration, schema/roles/RLS, migration review gate | Post-implementation mandatory |
| `ai-systems-reviewer` | Not selected — no AI capability in this task | n/a |

## 2. Objective

Establish the server-side module capability model and `platform`-owned module registry so Hivorr Lab
and Hivorr Grow are represented as top-level module capabilities on the existing unified account,
with caller-specific availability computed server-side — without changing the six activities, adding
UI, or opening any EP phase.

## 3. Background and requirements

Founder planning approvals of 30 December 2026: FAR-20 module-capability model (top-level
capabilities `lab.*`, `grow.*`; `hivorr.com` routes); EES v2.2 Amendment B adds EP-09 Lab
(`Not started`) and EP-10 Grow (`Conditional`); ARCHITECTURE §9.2 adds modules 13 `lab` and 14
`grow`; permission matrix §9.6 records module capabilities.

| ID | Requirement | Source |
|---|---|---|
| R-01 | Module capabilities are computed server-side from account/eligibility/verification/grants; never stored on client or inferred from Hub visibility | Matrix §9.6; FAR-20; AGENTS Rule 4 |
| R-02 | `platform` owns a module registry descriptor: id, kind, display name, description, icon token, accent token, route base, required capability/eligibility expression, availability state, surface (`hub`/`contextual_only`/`both`), ordering, server-side flag | Proposal §5.2; FAR-03 |
| R-03 | Authenticated read endpoint returns caller-specific module availability (`available`, `needs_activation`, `ineligible`, `hidden`); no module data/eligibility leakage to other accounts | Proposal §5.2; architecture review 30 Dec 2026 |
| R-04 | Baseline capability names recorded and validated: `lab.access`, `lab.project.read`, `lab.project.write`, `lab.asset.publish`, `lab.template.manage`; `grow.access`, `grow.research.run`, `grow.campaign.manage`, `grow.connection.manage` | Founder approval 1 Jan 2027; matrix §9.6 |
| R-05 | Existing six activities and `/v1/activities` behaviour unchanged; no Lab/Grow UI cards, routes or live AI | EES v2.2; Option A decision 30 Dec 2026 |
| R-06 | Migration/RLS/grants, audit, OpenAPI + generated client updates, config contract unchanged unless required | Database rules; ARCHITECTURE §9; standards |
| R-07 | No `[OPEN]` decision resolved (AI provider, data-processing, retention, AI commercial model, Grow eligibility policy) | EES §5.6; register FAR-06/13/14/22 |

## 4. Scope and exclusions

### 4.1 Included

- Database migration under `supabase/migrations/` for `platform` module registry table(s) and any
  required enum/constraints, roles/grants/RLS, seeded/unreleased module descriptors (Lab/Grow hidden
  by default; no route exposure).
- Server-side capability computation additions for `lab.*`/`grow.*` module capabilities (pure
  computation, no storage of capabilities).
- `platform` service/repository + authenticated endpoint (e.g. `GET /v1/hub/modules`) returning
  caller-specific availability; audit events for admin/config changes if exposed; contract schemas
  and OpenAPI/generated client updates.
- Tests: capability allow/deny, availability states, hidden/unreleased defaults, ineligible/unknown
  account paths, no cross-account leakage, existing activity endpoint regression, migration/RLS
  tests.
- Task documentation, execution record and tracker entry in the Shared Foundations workstream folder.

### 4.2 Excluded

- Any UI change, `activity-switcher` change, Hub module cards, `/lab` or `/grow` routes/screens.
- `lab`/`grow` schemas/tables beyond registry descriptors; Lab/Grow business functionality.
- Contextual launch descriptor/contracts (`FND-002`), AI seam (`FND-003`), consent design (`FND-004`).
- Any live AI provider, model, credential, prompt or agent runtime; EP-06 not opened.
- Changing the six activities, existing shells/accents, auth/sessions or other modules' tables.
- Implementing Grow eligibility policy beyond registry placeholder/hidden default (policy `[OPEN]`).

## 5. Dependencies

- **Task dependencies:** none for coding; FND-002/FND-003 depend on capability names/registry from this task.
- **Decisions:** FAR-20 approved for planning; capability names confirmed 1 Jan 2027; module list/§9.6 applied. Provider/data-processing/retention/commercial model are not needed for this task and must not be assumed.
- **Evidence rule:** task is not `Ready`/`COMPLETED` without linked artifacts.

## 6. Implementation plan

1. Read this task document, `SHARED-FOUNDATIONS-ENTRY-RECORD.md`, plan, matrix §9.6, ARCHITECTURE §9.2/§9.6, database rules, standards §19 and existing capability/activity/platform code.
2. Inspect and reuse existing capability computation, repository/transaction helpers, migration/RLS patterns, OpenAPI generation and audit helpers; record reuse check.
3. Add migration + schema/registry descriptors and server service/repository + endpoint + contract schemas.
4. Add tests (allow/deny, hidden default, eligibility/ineligibility, no cross-account, regression).
5. Run targeted tests, DB migration tests/lint, typecheck, lint, OpenAPI diff/generate, config check as applicable.
6. Update execution record, request independent reviews, remediate, second review, final verification and founder approval before `COMPLETED`.

## 7. Existing components and reusability

| Component | Use or reason not reused |
|---|---|
| `server/src/modules/platform/*` | Own `platform` schema; extend for module registry descriptors and read endpoint |
| Capability computation engine in identity/session path | Reuse pure computation conventions; add additive module capabilities without storing them |
| Existing activity registry `/v1/activities` | Leave unchanged; module availability is separate (`platform`-owned) to avoid conflating activities and modules |
| Existing migration/RLS/role patterns | Reuse; no new role model |
| Existing audit log/outbox | Reuse for registry changes/audit; no new audit store |
| `packages/shared` + OpenAPI generator | Reuse for contracts/client generation |
| `activity-switcher.tsx` | Do not modify (no UI in this task) |

## 8. Expected affected files

- `supabase/migrations/<timestamp>_platform_add_module_registry.sql` — registry schema/RLS/grants/seed descriptors.
- `server/src/modules/platform/*` — registry service/repository/contracts + capability additions.
- `server/src/contracts/schemas.ts` / controller route registration — endpoint/schema.
- `packages/shared` / `openapi/openapi.json` / `packages/api-client` — generated contract updates.
- `tests/*` — new unit/integration/DB/contract tests; existing activity/capability tests if touched.
- `documents/Engineering-Execution/Platform-Architecture/Shared-Foundations/execution-records/FND-001.md` — execution record.

## 9. Acceptance criteria

- Module capability names are computed server-side and returned truthfully; capabilities are never stored.
- Registry descriptors exist for Lab and Grow with default hidden/unreleased availability; no UI route/card is exposed.
- Authenticated endpoint returns caller-specific availability; unauthorised/other-account data is denied; unknown/ineligible cases return truthful states.
- Existing six activity endpoint/capability behaviour is unchanged (regression tests).
- Migration/RLS/grants pass database tests and lint; OpenAPI/client diff clean; no secrets/PII in logs/responses.
- No AI provider/network/credential code; no `[OPEN]` decision assumed; no EP phase opened/closed.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Requirements R-01–R07 satisfied with tests including deny paths | Test output, diff, review reports |
| DoD-02 | Targeted tests, DB migration tests/lint, typecheck, lint, OpenAPI check pass; full checks as feasible | Command output |
| DoD-03 | Required specialists completed independent review bound to final revision; no blocking/critical/high findings; medium corrected or founder-accepted; second review passed after corrections | Specialist reports/verdicts |
| DoD-04 | Execution record, tracker entry and founder task-completion approval recorded | Links/approval reference |
| DoD-05 | No EP phase opened/closed; not represented as EP exit evidence; no UI/AI scope added | Task record/review confirmation |

## 11. Testing and verification requirements

- Capability allow/deny tests for each new module capability; hidden default; `needs_activation`/`ineligible` paths.
- Registry endpoint authentication/authorisation, cross-account/deny, invalid/unknown module handling.
- Existing activity and capability regression tests.
- Migration reset/application, RLS/role tests (`pnpm test:db` / applicable migration verification), `pnpm typecheck`, `pnpm lint`, `pnpm openapi:check` (or project equivalents).
- Record actual results, skips, limitations in execution record.

## 12. Security and regression considerations

- New capability namespace is an authorisation boundary: deny-by-default, server-side enforcement, action-time re-check; capability names not client-forgeable.
- RLS/grants least privilege; registry admin writes (if exposed) require appropriate capability and audit.
- No cross-account availability inference; no PII in responses/logs; no secrets.
- No regression to the six activities, shells, Hub UI or existing sessions. Threat model/OWASP baseline applies.

## 13. Independent specialist review requirements

- Mandatory independent `code-reviewer` review; `security-auditor`, `architecture-reviewer`, `test-reviewer`, `database-reviewer` reviews as selected above under protocol v1.1 §17.
- Review original requirements, actual diff, callers, authorisation boundaries, DB integrity and tests.
- Correct confirmed findings, add fail-before/pass-after regression evidence where applicable, obtain mandatory second reviews after corrections.
- Main agent must not self-approve; founder approval recorded before `COMPLETED`.
