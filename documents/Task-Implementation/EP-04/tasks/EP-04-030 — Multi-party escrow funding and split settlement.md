# EP-04-030 — Multi-party escrow funding and split settlement

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-030` |
| **Task title** | Multi-party escrow funding and split settlement |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[FOUNDER]` / `[REVIEW]` — money movement, escrow release and multi-payee split; financial rules require founder approval (D-04-05/D-04-06 recorded) |
| **Execution order** | 15 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Hold one buyer payment through the EP-02 ledger/escrow accounts and settle it to seller payout,
rider payout and platform fee when an order/errand completes or auto-releases — proving the
multi-payee split on the existing ledger without rebuilding finance.

## 3. Scope

### 3.1 Included

- Buyer payment funding: one buyer payment (`buyerPayment = itemSubtotal + deliveryFee`) held in
  the EP-02 escrow structure for the order/errand activity (`market.buy`/`errands.request`),
  posting balanced, idempotent ledger entries through `LedgerService`/`EscrowService`; funding
  linkage to the order/errand and idempotency/provider reference conventions.
- Split release: on buyer/requester confirmation or eligible 48-hour auto-release (D-04-06), post
  balanced, atomic fee-split entries computed from the D-04-05 breakdown:
  - seller payout (`itemSubtotal − sellerCommission`) to seller wallet/payable;
  - rider payout (`roundHalfUp(deliveryFee × 8000 / 10000)`) to rider wallet/payable;
  - platform fee (`sellerCommission + platformDeliveryMargin`) to platform fee/revenue accounts;
  - invariant `sellerPayout + riderPayout + platformFee = buyerPayment`; integer minor units, NGN.
- Payee eligibility at funding/release: seller and rider require active lane, approved
  verification (identity; logistics lane for rider), KYC `tier_1`+ and verified bound payout
  destination; `tier_0` or unapproved payee denied and no payout posted; carry EP-03 `M-02`
  account-status check lesson (check active/suspended/restricted status).
- Release guard: no payout before delivery/errand completion or confirmation/auto-release; open
  dispute blocks release; advisory/row locks, escrow state machine and idempotency keys prevent
  double release under concurrency; release revalidates state and payees in-transaction.
- Atomic audit and outbox events in the same transaction (funded, released/split, eligibility
  denied); release linkage/allocations persisted for reconciliation/trace.
- Reconciliation visibility: statement/report showing escrow in, seller payout out, rider payout
  out and platform fee; ledger trace supports reconciliation; no ledger rebuild.
- Tests: balanced postings, sum invariant, rounding/boundary, double-release concurrency (real PG),
  `tier_0`/unapproved deny, missing-configuration deny, idempotent replay, reconciliation.

### 3.2 Excluded

- Ledger/posting engine, escrow account/state structure, wallet views and provider port (EP-02
  consumed; any additive transition/table must be reviewed, no rewrite).
- Fee configuration tables and pure split/config engine (`EP-04-031`); `030` consumes the
  `EP-04-003`/`031` contract and must not hard-code rates.
- Earnings read models and withdrawal integration (`EP-04-032`).
- Cancellation/refund/auto-release worker (`EP-04-033`) and disputes (`EP-04-034`).
- Paystack provider execution/new provider; no VFD; no real money in staging.
- Notifications content (`EP-04-043`) and UI (`EP-04-050`–`054`).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | One buyer payment posts balanced, idempotent escrow hold postings through EP-02 ledger/escrow interfaces; no second ledger or wallet. | EP-04 plan TG-10, §10 EP-04-030; D-04-05 |
| R-02 | Release posts balanced, atomic multi-payee split entries (seller payout, rider payout, platform fee) with sum invariant exactly D-04-05. | EP-04 plan TG-09, TG-10; D-04-05 |
| R-03 | No seller/rider payout before delivery/errand completion or buyer/requester confirmation or eligible 48-hour auto-release; open dispute blocks release. | D-04-06; EP-04 plan §10 EP-04-030 |
| R-04 | Seller and rider payees require active lane, approved identity/logistics verification, KYC `tier_1`+ and verified bound payout destination; `tier_0`/unapproved receives nothing. | D-04-05, D-04-07; matrix §9.3 |
| R-05 | Advisory/row locks and idempotency prevent double release under concurrency; replay returns original result with no second posting. | EP-04 plan R7, TG-10; `ARCHITECTURE.md` §9.10 |
| R-06 | Reconciliation shows escrow in, seller payout out, rider payout out and platform fee from postings; NGN only, decimal/minor-unit integrity. | EP-04 plan TG-10; D-04-08 |
| R-07 | Audit and outbox emitted atomically in the same transaction for fund/release/deny. | EP-04 plan TG-16, §9.3 |
| R-08 | Missing/ambiguous fee configuration denies; no fallback rate; no client-supplied split/payout/amount. | EP-04 plan TG-11, R6; D-04-05 |
| R-09 | EP-02/EP-03 ledger/escrow controls preserved; any new table has forced RLS, constraints, grants and allow/deny probes. | `AGENTS.md` §4A; EP-04 plan TG-17 |
| R-10 | Audit-readiness impact note and financial-control traceability updated (R3 internal rules; no R1/R2 legal claim; staging test mode only). | Standards §19.3–§19.5; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-012` (orders), `EP-04-020` (dispatch), `EP-04-021` (delivery),
  `EP-04-023` (errand completion), EP-02 ledger/escrow interfaces, `EP-04-003` (split spec).
- **Coordination:** `EP-04-031` completes fee configuration/engine; `EP-04-030` consumes the split
  contract/effective-dated config read and must not duplicate the formula or hard-code values.
- **Decisions:** D-04-05, D-04-06, D-04-07, D-04-08; G0-02 rule decided, staging synthetic config
  only.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-030, TG-09/TG-10, D-04-05/D-04-06, entry record and
   `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md`.
2. Inspect EP-03 escrow funding/release (`server/src/modules/services/escrow.service.ts`,
   `fees.service.ts`, `server/src/modules/finance/*`), ledger posting/idempotency, payout
   eligibility, reconciliation and DB migration patterns.
3. Write additive migration for split settlement linkage/allocation/idempotency records (finance or
   module-owned table) with constraints, forced RLS, grants, comments; update schema baseline.
4. Implement funding service for a buyer payment into escrow with balanced postings, linkage,
   idempotency and audit/outbox.
5. Implement split settlement release service: validate release eligibility (completion,
   confirmation/auto-release, no open dispute), payee eligibility (lane/verification/KYC/payout
   destination/account status), acquire locks, compute/receive D-04-05 breakdown, post balanced
   split entries atomically, persist allocations, emit audit/outbox.
6. Extend reconciliation/report query to show escrow in, seller/rider payouts and platform fee.
7. Add controllers/service wiring from order/errand confirmation and worker auto-release hook (worker
   execution in `033`).
8. Add tests: balanced postings, sum invariant, boundaries, double release concurrency (real PG),
   KYC/unapproved/account-status deny, configuration missing, idempotent replay, reconciliation
   statement, RLS/constraint probes.
9. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/finance/ledger.service.ts`, `ledger.ts`, `escrow.service.ts`, `wallet.service.ts` | Balanced postings, escrow accounts/state, wallet views |
| `server/src/modules/finance/idempotency.ts`, `provider-reference.service.ts` | Idempotency and provider reference linkage |
| `server/src/modules/finance/payout-account.service.ts` | Verified payout destination check |
| `server/src/modules/services/escrow.service.ts`, `fees.service.ts` | EP-03 escrow funding/release and fee-split postings pattern |
| `server/src/modules/finance/reconciliation.service.ts`, `reconciliation-report.ts` | Reconciliation/report extension |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit/outbox |
| `packages/shared/src/finance.ts` | Split/ledger contracts |

Reuse check: EP-02 owns the ledger/escrow and EP-03 proves two-party release/fee posting; EP-04-030
extends with multi-payee allocations through public interfaces. No new ledger, wallet or provider
adapter.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_finance_add_split_settlement.sql` (new; additive);
  `supabase/schema-baseline.txt`.
- `server/src/modules/finance/split-settlement.service.ts`, `split-release.ts`,
  `reconciliation-report.ts`/`reconciliation.service.ts` additive; `index.ts`.
- `server/src/modules/market/*` or `errands/*` confirmation service hooks (thin callers).
- `server/src/api/market-orders.controller.ts` / `errands-lifecycle.controller.ts` additive payment
  actions, plus `finance`/payment controllers as appropriate.
- `packages/shared/src/finance.ts`, `market.ts`, `errands.ts` additive view contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/market-split-settlement-*.test.ts`, `tests/split-settlement-integration.test.ts`,
  `tests/finance-reconciliation*.test.ts`, `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Buyer payment posts balanced idempotent escrow hold; replay posts once. | Ledger/property/integration tests |
| DoD-02 | Split release posts balanced seller payout, rider payout and platform fee atomically satisfying the sum invariant. | Ledger tests and reconciliation statement |
| DoD-03 | No payout before completion/confirmation/eligible auto-release; open dispute blocks; double release prevented under concurrency. | Concurrency/lock tests |
| DoD-04 | `tier_0`, unapproved lane, missing payout destination/inactive account receives nothing and cannot release. | Deny tests |
| DoD-05 | Missing/ambiguous configuration denies; no hard-coded rate; NGN only. | Tests |
| DoD-06 | Reconciliation shows escrow in, seller payout, rider payout, platform fee; audit/outbox atomic. | Report/tests |
| DoD-07 | New tables have forced RLS, constraints, grants and probes; no ledger rebuild or provider change. | Migration/probes/review |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note/traceability recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A funded order/errand holds one buyer payment in escrow; ledger entry balances to zero.
- On completion/confirmation (or eligible auto-release), seller payout + rider payout + platform
  fee equals the buyer payment and all postings balance and are attributed to the activity.
- A replay or concurrent release attempt produces exactly one set of postings.
- A `tier_0`, unapproved or payout-ineligible payee blocks release with no money posted.
- Reconciliation/statement reports escrow in, seller payout out, rider payout out and platform fee.
- No client can supply split, fee, amount or release authority.

## 11. Testing and validation

- Ledger/property tests for sum invariant, boundaries, rounding and balance.
- Real-PostgreSQL 17 integration tests for funding/release, double-release concurrency, payee
  denies, idempotency, reconciliation.
- RLS/constraint probes; audit/outbox tests; OpenAPI coverage.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Money risk: any wrong rounding, missing payee leg or unbalanced entry is critical; property and
  integration tests are mandatory.
- EP-03 `M-01` worker starvation, `M-02` account-status check, `M-08` funding-limit wording, `M-10`
  fee assessment point, `M-11` RLS runtime role are carried; do not repeat known gaps (e.g. check
  account status at release; avoid unlimited due-query starvation).
- Release/refund/auto-release policy is D-04-06; do not add clawback after release.
- EP-02 `M-02` rate-limiter and `EP-02-044` raw-storage deviations remain; not claimed fixed.
- Staging uses Paystack test mode/synthetic data; no production money, no real payee accounts.
- Retain-and-hold; no deletion of financial records.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | [`execution-records/EP-04-030.md`](../execution-records/EP-04-030.md) |
| **Blocked by** | — |
| **Notes** | Validated with `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations`, `pnpm test` (195 files passed / 32 skipped; 1659 tests passed / 205 skipped), 116-migration DB probes, OpenAPI/client regeneration (228 paths), 8 real PostgreSQL 17 integration tests, schema baseline (127 tables / 1298 columns / 939 constraints / 418 indexes / 127 RLS / 282 policies / 1154 table-grants / 264 functions), `pnpm docs:check`, `pnpm test:gates` and format/config/secret checks. Consumes effective-dated config read/`ep04-v1`; admin engine remains `EP-04-031`; earnings `EP-04-032`; refund/auto-release worker `EP-04-033`; disputes `EP-04-034`. G0-10/G0-02/G0-03/G0-05/G0-01 remain open/carried. |
