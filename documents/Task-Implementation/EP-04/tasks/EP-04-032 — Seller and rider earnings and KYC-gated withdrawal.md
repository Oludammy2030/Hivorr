# EP-04-032 — Seller and rider earnings and KYC-gated withdrawal

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-032` |
| **Task title** | Seller and rider earnings and KYC-gated withdrawal |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — earnings read models and KYC-gated withdrawal integration; no new money rule |
| **Execution order** | 17 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Expose seller and rider earnings (gross, fee, net) per order/errand derived from ledger postings
and attributed to the seller/rider activity, and integrate KYC-gated withdrawal through the shared
EP-02 wallet path with no client calculation.

## 3. Scope

### 3.1 Included

- Earnings read model per order/errand for the caller's seller earnings (item subtotal, seller
  commission, seller payout) and rider earnings (delivery fee base / rider payout / platform
  delivery margin as recorded by the split), derived from ledger postings/settlement allocations
  produced by `EP-04-030`/`031`) — not from client-computed or mutable summary rows.
- Caller-scoped earnings list/statement views: seller sees only earnings attributed to its own
  store/account; rider sees only own delivery earnings; non-owner gets not-found; filter by
  period/cursor strictly validated.
- Withdrawal eligibility projection from active lane, approved identity/lane, KYC tier `tier_1`+,
  verified bound payout destination, financial hold, balance/limits; `tier_0` receives nothing
  and cannot withdraw.
- Withdrawal integration reusing EP-02 `wallet.withdraw` + payout-request/execution path within
  configured limits; reuse payout-account checks; no new withdrawal path, ledger or provider.
- Audit/outbox declarations for earnings access/withdrawal request states as appropriate; no
  client financial calculation; shared contracts, OpenAPI paths, generated client.
- Tests: `tier_0` denial, unapproved lane/identity, missing payout destination, limit/balance
  gates, other-account not-found, earnings match ledger postings/invariants, withdrawal replay
  idempotency, real-PostgreSQL integration and RLS probes.

### 3.2 Excluded

- Split arithmetic/fee configuration (`EP-04-031`) and settlement postings (`EP-04-030`).
- Cancellation/refund/auto-release (`EP-04-033`) and disputes (`EP-04-034`).
- Merchant analytics/rider performance aggregate dashboards (`EP-04-041`); this task owns
  per-order/errand earnings and withdrawal eligibility.
- New ledger accounts, wallet balances, payout provider or destination model (EP-02 consumed).
- Seller/rider UI screens (`EP-04-051`, `053`, `054`).
- Changing KYC tier caps or withdrawal limits (configuration/founder decisions).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Earnings are derived from ledger postings/settlement allocations and attributed to the seller/rider activity and order/errand; no client calculation or mutable summary as source of truth. | EP-04 plan TG-10, TG-14; §10 EP-04-032 |
| R-02 | Seller sees only own store/seller earnings; rider sees only own delivery earnings; other account gets not-found. | EP-04 plan §10 EP-04-032; matrix §11.4 |
| R-03 | `tier_0` receives nothing and cannot withdraw; seller/rider require active lane, approved identity/logistics lane, KYC `tier_1`+ and verified bound payout destination. | D-04-05; matrix §9.3; EP-04 plan TG-12 |
| R-04 | Withdrawal reuses EP-02 wallet/limit/payout-account/payout-execution path; no new withdrawal endpoint stack. | EP-04 plan §10 EP-04-032; matrix §9.5 |
| R-05 | NGN only; gross/fee/net values are server-computed and consistent with the split invariant; no client-supplied amount/balance. | D-04-05, D-04-08; EP-04 plan R6 |
| R-06 | Strict contracts, cursor/period validation, rate limits and in-transaction audit where required; no PII in logs/analytics. | EP-04 plan TG-15, TG-16; standards §19.8 |
| R-07 | Carry-over conditions not assumed fixed: `M-02`/`M-09` eligibility/reason labels, `PAYOUT_ACCOUNT_MAX_ACTIVE` fail-closed. | EP-03 closure §4; entry record §2.1 |
| R-08 | New tables/views (if any) have forced RLS, constraints, grants and allow/deny probes; expiry/none added where none needed. | EP-04 plan TG-17 |
| R-09 | Audit-readiness impact note and financial traceability update recorded; no R1/R2 legal claim; staging test mode only. | Standards §19.3–§19.5; `AGENTS.md` §4A |
| R-10 | Existing EP-02/EP-03 wallet/earnings code is extended, not duplicated. | `AGENTS.md` §3; `ARCHITECTURE.md` §9.10 |

## 5. Dependencies

- **Task dependencies:** `EP-04-031` (fee/split engine), `EP-04-030` (split settlement postings),
  EP-02 wallet/limits/payout accounts and payout execution.
- **Decisions:** D-04-05, D-04-08; `PAYOUT_ACCOUNT_MAX_ACTIVE` remains fail-closed until
  configured; G0-02 staging synthetic config only.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-032, D-04-05, matrix §9.3–§9.5, EP-03-033
   pattern and EP-02 wallet/payout interfaces.
2. Inspect `server/src/modules/finance/*` (ledger, escrow, wallet, limits, payout account/request/
   execution), EP-03 services earnings read model and withdrawal eligibility projection.
3. Define earnings read model/service per seller/rider from ledger postings/allocations; add
   caller-scoped queries with cursor/period validation and explicit ownership filters.
4. Implement withdrawal eligibility projection (lane/identity/KYC/payout destination/hold/limits)
   and integrate with existing `wallet.withdraw`/payout request path.
5. Add controllers/OpenAPI paths, strict schemas, rate limits and audit where required.
6. Add tests: earnings match ledger postings/split invariant, caller only, non-owner not-found,
   tier_0/unapproved/missing destination/limit/balance denials, withdrawal replay/idempotency,
   audit, RLS probes.
7. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/finance/ledger.service.ts`, `wallet.service.ts`, `limit.service.ts` | Postings, wallet views and limits |
| `server/src/modules/finance/payout-account.service.ts`, `payout-request.service.ts`, `payout-execution.service.ts` | Verified destination and withdrawal execution path |
| `server/src/modules/finance/split-settlement.service.ts` (`EP-04-030`) | Split allocations source |
| `server/src/modules/services/fees.service.ts`, `services-earnings` view | EP-03 earnings/withdrawal eligibility pattern |
| `server/src/modules/platform/audit.ts` | Audit |
| `packages/shared/src/finance.ts`, `services.ts` | Earnings/withdrawal contract patterns |

Reuse check: EP-03 implemented earnings/withdrawal eligibility for professionals and EP-02 owns
the wallet/payout path; EP-04 adds seller/rider earnings views and reuses the same withdrawal path
and limits engine.

## 8. Files and systems affected

- `server/src/modules/finance/earnings.service.ts` (new/extended), `index.ts`.
- `server/src/api/market-earnings.controller.ts`, `logistics-earnings.controller.ts` or shared
  finance earnings controller (new).
- `packages/shared/src/finance.ts`, `market.ts`, `logistics.ts` additive contracts.
- `supabase/migrations/<timestamp>_finance_*.sql` only if a read-model support table/view is
  required; schema baseline if added.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/finance-earnings-*.test.ts`, `tests/seller-rider-withdrawal-integration.test.ts`,
  `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Per-order/errand seller and rider earnings derive from ledger/settlement postings and show server-computed gross/fee/net. | Unit/integration tests |
| DoD-02 | Caller-only earnings views; other account not-found. | Allow/deny tests |
| DoD-03 | `tier_0`, unapproved lane/identity, missing payout destination, limit/balance failures deny receipt/withdrawal. | Deny tests |
| DoD-04 | Withdrawal reuses EP-02 path; replay does not double-withdraw; no new ledger/provider. | Integration/idempotency tests |
| DoD-05 | No client financial calculation; strict schemas reject amounts/balances/unknown fields. | Contract tests |
| DoD-06 | Audit/outbox where required; no PII in logs; RLS/constraint probes pass if new objects. | Tests/probes |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A seller and a rider each see only their own per-order/errand earnings derived from actual
  ledger postings matching the split breakdown.
- A `tier_0` or unapproved payee receives nothing and cannot withdraw; an approved payee with a
  verified destination can request withdrawal through the EP-02 path within limits.
- Another account receives not-found for the earnings and withdrawal views.
- Replaying a withdrawal does not double-pay; no client-calculated money value is accepted.

## 11. Testing and validation

- Unit/service/API tests for earnings derivation, caller scoping, strict schemas, audit.
- Deny tests for KYC/lane/payout destination/limits/balance/hold.
- Real-PostgreSQL integration tests for withdrawal request/idempotency and RLS probes.
- OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Earnings must not become a second balance source; ledger postings are authoritative (EP-02
  `AUD-25` pattern).
- Withdrawal eligibility can mislabel holds (EP-03 `M-09`); preserve existing semantics.
- `M-02` rate limiter is per-process; note carried condition.
- KYC caps/limits are configuration; do not hard-code values.
- No real payout or production data in staging; Paystack test mode/synthetic accounts only.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | [`execution-records/EP-04-032.md`](../execution-records/EP-04-032.md) |
| **Blocked by** | — |
| **Notes** | Follows `EP-04-030`/`031` and EP-02 wallet/payout. Ledger-derived seller/rider earnings read service/controllers, fail-closed reconciliation against release postings/allocations, withdrawal eligibility projection and KYC/lane-gated withdrawal delegation through the existing EP-02 payout request/execution path; 8 new OpenAPI operations (239 paths), 3 new test files / 19 tests incl. 3 real PostgreSQL 17 integration tests; no new tables/ledger/provider/UI. |
