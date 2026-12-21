# EP-03-033 — Earnings visibility and withdrawal integration

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-033` |
| **Task title** | Earnings visibility and withdrawal integration |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — read model and KYC-gated withdrawal integration; no new money rule |
| **Execution order** | 16 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Expose per-engagement/milestone earnings (gross, fee, net) and connect KYC-gated withdrawal to the EP-02 shared wallet — legible earnings while keeping money and eligibility server-authoritative.

## 3. Scope

### 3.1 Included

- Services earnings read model derived from ledger postings attributed to the `services.offer` activity and linked to engagement/milestone, showing gross, fee and net per engagement/milestone and aggregate; no balance column and no duplicated ledger truth.
- Server-side eligibility projection: `tier_0` cannot receive or withdraw; `tier_1+` operates within configured limits and bound destination rules from EP-02; payout destination count remains fail-closed while `PAYOUT_ACCOUNT_MAX_ACTIVE` is `[OPEN]`.
- Withdrawal integration through the existing EP-02 wallet/payout path (`PayoutRequestService`, `PayoutExecutionService`, limits, bound verified payout account); no new withdrawal flow, no staff approval for the ordinary user path.
- Read endpoints for earnings and withdrawal eligibility; audit for withdrawal requests (existing finance audit); OpenAPI contract; tests for server-derived earnings, tier gating, limit and destination checks, no client calculation.

### 3.2 Excluded

- Fee computation/posting (EP-03-031 consumed); ledger/wallet/payout rebuild (EP-02).
- Professional UI screens (EP-03-051).
- Raising `PAYOUT_ACCOUNT_MAX_ACTIVE` or inventing a destination count; fail-closed remains.
- Multi-currency or FX.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Earnings are derived from ledger postings and attributed to the services activity; no client calculation. | EP-03 plan §10 EP-03-033, TG-13 |
| R-02 | `tier_0` cannot withdraw or receive; `tier_1+` withdraws within configured limits to a bound verified destination through the EP-02 path. | EP-03 plan TG-13; matrix §9.3, §9.5 |
| R-03 | No new withdrawal flow or staff approval for the ordinary user path; reuse EP-02 self-service path. | Founder decision 14; EP-02 closure §4.2 |
| R-04 | Payout destination binding remains fail-closed while `PAYOUT_ACCOUNT_MAX_ACTIVE` is unset. | EP-02 closure §4.3; entry record G0-10 |
| R-05 | Earnings views expose only the owner's data; non-owner reads fail closed. | Matrix §11.4; database rules §12.8 |
| R-06 | Endpoints are documented in OpenAPI; unknown fields rejected; audit covers withdrawal mutations. | `ARCHITECTURE.md` §9.9; EP-03 plan TG-14 |

## 5. Dependencies

- **Task dependencies:** EP-03-031; EP-02 wallet/limits/payout accounts.
- **Decisions:** entry record signed; G0-01 currency; G0-03 fee config; G0-10 payout destination count (remains open/fail-closed).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-033, EP-02 closure §4–§5, matrix §9.5 and the entry record.
2. Inspect finance public interface (`WalletService`, `PayoutRequestService`, `PayoutExecutionService`, limits), ledger activity attribution and services fee/earnings postings from EP-03-031.
3. Define the services earnings read model/view from ledger postings and engagement/milestone linkage; ensure no balance column.
4. Implement read endpoints for per-engagement/milestone and aggregate earnings, plus eligibility/withdrawal integration calling EP-02 public interfaces.
5. Add OpenAPI contract, generated client and tests.
6. Add tests: server-derived gross/fee/net, owner-only read, `tier_0` withdraw/receive denied, `tier_1+` within limit allowed, over-limit denied, unbound/mismatched destination denied, destination cap fail-closed, no client calculation, audit coverage.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/finance/wallet.service.ts`, `payout-request.service.ts`, `payout-execution.service.ts`, `limit.service.ts` | Wallet reads, withdrawal path, limits |
| `server/src/modules/finance/index.ts` | Public finance interface |
| `packages/shared/src/finance.ts` | Wallet/payout/limit contracts |
| `server/src/modules/services/*` (EP-03-031) | Fee/earnings postings and attribution |
| `tests/wallet-tier-zero.test.tsx`, `tests/finance-payout-request.test.ts` | Tier and payout test patterns |

Reuse check: EP-02 already provides the shared wallet, limits and withdrawal path; EP-03 adds a services earnings read model and wires eligibility, without rebuilding finance.

## 8. Files and systems affected

- `server/src/modules/services/*` (earnings read model and eligibility)
- `server/src/api/services-earnings.controller.ts` (new; withdrawal may reuse existing wallet endpoint)
- `packages/shared/src/services.ts` / `finance.ts` (read contracts), OpenAPI and generated client
- `tests/services-earnings*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Earnings per engagement/milestone show gross, fee and net derived from ledger postings; no client calculation. | Read-model tests and contract |
| DoD-02 | `tier_0` cannot receive or withdraw; `tier_1+` withdrawal goes through the EP-02 path within limits and bound destination. | Allow/deny tests |
| DoD-03 | `PAYOUT_ACCOUNT_MAX_ACTIVE` remains fail-closed; no number invented. | Test and review |
| DoD-04 | Owner-only reads; non-owner denied; audit covers withdrawal mutations. | Deny tests and audit coverage |
| DoD-05 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-06 | Audit-readiness impact note recorded (financial data, personal data). | Impact note |
| DoD-07 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A professional sees gross, fee and net per completed milestone derived from the ledger.
- A `tier_0` professional is denied withdrawal and earnings receipt; a `tier_1+` professional can withdraw within limits to a bound verified destination.
- Another account cannot read the professional's earnings.
- The destination cap remains fail-closed while unset.

## 11. Testing and validation

- Read-model tests for gross/fee/net from ledger fixtures; owner-only access tests.
- Tier/limit/destination deny tests reusing EP-02 patterns; withdrawal integration test; audit coverage.
- OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- Do not add a second balance or earnings calculation source; derive from ledger postings.
- Withdrawal path already has per-account locking and race tests in EP-02; reuse rather than reimplement.
- `PAYOUT_ACCOUNT_MAX_ACTIVE` is open and fail-closed; do not set a value.
- Currency must be the single approved launch currency; no mixed display or conversion.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-033.md` |
| **Blocked by** | — |
| **Notes** | Per-engagement/milestone earnings read model (`GET /v1/services/engagements/:id/earnings`, professional-only) and caller earnings view (`GET /v1/services/earnings`) with server-computed gross/fee/net summaries; withdrawal eligibility projection (`GET /v1/services/earnings/withdrawal-eligibility`) from KYC tier, verified bound destination and financial hold using `wallet.withdraw`; withdrawal reuse of the existing EP-02 payout path with limit/destination/balance/tier gates; finance public helper for payout-destination lookup; OpenAPI/client (135 paths); 1193 tests + 9 real-PostgreSQL integration tests passed. `PAYOUT_ACCOUNT_MAX_ACTIVE` remains open and fail-closed; no destination count invented. |
