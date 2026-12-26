# EP-04-033 — Cancellation, refund and 48-hour auto-release

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-033` |
| **Task title** | Cancellation, refund and 48-hour auto-release |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[FOUNDER]` / `[REVIEW]` — refund/reversal rule, auto-release timing and dual control; financial rule locked by D-04-06 |
| **Execution order** | 18 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Implement pre-dispatch cancellation with full refund, post-dispatch dispute-only cancellation,
48-hour auto-release after delivered/complete when no dispute is open, and refund/reversal postings
across the multi-payee split so the ledger returns to balance atomically and deterministically.

## 3. Scope

### 3.1 Included

- Pre-dispatch cancellation (buyer/requester or seller as permitted): validates boundary per
  D-04-06 and G0-10, releases stock reservations, posts a full refund of held escrow to the
  buyer/requester internal wallet through EP-02 ledger (no seller/rider/platform payout), marks
  order/errand cancelled, emits audit/outbox; idempotent and atomic.
- Post-dispatch cancellation: refused; routes to dispute only (`EP-04-034`).
- 48-hour auto-release: worker/service finds delivered/completed orders/errands without buyer/
  requester confirmation and without an open dispute, 48 hours after the recorded completion time,
  revalidates payee eligibility and release preconditions, releases through `EP-04-030`/`031`
  split settlement; idempotent, fail-closed, starvation-resistant.
- Refund/reversal execution for held or released splits: full or partial refunds and dispute
  outcomes execute atomically against the ledger, mirroring the split legs; dual-control approval
  required for partial/full refunds; integrated with dispute outcomes (`EP-04-034`) and never
  direct client/admin refund authority.
- Worker handlers: lease-based auto-release worker (or outbox handler) with filter-before-due-query
  or persisted retry/backoff/cursor so persistently failing rows do not starve eligible ones
  (`EP-03 M-01` pattern); bounded batch >batchSize starvation test.
- Cancellation/refund/auto-release events/outbox handlers and notifications hooks (content in
  `EP-04-043`); audit in-transaction.
- Tests: boundary before/after dispatch (per G0-10 once decided), 48h edge (before/at/after, open
  dispute block), double release/refund concurrency, ledger balance after refund/reversal, partial
  refund dual control, worker starvation/idempotency, RLS/constraint probes.

### 3.2 Excluded

- Dispute case/evidence/approval spine and dispute UI (`EP-04-034`, `054`).
- Base split settlement/fee config (`EP-04-030`, `031`) — refunds/reversals call them.
- New ledger/provider or external refund path (EP-02 consumed; refunds reverse within the ledger
  to the internal wallet).
- Cancellation fees, clawbacks after release or policies not decided by D-04-06.
- Notifications templates/content (`EP-04-043`) and UI (`EP-04-050`–`054`).
- Closure/account deletion or retention purge.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Cancel before dispatch follows D-04-06 full refund to buyer/requester wallet and zero seller/rider/platform payout; after dispatch only via dispute. | D-04-06; EP-04 plan TG-13, §10 EP-04-033 |
| R-02 | Exact before/after-dispatch boundary follows the G0-10 decision once recorded; implementation must not default the boundary. | Entry record G0-10; EP-04 plan §5.4 #10 |
| R-03 | 48-hour auto-release runs only after delivered/complete and no open dispute, revalidates payee eligibility and releases via split settlement; buyer/requester confirmation still releases immediately. | D-04-06; EP-04 plan TG-13 |
| R-04 | Partial/full refunds and reversal outcomes require dual control and execute atomically across all split legs, returning the ledger to balance; no half-posted state. | D-04-06; EP-04 plan R8, TG-13 |
| R-05 | Worker is idempotent, fail-closed and starvation-resistant: ineligible rows do not starve eligible ones; batchSize overflow tested; leases/retry/backoff applied. | EP-04 plan R9; EP-03 `M-01` carry-over |
| R-06 | No double release/refund under concurrency; advisory/row locks, idempotency keys and escrow state checks; replay returns original result. | EP-04 plan R7, TG-13 |
| R-07 | All cancellation/refund/auto-release transitions audited in-transaction and emit outbox events; NGN only; no client-supplied refund/release authority. | EP-04 plan TG-16; D-04-08 |
| R-08 | Refund/reversal legs mirror the recorded split exactly; no extra payee or buyer-side fee; `tier_0`/unapproved payee never released. | D-04-05, D-04-07 |
| R-09 | New tables/constraints have forced RLS, grants and allow/deny probes; existing ledger/escrow controls preserved. | EP-04 plan TG-17; `AGENTS.md` §4A |
| R-10 | Audit-readiness impact note and financial traceability updated; no legal/consumer-term claim; staging test mode only. | Standards §19.3–§19.5; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-030`, `EP-04-031`, `EP-04-021`, `EP-04-023`, D-04-06.
- **Decision:** **G0-10 decided 2026-12-24 (D-04-10)** — "before dispatch" means before
  rider/provider acceptance: orders are cancellable in `PENDING_PAYMENT`/`PAID`/`ACCEPTED`/
  `READY_FOR_DISPATCH`; errands in `DRAFT`/`SUBMITTED`; from `DISPATCHED`/`ASSIGNED` onward
  cancellation is refused and dispute-only. Recorded in
  `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-G0-DECISIONS-2026-12-24.md`.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-033, D-04-06, entry record G0-10,
   `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md` and EP-03 auto-release worker patterns.
2. Inspect `EP-04-030` split settlement/refund interfaces, EP-02 escrow/ledger/refund transitions,
   workers/release workers, outbox and dual-control approval spine (`admin.dispute`/approvals).
3. Record/consume G0-10 boundary; encode pure cancellation/release eligibility rules.
4. Implement cancellation service (pre-dispatch full refund, stock release, order/errand state,
   audit/outbox) and refusal/dispute routing after dispatch.
5. Implement refund/reversal service with dual-control approval, atomic mirrored ledger legs and
   idempotent execution.
6. Implement 48-hour auto-release worker/repository with lease, fail-closed eligibility filter,
   retry/backoff/cursor and starvation-resistant batch scanning; wire to split settlement.
7. Add controllers/worker entry points/OpenAPI; strict contracts; audit/outbox handlers.
8. Add tests: pre/post boundary, 48h edges, dispute block, concurrent double release/refund,
   ledger balance after refund, dual-control deny/allow, worker starvation >batchSize,
   idempotency, RLS probes.
9. Run typecheck, lint, tests, worker/DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/finance/split-settlement.service.ts` (`EP-04-030`) | Release/refund/reversal posting interface |
| `server/src/modules/finance/fee-config.service.ts` (`EP-04-031`) | Effective-dated config |
| `server/src/modules/finance/escrow.service.ts`, `ledger.service.ts` | Escrow state/refund and ledger reversal |
| `server/src/worker/services-release-worker.ts`, `services-release-repository.ts` | Lease-based auto-release worker pattern |
| `server/src/modules/services/domain/milestones.ts` | Auto-release eligibility/window pattern |
| `server/src/modules/admin/approvals.service.ts`, `dispute.service.ts` | Dual-control approval spine |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit/outbox |
| `packages/shared/src/finance.ts`, `market.ts`, `errands.ts` | Money/state contracts |

Reuse check: EP-03 proved a lease-based release worker and escrow refund transitions; EP-02 owns
ledger/escrow; EP-04 extends with multi-payee reversal legs and 48-hour timing. No new job queue,
ledger or approval system.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_finance_add_refunds_auto_release.sql` (new/additive) if
  reversal linkage/idempotency records are required; `schema-baseline.txt`.
- `server/src/modules/finance/cancellation-refund.service.ts`, `auto-release.service.ts`,
  `index.ts`.
- `server/src/worker/auto-release-worker.ts`, `auto-release-repository.ts` (new).
- `server/src/api/market-cancellation.controller.ts`, `errands-lifecycle.controller.ts` additive;
  `server/src/api/errands-cancellation.controller.ts` as appropriate.
- `packages/shared/src/finance.ts`, `market.ts`, `errands.ts` additive contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/finance-cancellation-refund-*.test.ts`, `tests/finance-auto-release-worker.test.ts`,
  `tests/finance-refund-integration.test.ts`, `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Pre-dispatch cancel gives full refund to buyer/requester wallet with zero seller/rider/platform payout; post-dispatch cancel refused/dispute-only. | Service/integration tests |
| DoD-02 | G0-10 boundary recorded and reflected in transition logic; no default boundary. | Decision reference and tests |
| DoD-03 | 48-hour auto-release runs only after delivered/complete and no open dispute; confirmation releases immediately; payee eligibility revalidated. | Worker/eligibility tests |
| DoD-04 | Partial/full refunds require dual control; reversal legs mirror split atomically and ledger returns to balance. | Ledger/integration tests |
| DoD-05 | No double release/refund; concurrency safe and idempotent. | Concurrency tests |
| DoD-06 | Worker starvation-resistant (>batchSize), fail-closed, lease/retry/backoff verified. | Worker tests |
| DoD-07 | Audit/outbox in-transaction; outbox handlers idempotent; RLS/constraint probes pass. | Tests/probes |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, worker/DB gates pass; impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- Cancelling a pre-dispatch order/errand posts a full refund to the buyer/requester wallet, posts
  nothing to seller/rider/platform and leaves stock/state consistent.
- A post-dispatch cancel request is refused and can only be pursued through dispute.
- Delivered/completed transactions with no confirmation and no dispute auto-release after 48
  hours; an open dispute blocks release; a persistently failing row does not block other eligible
  rows.
- Concurrent release/refund attempts produce one set of postings; refunds/reversals balance the
  ledger and require dual control for partial/full outcomes.
- All transitions are audited/outboxed; replay is idempotent.

## 11. Testing and validation

- Unit/property tests for cancellation/release eligibility and 48-hour boundaries.
- Real-PostgreSQL integration tests for refund/reversal balance, double release concurrency,
  dual-control approvals and worker lease/idempotency.
- Worker test with >batchSize failing/ineligible rows proving no starvation.
- RLS/constraint probes; OpenAPI route coverage.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- G0-10 is decided (D-04-10, 2026-12-24): boundary is rider/provider acceptance; do not expand
  pre-dispatch cancellation after assignment, and keep post-assignment routing dispute-only.
- Refund/reversal must not leave half-posted legs; atomic transactional writes and ledger
  invariants are mandatory.
- Auto-release worker starvation (`M-01` EP-03 pattern) and suspended/closed account status
  (`M-02`) are known risks; filter/handle them.
- No external provider refund path; refunds return to the internal wallet.
- Chargeback/reversal handling remains as carried from EP-02/EP-03; do not invent clawback beyond
  D-04-06 without founder decision.
- Retention retain-and-hold; financial records never deleted.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-24 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-033.md` |
| **Blocked by** | — |
| **Notes** | Completed after G0-10/D-04-10: pre-dispatch full refunds and dual-control held/released outcomes; 48-hour lease/retry/backoff worker; additive `split_refunds`/approval functions + forced RLS/grants; 241 OpenAPI paths; full and PostgreSQL integration suites green |
