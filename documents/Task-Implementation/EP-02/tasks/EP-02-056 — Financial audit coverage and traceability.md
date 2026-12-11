# EP-02-056 — Financial audit coverage and traceability

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-02-056` |
| **Task title** | Financial audit coverage and traceability |
| **Parent phase** | `EP-02` — Trust, Identity & Financial Integrity Engine |
| **Priority** | Critical |
| **GOV-09 class** | [FOUNDER] (provisional; confirm at G0) |
| **Execution order** | 32 of 40 |
| **Governing plan** | EP-02 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-ENTRY-RECORD.md` |

## 2. Objective

Ensure every verification decision and financial mutation emits an audit event with actor, target, before/after summary, reason, correlation ID and capability.

## 3. Scope

### 3.1 Included

- Ensure every verification decision and financial mutation emits an audit event with actor, target, before/after summary, reason, correlation ID and capability.
- Complete audit list for EP-02 verification and financial actions.
- Audit event and effect in one transaction.
- Traceability from action to entry, posting, provider reference and reconciliation.

### 3.2 Excluded

- Any Buy, Hire, Errand, Sell, Offer-services or Logistics transaction flow.
- Escrow release timing, dispute outcomes, refunds or cancellation policy while BD-D03 is open.
- Fee computation, take-rate application, commission or promoted placement.
- Multi-currency conversion or FX.
- Production deployment or G4.
- Any edit to `src/app/App.tsx`, `VISUAL-IDENTITY.md`, the permission matrix, the database rules or `ARCHITECTURE.md`.
- Escrow release and dispute outcomes.
- Fee computation or marketplace settlement.
- Manual adjustment of a production ledger outside an approved operation.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | The task objective and scope in §2–§3 are implemented exactly. | Task document; EP-02 plan §10 |
| R-02 | Approved architecture, security and database rules are respected. | `AGENTS.md`; `ARCHITECTURE.md`; standards; database rules |
| R-03 | Existing modules, services and utilities are inspected and reused; no parallel implementation is introduced. | `AGENTS.md` §3; EES §8.4 |
| R-04 | The service layer remains authoritative and RLS remains defence in depth. | `ARCHITECTURE.md` §10.2; database rules §6.2 |
| R-05 | Relevant tests, including every deny path, are implemented and pass. | Standards §10; EP-02 plan §4 |
| R-06 | No marketplace transaction flow, production deployment or out-of-scope feature is added. | EP-02 plan §5.2 |
| R-07 | The expected outcome is: The audit list is complete for EP-02 actions; a missing event fails a test; the event and effect share a transaction; no update/delete path exists; traceability links action → entry → posting → provider reference → reconciliation. | EP-02-056 |

## 5. Dependencies

- **Task dependencies:** EP-02-015/016/031/052/053/055; EP-01-036; CP-005.
- **Phase prerequisite:** `EP-02-001` must record EP-01 G5 and every entry decision before this task is eligible.
- **Global prerequisites:** EP-01 G5; funds-custody register; VFD written scope; KYC ladder; verification vendor; second reviewer.
- **Evidence rule:** a dependency is satisfied only by a linked artefact, not by a status sentence.

## 6. Implementation plan

1. Read this task document, the approved phase plan, the EP-02 entry record and the relevant approved documents.
2. Inspect the ledger, provider port, payout-account and audit paths.
3. Confirm the payer-name ruling and the approved destination model.
4. Implement binding, encryption and account-name enquiry.
5. Implement payer match and deposit posting with idempotency.
6. Implement payout eligibility, approval and execution.
7. Schedule reconciliation and prove the audit traceability chain.
8. Produce the evidence, update this document, update the tracker and write the execution record.

## 7. Existing components and reusability

Inspect before creating. Reuse or extend the following; do not create a parallel implementation:

- `server/src/modules/finance` for ledger, payout and limits.
- `server/src/integrations/vfd` for account enquiry and transfers.
- `server/src/modules/admin/approvals.service.ts` for maker-checker.
- `server/src/modules/platform` for audit, outbox and idempotency.
- EP-01 worker and queue for reconciliation.

The task DoD must record what was inspected and why nothing existing served the need.

## 8. Files and systems affected

Anticipated paths; updated after implementation.

- `server/src/modules/platform/audit.ts`, `server/src/modules/platform/audit-actions.ts`
- `server/src/modules/admin/verification.service.ts`, `server/src/modules/profile/verification.service.ts`
- `server/src/modules/finance/**` — trace, payout execution, payout account, deposit posting, provider reference, reconciliation
- `server/src/modules/identity/identity.service.ts` — KYC tier audit summary
- `server/src/api/finance-trace.controller.ts`
- `server/src/contracts/schemas.ts` and `server/src/openapi/operations.ts`
- `supabase/migrations/20261208000100`–`20261208000300`
- `tests/audit-coverage.test.ts`, `tests/audit-enforcement.test.ts`, `tests/finance-trace.test.ts`, `tests/audit-trace-integration.test.ts`
- `supabase/schema-baseline.txt`, `openapi/openapi.json`, `packages/api-client/src/index.ts`

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | The expected outcome is achieved: The audit list is complete for EP-02 actions; a missing event fails a test; the event and effect share a transaction; no update/delete path exists; traceability links action → entry → posting → provider reference → reconciliation. | Linked artefact in the execution record |
| DoD-02 | Every dependency is satisfied or explicitly recorded as a blocker | Dependency table |
| DoD-03 | `pnpm typecheck`, `pnpm lint`, `pnpm test` and the relevant database/contract gates pass | Command output |
| DoD-04 | Every new allow path has a deny test where the task touches verification, finance, evidence or admin authority | Test names and results |
| DoD-05 | The audit-readiness impact note is recorded where the task touches identity, money, personal data or a trust boundary | Impact note |
| DoD-06 | No parallel implementation, duplicate vocabulary or unapproved dependency is introduced | Reuse check |
| DoD-07 | Task document, tracker and execution record are current | Links |
| DoD-08 | No production code or feature outside EP-02 scope is added | Diff review |

## 10. Acceptance criteria

- The behaviour described in the objective is observable on staging or in an automated test.
- A reviewer who did not write the change can inspect the evidence and reach the same conclusion.
- The deny path is proven, not asserted.
- No marketplace transaction flow is added.
- The change remains inside the approved phase scope.

## 11. Testing and validation

Planned tests; no run is claimed until the execution record records the result.

- `tests/audit-coverage.test.ts` — every emitted EP-02 action is declared, and every declaration has an
  emit site.
- `tests/audit-enforcement.test.ts` — a target, capability, outcome or prior-state mismatch is refused
  before the insert.
- `tests/finance-trace.test.ts` — mapping, empty sections, correlation validation before the query.
- `tests/audit-trace-integration.test.ts` — the trace chain, the `42501` deny, `UPDATE`/`DELETE`/`TRUNCATE`
  rejection, and the audit row rolling back with its effect.
- `tests/openapi-contract.test.ts`, `tests/openapi-route-coverage.test.ts` — the trace operation and
  controller are part of the documented surface.

## 12. Risks and considerations

- A false payer match credits the wrong person.
- A payout bypasses the service gate through a direct write.
- The provider has no reliable reconciliation source.
- The phase entry gate may remain blocked; no implementation may start while `EP-02-001` is blocked.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-08 |
| **Execution record** | `documents/Task-Implementation/EP-02/execution-records/EP-02-056.md` |
| **Blocked by** | Nothing for this task. The phase gate (`EP-02-001` G5) and the merge order (`#213` before `#215`, both after the `07bc3e8` dispatch) remain open and are recorded in the execution record. |
| **Notes** | The declared audit catalogue (`audit-actions.ts`), pre-insert enforcement (`assertDeclared`), prior-state read for verification decisions (`20261208000100`), correlation trace (`finance.trace_correlation`, `GET /v1/control/finance/trace/{correlationId}`) and the audit-log truncate guard (`20261208000200`) are built. Full `pnpm test` green (109 files, 893 tests); the trace contract regenerated to 93 paths. CI run `47999347572` at `054d2ec` passed every job, including the 6 audit-trace database tests and `db:diff: no schema change`. The first CI run failed on two test-fixture defects (autocommit versus the deferrable ledger balance trigger, and an order-dependent audit row), both fixed and recorded in the execution record §9. |

### 13.1 Implementation notes

- `EP02_AUDIT_ACTIONS` declares 31 actions with `targetType`, `authority`, `reason` and `beforeSummary`
  posture. Authority is `capability` (exact key enforced), `self_service` (no grantable permission;
  capability deliberately null) or `system` (note names the worker or webhook).
- `appendAudit` refuses a wrong target, a missing or wrong capability, a capability on a self-service or
  system action, a missing outcome summary, a missing prior state where required, and a missing reason.
- `tests/audit-coverage.test.ts` enforces both directions against the server source: emitted-but-undeclared
  and declared-but-unemitted both fail.
- Verification decisions read the prior state through `admin.verification_decision_context`, a read-only
  definer function, and emit `verification.approved|rejected|information_requested` explicitly; an unknown
  review status throws.
- `finance.trace_correlation` returns five JSON arrays keyed by link. Numerics are cast to text so the
  transport matches the money contract. Empty sections are real answers. A missing-in-ledger difference
  has no entry to join and is read from the run report.
- `platform.audit_log` gains a `BEFORE TRUNCATE` guard for parity with the ledger; `UPDATE` and `DELETE`
  were already rejected row by row.
- The trace controller requires `admin.report.read` twice, audits the read as `finance.trace_read`, and is
  registered in `app.module.ts`.

