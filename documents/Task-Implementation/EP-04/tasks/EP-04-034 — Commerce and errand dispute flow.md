# EP-04-034 — Commerce and errand dispute flow

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-034` |
| **Task title** | Commerce and errand dispute flow |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[FOUNDER]` / `[REVIEW]` — dispute outcomes, refunds and dual control |
| **Execution order** | 19 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Let a party open a commerce/errand/delivery dispute, link private evidence and route it through the
existing admin case/evidence/approval spine with dual control for refund/release/partial split
outcomes — providing an evidenced remedy across all three parties without inventing a second
governance system.

## 3. Scope

### 3.1 Included

- Party-only dispute opening/reading for the three parties to an order/errand (buyer/requester,
  seller, assigned rider): dispute linked to the order/errand/delivery, constrained procedural
  statuses, reason, timestamps; non-party receives not-found.
- Private dispute evidence linked to the existing `private-documents`/evidence controls: upload,
  scanning, signed short-lived read, audit, retain-and-hold; no public URL or inline blobs.
- Integration with the existing admin case/evidence/approval spine via public interfaces/read
  models (no second admin model, no cross-schema feature joins): case linkage, evidence
  references, recommendation/approval records and dual control.
- Outcomes limited to D-04-06 approved transitions via dual control: full release, full refund to
  buyer/requester wallet, or partial split/refund; atomic execution through `EP-04-030`/`033`
  ledger/escrow/order/errand/earnings integration; self-decision refused; no direct client/admin
  refund authority.
- Open dispute flag blocks auto-release; dispute resolution updates escrow/order/errand state
  atomically; audit/outbox/notification events for open/evidence/decision/outcome.
- Controllers/OpenAPI paths, generated client, strict schemas, rate limits, RLS/constraints and
  PostgreSQL probes; tests for party allow/deny, non-party not-found, evidence privacy, dual
  control/self-decision refusal, outcome atomicity, audit/outbox, admin read models.

### 3.2 Excluded

- Second admin governance/case system (reuse CP/EP-02/EP-03 spine).
- Split/refund posting engine implementation (`EP-04-030`, `033`) — consumed.
- Rating/analytics (`EP-04-040`, `041`), notifications templates (`EP-04-043`), dispute UI
  (`EP-04-054`).
- Post-release clawback or policies beyond D-04-06; legal consumer-protection terms (counsel
  `[OPEN]`).
- External dispute/chargeback provider integration.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only a party to the order/errand (buyer/requester, seller, assigned rider) can open/read its dispute; non-party receives not-found. | EP-04 plan §10 EP-04-034; matrix §11.4 |
| R-02 | Dispute evidence uses private storage, scanning, signed short-lived reads and audit; no public/inline exposure. | EP-04 plan TG-08, §10 EP-04-034; `ARCHITECTURE.md` §9.12 |
| R-03 | Dispute procedural statuses are constrained in service and DB and audited in-transaction. | EP-04 plan TG-07, TG-16 |
| R-04 | Outcomes are limited to full release, full refund or partial split/refund via dual control; self-decision refused; no direct refund authority. | D-04-06; EP-04 plan §10 EP-04-034 |
| R-05 | Outcome execution is atomic across ledger/escrow/order/errand/earnings and leaves no half-posted state; idempotent under replay/concurrency. | EP-04 plan R8, TG-13; `EP-04-030`/`033` |
| R-06 | Open dispute blocks 48-hour auto-release; dispute exists only while escrow is held (no post-release clawback in EP-04). | D-04-06 |
| R-07 | Reuse the existing admin case/evidence/approval spine; no second admin model; scoped admin reads only. | EP-04 plan §3 objective 15, §5.2; `ARCHITECTURE.md` §9.13 |
| R-08 | Every mutation emits audit/outbox in-transaction; notifications hooks; no PII in logs/analytics. | EP-04 plan TG-16, TG-15 |
| R-09 | New tables have forced RLS, constraints, grants and allow/deny probes; no cross-schema feature joins. | EP-04 plan TG-17; `ARCHITECTURE.md` §9.3 |
| R-10 | Audit-readiness impact note and traceability recorded; consumer-protection/legal terms remain `[OPEN]`, not asserted. | Standards §19.3, §19.6; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-030`, `EP-04-031`, `EP-04-033`, EP-02 dispute/admin case/evidence/
  approval spine, D-04-06.
- **Decisions:** D-04-06; G0-10 boundary determines when a dispute is the only route (post-
  dispatch); if G0-10 is undecided, dispute opening during held escrow still follows D-04-06.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-034, D-04-06, EP-03 services dispute pattern and
   `ARCHITECTURE.md` §9.13/§10.
2. Inspect `server/src/modules/admin/dispute.service.ts`, `cases.service.ts`, `evidence.service.ts`,
   `approvals.service.ts`; EP-03 services dispute implementation and migrations; EP-04-030/033
   settlement/refund services.
3. Write additive migration(s) for commerce/errand dispute linkage/evidence references/status
   constraints and RLS, reusing the admin case spine tables; update schema baseline.
4. Implement party-only dispute service: open/read/list own, private evidence upload/read via
   existing evidence service, constrained procedural statuses, case linkage.
5. Implement dual-control outcome flow: recommendation/approval using existing approvals, refusal
   of self-decision, execution through settlement/refund services atomically, idempotent.
6. Add admin read-model integration and controllers/OpenAPI paths; audit/outbox/notification hooks.
7. Add tests: party allow/non-party not-found, evidence privacy/scan/signed read/audit, status
   constraints, dual-control/self-decision refusal, outcome atomicity/idempotency, auto-release
   block, audit/outbox, RLS/constraint probes.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/admin/dispute.service.ts`, `cases.service.ts`, `evidence.service.ts`, `approvals.service.ts` | Existing dispute/case/evidence/approval spine |
| `server/src/modules/services/disputes.service.ts`, `domain/disputes.ts` | EP-03 party-only dispute/outcome pattern |
| `server/src/modules/finance/split-settlement.service.ts`, `cancellation-refund.service.ts` | Atomic outcome execution |
| `server/src/modules/profile/verification-evidence.service.ts` | Private evidence upload/sign/audit pattern |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit/outbox |
| `packages/shared/src/finance.ts`, `market.ts`, `errands.ts`, `services.ts` | Dispute/evidence/outcome contracts |

Reuse check: EP-03 already built services disputes on the admin spine; EP-04 extends party
derivation and order/errand linkage, reusing the same case/evidence/approval tables and services.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_admin_add_commerce_dispute_support.sql` and/or
  `market`/`errands`/`logistics` additive dispute linkage migration; `schema-baseline.txt`.
- `server/src/modules/admin/dispute.service.ts` (extension), `server/src/modules/market/disputes.service.ts`
  / `errands` or shared commerce-dispute service; `index.ts`.
- `server/src/api/market-disputes.controller.ts`, `errands-disputes.controller.ts` or
  `commerce-disputes.controller.ts` (new); admin read-model endpoints.
- `packages/shared/src/market.ts`, `errands.ts`, `logistics.ts` dispute/evidence contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/commerce-disputes-*.test.ts`, `tests/commerce-disputes-integration.test.ts`,
  `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Only parties can open/read dispute on their order/errand; non-party not-found. | Service/API/RLS tests |
| DoD-02 | Evidence is private, scanned, signed-read and audited; no public/inline path. | Tests |
| DoD-03 | Procedural statuses constrained in service/DB and audited. | Tests/probes |
| DoD-04 | Outcomes limited to full release/full refund/partial split via dual control; self-decision refused. | Approval/outcome tests |
| DoD-05 | Outcome execution atomic and idempotent across ledger/escrow/order/errand/earnings; no half-posted state. | Integration/concurrency tests |
| DoD-06 | Open dispute blocks auto-release; only held escrow disputes allowed (no post-release clawback). | Worker/dispute tests |
| DoD-07 | Existing admin spine reused; no second admin model; audit/outbox emitted in-transaction. | Review and tests |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A buyer, seller or rider opens a dispute on their order/errand with evidence; a non-party cannot
  read or open it (not-found).
- Evidence upload/read is private, scanned, signed and audited.
- An authorised dual-control outcome (full release, full refund or partial split) executes
  atomically and idempotently; a party trying to decide their own dispute is refused.
- An open dispute blocks 48-hour auto-release; the case is visible through the existing admin case
  spine only.
- Every transition is audited/outboxed and DB/RLS probes pass.

## 11. Testing and validation

- Unit/service/API tests for party authorisation, status transitions, evidence privacy, dual
  control, self-decision refusal, strict schemas, audit/outbox.
- Real-PostgreSQL integration tests for outcome atomicity/idempotency and RLS/constraint probes.
- OpenAPI route coverage and generated client determinism.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Dispute evidence and party identities are sensitive; enforce participant-only reads and
  not-found semantics (EP-03 `L-01`/`L-02`/`L-03` oracle lessons).
- Dual control must be real (separate actors) and self-decision refused; do not shortcut approvals.
- Outcomes must not bypass escrow/ledger state checks or release after release (no clawback).
- Existing CP/EP-03 spine services may have carry-over limitations; do not assume they are fixed.
- Consumer-protection/legal terms remain `[OPEN]`; no legal determination.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-24 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-034.md` |
| **Blocked by** | — (EP-04-033 and EP-02 admin spine complete; D-04-10 boundary applied) |
| **Notes** | Completed: party-only order/errand dispute open/read/list (non-party not-found), held-escrow gating and delivery linkage, private `admin.dispute_evidence` with worker-only scan source/scanned CLEAN reads/audit/retain-and-hold, procedural statuses and dual-control outcomes (full release/full refund/conserved partial split) on the existing admin case/evidence/approval spine, atomic/idempotent execution via finance/order/errand seams, audit/outbox/notification hooks, 120 migrations with DB probes, 251 OpenAPI paths, 129-table schema baseline; numeric retention and consumer-protection terms remain `[OPEN]` |
