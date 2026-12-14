# EP-02-055 — Reconciliation job and exception reporting

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-02-055` |
| **Task title** | Reconciliation job and exception reporting |
| **Parent phase** | `EP-02` — Trust, Identity & Financial Integrity Engine |
| **Priority** | Critical |
| **GOV-09 class** | [FOUNDER] (provisional; confirm at G0) |
| **Execution order** | 31 of 40 |
| **Governing plan** | EP-02 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-ENTRY-RECORD.md` |

## 2. Objective

Schedule a reconciliation run that compares provider settlement/status data with the ledger and produces a report with differences and owners.

## 3. Scope

### 3.1 Included

- Schedule a reconciliation run that compares provider settlement/status data with the ledger and produces a report with differences and owners.
- Scheduled reconciliation against provider settlement/status data.
- Report with period, totals, differences and owners.
- Seeded-mismatch detection and alerting.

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
| R-07 | The expected outcome is: Each run records period, provider totals, ledger totals, differences, owner and resolution; a seeded mismatch is detected and alerted; a clean run produces zero differences; the report is retained as evidence. | EP-02-055 |

## 5. Dependencies

- **Task dependencies:** EP-02-043/044/052/053; worker.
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

Anticipated paths; update this section if implementation reveals more.

- `server/src/modules/finance/**`
- `server/src/integrations/vfd/**`
- `server/src/contracts/schemas.ts` and `server/src/openapi/operations.ts`
- `server/src/worker/**` reconciliation handler
- `tests/finance*.test.ts`, `tests/reconciliation*.test.ts`

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | The expected outcome is achieved: Each run records period, provider totals, ledger totals, differences, owner and resolution; a seeded mismatch is detected and alerted; a clean run produces zero differences; the report is retained as evidence. | Linked artefact in the execution record |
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

- Payer match and mismatch tests, including normalisation variants.
- Deposit replay and duplicate-provider-event tests.
- Payout deny tests for unbound, unverified, mismatched and `tier_0`.
- RLS deny tests independent of the service layer.
- Reconciliation seeded-mismatch test.

## 12. Risks and considerations

- A false payer match credits the wrong person.
- A payout bypasses the service gate through a direct write.
- The provider has no reliable reconciliation source.
- The phase entry gate may remain blocked; no implementation may start while `EP-02-001` is blocked.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-07 (implemented); 2026-12-13 (live window closed) |
| **Execution record** | `documents/Task-Implementation/EP-02/execution-records/EP-02-055.md` |
| **Blocked by** | - (the EP-02 entry gate remains open at phase level; it is not a task DoD) |
| **Notes** | Scheduled provider-versus-ledger run (`reconciliation.ts`, `reconciliation.service.ts`, `worker/reconciliation-worker.ts`), the `SettlementSource` port and Paystack adapter, the idempotent write path (`20261207000100`) and the exception report API (`GET /v1/control/finance/reconciliation[/{id}]`) are built. Full `pnpm test` green (106 files, 869 tests); the CI database job applied the migrations twice, verified the history, matched the schema baseline byte-for-byte and passed all 7 reconciliation DB tests on run `47990718273`. The live test-mode window then landed: three real windows from real test charges recorded a non-zero `mismatch` naming an undelivered charge, a non-zero `matched`, and a non-zero `matched` at `261.0000` / `261.0000` after a real Paystack delivery. |

### 13.1 Implementation notes

- A run is one row per `(provider, period_start, period_end, currency)`. A completed window returns its
  stored report; an incomplete one is resumed, and a provider failure leaves it `running`.
- The comparison is pure and money is integer minor units; the difference is signed in the contract
  while totals stay unsigned.
- Differences are upserted through `reconciliation_items_dedupe_idx`; a resumed run cannot duplicate
  evidence. Neither application role has a table grant on either table.
- `admin.report.read` is enforced at the controller edge and again inside the read functions; reads are
  audited.
- A mismatch writes the run, an item set, an audit row and one `logger.warn` alert. Without
  `RECONCILIATION_OWNER_USER_ID` it is recorded against `system` with an explicit unassigned note.


