# EP-UPD-004 — Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-004` — Phase 2 engineering decision and risk-acceptance workflow |
| **Programme** | Engineering Update Management — Phase 2 |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-004-decision-workflow`; initial implementation commit recorded in Git history |
| **Current / final status** | `REQUIRES_REVIEW` — implementation and developer verification complete; independent specialist review pending |
| **Founder approval status** | Phase 2 direction authorised by founder "approve" 26 December 2026; completion approval pending |

## 1. Implementation summary

Extended the existing typed approval engine with Phase 2 engineering decisions and risk acceptances:

- Migration `20261226000500_engineering_add_decisions.sql`: `engineering.decisions` (linked 1:1 to `admin.approval_requests`, approval reference, action type, component/version/advisory, rationale, server-captured evidence ≤64 KB, status and decider snapshot), forced RLS, capability-gated API SELECT, definer functions `engineering.request_decision`, `engineering.list_decisions`, `engineering.get_decision`, `engineering.decide_decision`, and `admin.create_engineering_approval_request`; extended `admin.decide_approval` with `engineering.update_decision`/`engineering.risk_acceptance` branches synchronising status and requiring `admin.engineering.decide`.
- New governance permissions/capabilities `admin.engineering.request` and `admin.engineering.decide`, seeded to founder and governance_admin; shared/domain capability lists updated.
- API: overview now includes bounded `decisions` (pending first, max 200); new `POST /v1/control/engineering/decisions` and `POST /v1/control/engineering/decisions/{id}/decide`; controller checks platform capability before calling service; service records audit events and maps errors; existing `ApprovalsService` audit now uses the approval target type.
- Control Portal: new `Decisions & risk` tab with truthful governance-only wording, evidence/status list, request form (component/current version, target version or advisory, rationale) gated by `admin.engineering.request`, approve/reject actions gated by `admin.engineering.decide`.
- OpenAPI/client regenerated (265 paths), schema baseline regenerated (128 migrations), architecture module row updated.
- Decisions are governance records only: no installation, deployment, GitHub promotion, Telegram or automated change action was added.

## 2. Files created or modified

| Action | Path |
|---|---|
| Created | `supabase/migrations/20261226000500_engineering_add_decisions.sql` |
| Modified | `packages/shared/src/capabilities.ts`, `server/src/domain/capabilities.ts` |
| Modified | `server/src/contracts/schemas.ts`, `server/src/openapi/operations.ts`, `server/src/openapi/schemas.ts` |
| Generated | `openapi/openapi.json`, `packages/api-client/src/index.ts` |
| Modified | `server/src/modules/engineering/{engineering,engineering.service,index}.ts`, `server/src/api/engineering.controller.ts`, `server/src/modules/admin/approvals.service.ts` |
| Modified | `apps/control/src/{EngineeringUpdatePage,App,api}.tsx/ts` |
| Modified | `supabase/schema-baseline.txt`, `scripts/test-db-migrations.mjs`, `documents/Context/ARCHITECTURE.md` |
| Modified tests | `tests/{workspace-contracts,engineering-capability,engineering-update-page,engineering-service,engineering-api}.test.ts(x)` |
| Created docs | EP-UPD-004 task and execution records |

## 3. Security, architecture and regression considerations

- Requester and approver are separated by the existing maker-checker engine: requester holds `admin.engineering.request`; a different approver must hold `admin.approval.decide` and `admin.engineering.decide`; self-decision, duplicate pending and already-decided requests are refused.
- `engineering.decisions` forces RLS; API has SELECT only via capability-gated policy; no worker privileges; only definer functions write. Engineering read functions read only engineering-owned tables; the admin approval engine owns approval tables/identity snapshots and updates the engineering decision status as the approval action.
- Evidence is captured server-side from current installations/releases/advisories, bounded to 64 KB, and is not client-supplied.
- New capabilities are seeded only to founder and governance_admin; auditor retains read-only engineering access.
- Decisions never install, deploy or approve a release; GitHub production promotion remains separate (Phase 4). No financial/identity/AI/runtime path changed.

## 4. Audit-readiness impact note

Adds typed approval actions, immutable decision/evidence records and audit events (`engineering.decision_requested`, `engineering.decision_approved`/`_rejected`) plus existing approval audit entries. No automatic retention deletion; decisions are retained with the other engineering records pending approved retention periods.

## 5. Specialist selection and assignments

| Specialist | Required | Rationale | Assignment | Verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes — mandatory | Implementation, contracts, UI and scope | Branch commit | Pending |
| `architecture-reviewer` | Yes | Approval-engine extension, module/schema boundaries | Same revision | Pending |
| `security-auditor` | Yes | Maker-checker, capabilities, RLS/grants, evidence integrity | Same revision | Pending |
| `database-reviewer` | Yes | Migration, functions, constraints/RLS/indexes, baseline | Same revision | Pending |
| `test-reviewer` | Yes | DB/API/capability/UI tests and evidence | Same revision | Pending |
| `ui-ux-product-experience-specialist` | Yes | Decisions tab, forms, evidence and capability states | Same revision | Pending |

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| Migration / DB suite | `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm test:db` | Pass — 128 migrations; 10 engineering tables forced RLS; 10 capability-gated API policies; least-privilege grants/functions; decision request evidence capture, unauthorised refusal, self-decision refusal, second-approver approval and decision list verified |
| Schema baseline | disposable DB apply + `db-schema-snapshot.mjs --out supabase/schema-baseline.txt` | Regenerated — includes decisions table, constraints, indexes, policies, functions, permissions |
| Targeted tests | `vitest run` engineering update page/service/api/capability + workspace contracts + openapi route coverage + audience declaration | Pass — 46 tests |
| OpenAPI | `pnpm openapi:generate` | Pass — 265 paths; generated client updated |
| Typecheck | `pnpm typecheck` | Pass |
| Boundaries | `pnpm lint:boundaries` | Pass — 11 server modules |
| Format | `pnpm format:check` | Pass — 600 changed files |
| Lint | `pnpm lint` | Pass — 0 baseline/new/stale |

Full suite, build and `test:gates`/`agents:check`/`docs:check` to be run before final completion gate.

## 7. Git status

Branch `feat/ep-upd-004-decision-workflow`, based on `staging` at `1166ced`; initial implementation committed; no push/PR/merge.

## 8. Initial independent specialist reports

Pending review requests.

## 9. Findings and remediation

Pending.

## 10. Second independent review

Pending if findings require remediation.

## 11. Final verification gate

Implementation and focused developer checks complete; independent specialist reviews and full final checks pending.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | R-01–R07 implemented within scope | Met in branch |
| DoD-02 | Targeted/full checks and DB migrations pass | Focused checks met; full gate pending |
| DoD-03 | Independent specialist reviews recorded | Pending |
| DoD-04 | Founder completion approval | Pending |

## 13. Outstanding issues

- Independent reviews and full final verification pending.
- Decision records do not implement automated scoring/priority policy (not approved), deployment/GitHub promotion (Phase 4) or Telegram (Phase 3).
- Retention periods remain `[OPEN]`; no automatic deletion.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (Phase 2 direction authorised 26 December 2026: "approve") |
| Approval scope | Phase 2 engineering decision and risk-acceptance workflow |
| Task status | `REQUIRES_REVIEW` |
| Next authorised action | Independent specialist review, remediation if needed, full verification and founder completion decision |
