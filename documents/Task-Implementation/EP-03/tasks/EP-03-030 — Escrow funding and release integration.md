# EP-03-030 — Escrow funding and release integration

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-030` |
| **Task title** | Escrow funding and release integration |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[FOUNDER]` / `[REVIEW]` — money movement, escrow release policy and ledger integration; financial rules require founder approval |
| **Execution order** | 13 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Fund an engagement/milestone through the EP-02 ledger and escrow accounts and release funds according to BD-D03 — proving the ledger and escrow controls under a real two-party flow without rebuilding finance.

## 3. Scope

### 3.1 Included

- Funding: `services.engagement.fund` capability gate (active Hire + KYC above configured threshold), wallet balance/limit checks, idempotent ledger posting from the client's wallet into the engagement/milestone escrow account through `finance` public interfaces (`LedgerService`, `EscrowService`, `WalletService`, `FinanceLimitService`, idempotency); `tier_0` and unauthorised callers denied.
- Release: only the transitions BD-D03 approves; the release API/worker is idempotent and fails closed; no release/refund/cancellation transition is enabled by assumption while BD-D03 is open. Scheduled release checks run through the existing worker/outbox seam.
- Fee/earnings handoff to EP-03-031; reconciliation visibility showing escrow in, release out and fee through existing `ReconciliationService`/read models.
- Audit for every money mutation in the same transaction; `Idempotency-Key` required; balanced entries per currency; no balance column or client calculation; OpenAPI contract; tests for balanced/idempotent/concurrent postings and deny paths.

### 3.2 Excluded

- Rebuilding the ledger, escrow account model, idempotency, provider port or reconciliation (EP-02 consumed).
- Fee computation or earnings (EP-03-031); dispute flow (EP-03-032); earnings visibility/withdrawal UI (EP-03-033).
- Inventing release timing, holding period, dispute outcomes, refunds or cancellation rules while BD-D03 is open.
- Provider calls or new providers; Paystack remains the sole active provider.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Funding and release post balanced, idempotent ledger entries through the EP-02 ledger; replay returns the original result without a second posting. | EP-03 plan TG-07, TG-16; `ARCHITECTURE.md` §9.10 |
| R-02 | Only BD-D03-approved transitions execute; unknown/disabled transitions are refused by API and worker. | EP-03 plan §3 objective 6, TG-07; entry record B-01 |
| R-03 | `tier_0` and unauthorised callers are denied; `services.engagement.fund` requires KYC above threshold. | EP-03 plan §10 EP-03-030; matrix §9.3 |
| R-04 | Every money mutation requires `Idempotency-Key`, writes audit in-transaction and has no half-posted state. | EP-03 plan TG-14, TG-16; `ARCHITECTURE.md` §9.9 |
| R-05 | Reconciliation shows escrow in, release out and platform fee; a mismatch is surfaced as an exception. | EP-03 plan §10 EP-03-030, §1 evidence; EP-02 reconciliation |
| R-06 | No financial calculation exists in client code; amounts and currency come from server/ledger. | EP-03 plan §1 exit gate; `AGENTS.md` Rule 4 |
| R-07 | The release worker/API is idempotent and fails closed under retries and concurrency. | EP-03 plan TG-07, TG-16; EP-02-072 race lessons |

## 5. Dependencies

- **Task dependencies:** EP-03-020; EP-03-021; EP-02 ledger/escrow interfaces; BD-D03.
- **Decisions:** entry record signed; B-01 BD-D03 full release/dispute/refund rules; G0-01 currency; G0-03 fee configuration for EP-03-031 handoff.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-030, `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md`, BD-D03 decision and the finance public interface.
2. Inspect `server/src/modules/finance/index.ts`, `ledger.service.ts`, `escrow.service.ts`, `wallet.service.ts`, `limit.service.ts`, `idempotency.ts` and reconciliation services; confirm what is enabled/disabled.
3. Record the BD-D03-approved transitions; if the decision is incomplete, implement only the approved parts and keep the rest disabled with deny tests.
4. Implement services funding service/controller calling finance public interfaces inside one transaction; enforce capability, KYC, limit, balance, idempotency and audit.
5. Implement release path and scheduled worker check only for approved transitions; ensure idempotent fail-closed behaviour and reconciliation linkage.
6. Add tests: funding allow/deny (tier_0, no KYC, over limit, insufficient balance), balanced postings, idempotent replay, concurrent release double-post prevention, disabled transition denial, audit coverage, RLS/service deny, reconciliation statement.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/finance/index.ts` | Public finance interface (ledger, escrow, wallet, limits, idempotency, reconciliation) |
| `server/src/modules/finance/ledger.service.ts`, `escrow.service.ts`, `wallet.service.ts`, `limit.service.ts` | Posting, reservation, balance and limit checks |
| `packages/shared/src/finance.ts` | `ESCROW_TRANSITIONS`, money schemas, entry kinds |
| `server/src/worker/outbox.ts`, `reconciliation-worker.ts` | Worker seam and scheduled reconciliation |
| `server/src/modules/services/*` (EP-03-020/021) | Engagement/milestone state and release eligibility |
| `tests/escrow-service.test.ts`, `tests/ledger-idempotency.test.ts`, `tests/finance-payout-execution.test.ts` | Money/idempotency/race test patterns |

Reuse check: the ledger, escrow model, posting engine, limits, idempotency and reconciliation already exist from EP-02; EP-03 consumes them and does not rebuild them.

## 8. Files and systems affected

- `server/src/modules/services/*` (escrow funding/release integration service)
- `server/src/api/services-escrow.controller.ts` (new)
- `server/src/worker/*` only if a release check handler is added through the existing outbox/worker seam
- `packages/shared/src/services.ts`, `packages/shared/src/finance.ts` (only if approved transitions are enabled), OpenAPI and generated client
- `supabase/migrations/*` only if forward-only amendment is required
- `tests/services-escrow*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Funding posts balanced, idempotent ledger entries through the EP-02 ledger; replay produces no second posting. | Ledger and idempotency tests |
| DoD-02 | Release executes only BD-D03-approved transitions; undecided transitions are denied by API and worker. | Deny tests and decision reference |
| DoD-03 | `tier_0` and unauthorised callers are denied; limit and balance checks hold inside the transaction. | Deny tests and DB probes |
| DoD-04 | Concurrent/retried release cannot double-post; release worker fails closed. | Concurrency/race test |
| DoD-05 | Reconciliation statement shows escrow in, release out and fee; audit is in-transaction. | Reconciliation and audit evidence |
| DoD-06 | No client financial calculation; amounts/currency server-owned. | Review and contract tests |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-08 | Audit-readiness impact note and financial threat analysis recorded (R1/R2 classified or `[OPEN]`). | Impact note |
| DoD-09 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A Client with KYC above threshold funds an engagement and the ledger shows balanced entries; replay returns the original result.
- A `tier_0` account or an unauthorised caller is denied funding.
- No release transition outside BD-D03 can execute; a disabled transition fails closed in service, worker and database.
- A concurrent release attempt cannot post twice.
- Reconciliation shows the funded escrow, released amount and fee.

## 11. Testing and validation

- Unit/service tests for funding gates and posting; ledger property/balance tests (reuse EP-02).
- Idempotency replay tests and concurrency/race test; disabled-transition deny tests.
- PostgreSQL 17 RLS/constraint probes; audit coverage; reconciliation integration test.
- OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- This is the highest-risk task in EP-03: money movement and escrow release. Do not enable any transition without a recorded BD-D03 decision.
- Reuse the EP-02 posting engine and idempotency; do not create a parallel ledger path or balance column.
- `EP-02-072` found a concurrent overdraw defect; use the established per-account locking pattern and add a race proof for services funding/release.
- Reconciliation and audit must be in the same transaction; a missing audit event fails the test.
- Fee computation belongs to EP-03-031; this task records the handoff but does not hard-code a fee.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-030.md` |
| **Blocked by** | — |
| **Notes** | BD-D03 funding and release through EP-02 ledger/escrow, client-only funding/release with `services.engagement.fund` KYC gate, advisory-lock balance and concurrent-release protection, worker auto-release loop with least-privilege role, ledger-derived escrow statement with fee handoff slot, forward-only migration, schema baseline, PostgreSQL 17 probes and OpenAPI/client (132 paths); 1161 tests + 5 real-PostgreSQL integration tests passed. |
