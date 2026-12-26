# EP-UPD-004 - Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-004` - Phase 2 engineering decision and risk-acceptance workflow |
| **Programme** | Engineering Update Management - Phase 2 |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-004-decision-workflow`; reviewed revisions `191114c`, `2e07626`, `9a3d1be`; final second-review remediation committed on top of `9a3d1be` (see Section 7) |
| **Current / final status** | `REQUIRES_REVIEW` - second-review conditions remediated; final confirmation reviews, full verification gate and founder completion approval pending |
| **Founder approval status** | Phase 2 direction authorised by founder "approve" 26 December 2026; completion approval pending |

## 1. Implementation summary

Extended the existing typed approval engine with Phase 2 engineering decisions and risk acceptances:

- Migration `20261226000500_engineering_add_decisions.sql`: `engineering.decisions` (linked 1:1 to `admin.approval_requests`, approval reference, action type, component/version/advisory, rationale, server-captured evidence <= 64 KB, status and decider/requester snapshots), forced RLS, capability-gated API SELECT, migration-owner definer policies for all ten engineering tables, an immutability/non-deletion trigger, definer functions `engineering.request_decision`, `engineering.list_decisions`, `engineering.get_decision`, `engineering.decide_decision`, and owner-only `admin.create_engineering_approval_request`; extended `admin.decide_approval` with `engineering.update_decision`/`engineering.risk_acceptance` branches synchronising status and requiring `admin.engineering.decide` on both approve and reject.
- New governance permissions/capabilities `admin.engineering.request` and `admin.engineering.decide`, seeded to founder and governance_admin; shared/domain capability lists updated.
- API: overview now includes bounded `decisions` (pending first, max 200); new `POST /v1/control/engineering/decisions` and `POST /v1/control/engineering/decisions/{approvalRequestId}/decide`; controller authorises before parsing input and calls the service; service records audit events and maps SQLSTATEs to stable API errors; existing `ApprovalsService` audit now uses the approval target type.
- Control Portal: new `Decisions & risk` tab with truthful governance-only wording, structured evidence snapshots, request form (component/current version, target version or active linked advisory, rationale) gated by `admin.engineering.request`, and inline approve/reject confirmation with a reasoned decision form gated by both `admin.approval.decide` and `admin.engineering.decide`. Requesters cannot decide their own request in the UI; the database enforces the same rule.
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
| Modified | `apps/control/src/{EngineeringUpdatePage,App,api}.tsx/ts`, `apps/control/src/foundation.css` |
| Modified | `supabase/schema-baseline.txt`, `scripts/test-db-migrations.mjs`, `documents/Context/ARCHITECTURE.md` |
| Modified tests | `tests/{workspace-contracts,engineering-capability,engineering-update-page,engineering-service,engineering-api,audience-declaration}.test.ts(x)` |
| Created docs | EP-UPD-004 task and execution records |

## 3. Security, architecture and regression considerations

- Requester and approver are separated by the existing maker-checker engine: requester holds `admin.engineering.request`; a different approver must hold `admin.approval.decide` and `admin.engineering.decide`; self-decision, duplicate pending, already-decided and non-current installation requests are refused.
- `engineering.decisions` forces RLS; API has SELECT only via capability-gated policy and no INSERT/UPDATE/DELETE grant; no worker or readonly privileges; only definer functions write. Definer-owner policies cover all ten engineering tables without granting them to API/worker/readonly roles. `admin.create_engineering_approval_request` is owner-only.
- Engineering functions validate permission before target validation, and validate component/version/target/advisory/duplicate state before creating approval or decision rows. Risk acceptances require an active advisory linked to the component and current installed version; withdrawn and unlinked advisories are refused.
- Evidence is captured server-side from current installations/releases/advisories, bounded to 64 KB, immutable after insert, and never client-supplied. Decision rows reject deletion and post-decision updates in the database.
- `engineering.decide_decision` delegates maker-checker enforcement to `admin.decide_approval` and returns the decided row directly, so an approver with both decision permissions does not need engineering read authority.
- New capabilities are seeded only to founder and governance_admin; auditor retains read-only engineering access.
- Decisions never install, deploy or approve a release; GitHub production promotion remains separate (Phase 4). No financial, identity, AI or runtime path changed.

## 4. Audit-readiness impact note

Adds typed approval actions, immutable decision/evidence records and audit events (`engineering.decision_requested`, `engineering.decision_approved`/`_rejected`, `engineering.overview_read`) plus existing approval audit entries. No automatic retention deletion; decisions are retained with the other engineering records pending approved retention periods.

## 5. Specialist selection and assignments

| Specialist | Required | Rationale | First review (`191114c`) | Second review (`2e07626`) | Final-review state (`9a3d1be` + remediation) |
|---|---|---|---|---|---|
| `code-reviewer` | Yes - mandatory | Implementation, contracts, UI and scope | FAIL | No written report returned (tool limit) | Final confirmation requested |
| `architecture-reviewer` | Yes | Approval-engine extension, module/schema boundaries | PASS WITH CONDITIONS | PASS WITH CONDITIONS | PASS WITH CONDITIONS on `9a3d1be`; C-01 (update-decision advisory invariant) corrected in follow-up |
| `security-auditor` | Yes | Maker-checker, capabilities, RLS/grants, evidence integrity | FAIL | PASS WITH CONDITIONS | Second review reached inspection limit before final verdict; all inspected findings closed; final confirmation requested |
| `database-reviewer` | Yes | Migration, functions, constraints/RLS/indexes, baseline | FAIL | PASS (LOW observations) | Final review PASS WITH CONDITIONS on `9a3d1be`; LOW message/not-found/test refinements corrected in follow-up |
| `test-reviewer` | Yes | DB/API/capability/UI/contract tests and evidence | PASS WITH CONDITIONS | PASS WITH CONDITIONS | Final review PASS WITH CONDITIONS on `9a3d1be`; LOW filter/evidence/cap/sync/constraint refinements corrected in follow-up |
| `ui-ux-product-experience-specialist` | Yes | Decisions tab, forms, evidence and capability states | PASS WITH CONDITIONS | PASS WITH CONDITIONS | Final review PASS WITH CONDITIONS on `9a3d1be`; F1/F2/F3/F4/F5/F6 corrected in follow-up |

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| Migration / DB suite | `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm test:db` | Pass on final remediation - 128 migrations; assertions cover forced RLS, definer-owner policies, least-privilege grants, owner-only helper and helper validation, invalid actions/targets/advisories/withdrawn/unlinked/unknown-match/non-current refusals, update-decision advisory refusal, duplicate pending `23505` for risk and update, missing/self/unauthorised `42501` (both permission directions), approve and reject request+step status sync, already-decided `23514`, absent/non-engineering `decide_decision` guards, approver without read, list ordering and 200 cap, evidence environments/latest release/64 KB bound, table constraints, direct API write denial, immutability/delete/truncate guards and decision RLS visibility |
| Schema baseline | disposable DB apply + `db-schema-snapshot.mjs --out supabase/schema-baseline.txt` | Regenerated after final SQL changes |
| Targeted tests | `vitest run` engineering API/service/UI/capability + workspace contracts + audience declaration + openapi route coverage | Pass on final remediation - 56 tests |
| OpenAPI | `pnpm openapi:generate` | Pass - 265 paths; generated client and request contract updated |
| Typecheck | `pnpm typecheck` | Pass on final remediation |
| Format | `pnpm format` | Pass on final remediation |

Full suite, build, checks and gates still to be run after the final confirmation review.

## 7. Git status

Branch `feat/ep-upd-004-decision-workflow`, based on `staging` at `1166ced`; revisions `191114c` (initial), `2e07626` (first-review remediation), `9a3d1be` (second-review remediation) and the follow-up final-review remediation commit. No push, PR or merge; the migration was never applied to a shared environment and was amended in place on this unmerged branch.

## 8. Initial independent specialist reports on `191114c`

All six selected specialists reviewed the initial implementation independently and read-only.

| Specialist | Verdict | Principal findings |
|---|---|---|
| `code-reviewer` | FAIL | HIGH: reject path did not require `admin.engineering.decide`. MEDIUM: advisory linkage not validated; no DB immutability trigger; ambiguous decision path id; request input named `advisoryId` while storing advisory code; missing negative decision DB tests. LOW/INFO corrections were also recorded. |
| `architecture-reviewer` | PASS WITH CONDITIONS | Mandatory: reject permission. Conditions: decider read dependency; document admin approval-engine coupling to engineering decision rows; remove speculative `cancelled` status; naming consistency; validate before mutation; helper grant tightening; cosmetic dash restoration. |
| `security-auditor` | FAIL | Reject path lacked engineering-decision permission; missing definer/owner RLS policies; helper executable by API role; immutability trigger absent; action guard/error mapping/naming gaps. |
| `database-reviewer` | FAIL | HIGH: reject permission; helper API-executable/unvalidated boundary; missing definer RLS policies including Phase 1 engineering tables. MEDIUM: advisory association/withdrawn validation; immutability and table checks; DB test gaps; preserve existing decision text. |
| `test-reviewer` | PASS WITH CONDITIONS | Missing duplicate/already-decided/reject/update-decision/validation DB tests; service audit and error-mapping tests; dual-permission and negative capability tests; evidence/grant assertions; decisions RLS visibility; SQLSTATE assertions; UI capability matrix; audience declaration omitted EngineeringController; parse-before-authorise ordering. |
| `ui-ux-product-experience-specialist` | PASS WITH CONDITIONS | Prompt-based decide UX lacked inline confirmation; decide gating needed both permissions; own pending requests needed a non-actionable state; withdrawn/empty advisory picker handling; accessible per-row names; structured evidence summary; required fields/hints/errors and disabled-submit explanation; empty target state; truncation/cap disclosure; per-row busy state. |

## 9. Findings and remediation

| ID | Finding | Remediation in working revision | Verification |
|---|---|---|---|
| HIGH-01 | Reject path omitted `admin.engineering.decide` | Permission now checked early in `admin.decide_approval` for engineering actions before payload validation, and retained in both reject and approve branches | DB tests refuse approve and reject with an approval-only approver (`42501`), including short-reason precedence |
| HIGH-02 | `admin.create_engineering_approval_request` granted to API role | Execute revoked from PUBLIC and `hivorr_api`; helper is owner-only and still validates | DB grant assertions plus direct API-role and helper call refusal |
| HIGH-03 | Missing definer/owner RLS policies | Added `*_definer_all` policies for all ten engineering tables to `hivorr_migrator` and `postgres` only | DB checks 10 policies, `cmd=ALL`, allowed roles, excluded API/worker/readonly |
| HIGH-04 | Advisory not validated against component current installation or withdrawal | Risk acceptance requires an advisory linked to `(component_id, installed_version)` and refuses withdrawn/withdrawn-match and unlinked advisories; target version refused for risk acceptance | DB negative tests for unknown, unlinked, withdrawn, non-current and target-on-risk cases |
| HIGH-05 | No database immutability/non-deletion guard | Added `engineering_decisions_guard` trigger: denies DELETE, immutable-column changes and updates after decision | DB trigger tests for evidence mutation, decided-row update and delete |
| MEDIUM-01 | Ambiguous `/decisions/{id}/decide` parameter | Renamed to `/decisions/{approvalRequestId}/decide` in controller, OpenAPI and generated client | OpenAPI regenerated; API/UI/client tests pass |
| MEDIUM-02 | Request input `advisoryId` actually carried advisory code | Renamed to `advisoryCode` across contract, controller, service, client/UI and tests | Typecheck and targeted tests pass |
| MEDIUM-03 | Speculative `cancelled` decision status | Removed from SQL check, domain types, contracts, client and UI | Targeted tests and DB suite pass |
| MEDIUM-04 | `decide_decision` depended on engineering read | Returns decided row directly without `get_decision`; still delegates to `admin.decide_approval` | DB test shows approver without engineering read can decide but cannot list; separate read gate test passes |
| MEDIUM-05 | Weak service error mapping and absent audit tests | Mapped `42501`, `P0002`, `23505`, `23514`, `22023`, `22P02` to stable API errors by SQLSTATE and error token; added service audit/error tests | Service tests cover request/approve/reject audit payloads and mapped error cases |
| MEDIUM-06 | Admin updated engineering rows without explicit architectural documentation | Updated `ARCHITECTURE.md` module row to document typed approval-engine ownership and engineering decision write coupling | Architecture documentation review pending |
| MEDIUM-07 | DB tests lacked negative, invariants and RLS coverage | Expanded `scripts/test-db-migrations.mjs` with SQLSTATE-asserted negative cases, permission order, reject sync, update decisions, decider-without-read, helper denial, table/grant checks, decision RLS, immutability and definer policies | `pnpm test:db` passes |
| MEDIUM-08 | UI decide used `window.prompt` and only engineering permission | Replaced with inline per-row confirmation/reason form; requires both approval and engineering decision capabilities; own pending request is non-actionable | UI tests cover capability combinations, own request and accessible per-row labels |
| MEDIUM-09 | Advisory picker could offer withdrawn or irrelevant advisories; form lacked required/hints/errors/empty states | Picker filters to active advisories for the selected component/current version, shows empty guidance, disables submission with explanation, adds required/min/max/hints, empty-installation state and 200-decision cap disclosure | UI static render tests cover hints/explanation/disclosure; code review pending |
| MEDIUM-10 | Evidence/summary and accessibility were weak | Added structured evidence definition list, raw JSON disclosure, per-row aria labels and `aria-busy`, labelled forms | UI tests cover evidence and button labels |
| LOW-01 | Existing case-decision text changed to `n/a` | Restored original em dash text in `admin.decide_approval` | Source inspection |
| LOW-02 | Controller parsed body before authorising | Controller authorises before parsing for request and decide endpoints | API tests verify denied invalid payload returns `FORBIDDEN` |
| LOW-03 | `EngineeringController` omitted from audience declaration test | Added to controller list and control-only assertion | Audience test passes |
| LOW-04 | Request function mutated before full validation | Permission/action/rationale/component/version/target/advisory/duplicate validation now precedes approval-request and decision insertion; helper still rechecks | DB suite passes; source inspection |

### Second-review and final-review remediation

Second independent reviews were performed on `2e07626`; subsequent final independent reviews were performed on `9a3d1be` after closing the second-review conditions. Findings and dispositions:

| Finding | Source | Remediation |
|---|---|---|
| Explicitly document `admin.decide_approval` -> `engineering.decisions` write coupling and owner-only helper | Architecture MEDIUM | `ARCHITECTURE.md` module row and explicit typed engineering approval extension note added |
| Guard `engineering.decide_decision` to engineering action types and distinguish absent requests | Architecture MEDIUM-02, DB LOW | Function checks `admin.approval.decide`, returns `P0002` for absent request, refuses non-engineering actions with `22023`; DB tests added |
| Optional advisory on update decisions bypassed pending uniqueness | Architecture C-01 MEDIUM | `advisoryCode` forbidden for `engineering.update_decision` in contract super-refinement, SQL function and named table constraint; negative contract and DB tests added |
| UI decide gating referenced non-existent `admin.approval.decide` capability | Security / UI LOW | Gating now combines `admin.engineering.decide` capability with `admin.approval.decide` from authority `permissions`; `App.tsx` passes `own.permissions`; tests updated |
| Helper-side component validation and tighter table checks | Security LOW | Helper checks component existence; named status/action target constraints require `decider_name` null while pending and forbid advisory on update / target on risk acceptance; direct tests added |
| Advisory `unknown` match offered by UI while server refuses it | UI F1 MEDIUM, Test LOW | Helper filters to `matchStatus === "affected"`; unit test excludes unknown/withdrawn/wrong-version/other-component |
| Truncate guard message named audit log | DB LOW | Engineering-specific `reject_decision_truncate()` raises a clear append-only message; DB test asserts it |
| Pending `decider_name` and evidence size direct-DB gaps | DB LOW / Test LOW | Direct constraint tests added; evidence capacity/latest-release/environment coverage added |
| UI focus after successful decision and confirm accessible names | UI F3/F4 MEDIUM, F5 LOW | Successful submit moves focus to decisions heading; cancel returns focus to trigger; confirm button accessible name uses visible "Confirm approval/rejection {reference}"; reason textarea accessible name includes "(required)"; pure label helper test added |
| UI permission explanation wording, environment display and cap wording | UI F2/F6, UX-R3/R4 | Neutral permission explanation, aggregated environment list on target option, and cap copy states older decisions are not listed |
| Schema baseline and stable constraint names | Test LOW / DB | Named checks `decisions_status_shape_check` / `decisions_action_target_check`; baseline regenerated |
| Service mapping fixture mismatch and data-integrity message | Test INFO / Security LOW | Mapped immutable/data-integrity failures and aligned tests |
| Execution record bookkeeping | Architecture/Test/UI LOW | This record updated with revisions, second/final review outcomes and remediation evidence |

## 10. Second independent review

Second reviews were requested on `2e07626` from all six selected specialists. Results:

- `code-reviewer`: tool/step limit reached before a report was returned; no verdict recorded from that pass.
- `architecture-reviewer`: PASS WITH CONDITIONS (two MEDIUM conditions plus LOW items).
- `security-auditor`: PASS WITH CONDITIONS (no blocking findings; UI capability-gating defect and defence-in-depth LOW items).
- `database-reviewer`: PASS (no BLOCKING/CRITICAL/HIGH/MEDIUM; LOW observations).
- `test-reviewer`: PASS WITH CONDITIONS (no BLOCKING/CRITICAL/HIGH/MEDIUM; MEDIUM test additions required).
- `ui-ux-product-experience-specialist`: PASS WITH CONDITIONS (focus management and low UX items).

Conditions were remediated in `9a3d1be` and the follow-up commit. Final confirmation reviews on `9a3d1be` plus the follow-up commit are recorded in Section 10A.

### 10A. Final confirmation reviews on `9a3d1be` and follow-up remediation

| Specialist | Verdict on `9a3d1be` | Remaining findings and disposition |
|---|---|---|
| `code-reviewer` | Final report requested on the follow-up commit | Pending recorded verdict |
| `architecture-reviewer` | PASS WITH CONDITIONS | C-01 update-decision advisory MEDIUM and LOW picker/bookkeeping items corrected in follow-up |
| `security-auditor` | Inspection limit reached before final verdict; inspected conditions closed | Final focused confirmation requested on follow-up commit |
| `database-reviewer` | PASS WITH CONDITIONS (LOW only) | Truncate message, absent-request classification and direct-DB test gaps corrected in follow-up |
| `test-reviewer` | PASS WITH CONDITIONS (LOW only) | Unknown-match filter, evidence bounds, 200 cap, reject step sync, stable constraint name and mapping fixture corrected in follow-up |
| `ui-ux-product-experience-specialist` | PASS WITH CONDITIONS | F1 unknown-match, F2 wording, F3 confirm label, F4 success focus, F5/F6 low items corrected in follow-up |

Final confirmation reviews were then requested on the follow-up commit; their verdicts and the full verification gate are recorded in the completion update to this record.

## 11. Final verification gate

Second-review conditions and final-review conditions have been remediated in code, SQL and tests. Final confirmation reviews and the full repository verification gate remain pending before founder approval.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | R-01-R07 implemented within scope | Met in reviewed branch |
| DoD-02 | Targeted/full checks and DB migrations pass | Focused checks and `test:db` pass after final remediation; full gate pending |
| DoD-03 | Independent specialist reviews recorded with findings resolved | Initial and second reviews recorded; final confirmation reviews pending |
| DoD-04 | Founder completion approval | Pending |

## 13. Outstanding issues

- Final confirmation reviews and full final verification pending.
- Interactive browser/screen-reader walkthrough of the inline decide form is a recorded static-review limitation (no DOM test runtime added; pure helper/label tests and code inspection cover the logic).
- An approver with both decision permissions but without `admin.engineering.read` is refused the Control Portal engineering page; seeded founder/governance_admin roles hold read. Recorded as an accepted UI access limitation.
- Decision records do not implement automated scoring/priority policy (not approved), deployment/GitHub promotion (Phase 4) or Telegram (Phase 3).
- Retention periods remain `[OPEN]`; no automatic deletion.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (Phase 2 direction authorised 26 December 2026: "approve") |
| Approval scope | Phase 2 engineering decision and risk-acceptance workflow |
| Task status | `REQUIRES_REVIEW` |
| Next authorised action | Final confirmation specialist reviews, full verification gate and founder completion decision |
