# EP-03-031 — Fee application and earnings

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-031` |
| **Task title** | Fee application and earnings |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[FOUNDER]` / `[REVIEW]` — fee rule and money posting; fee numbers require founder decision |
| **Execution order** | 14 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Apply the approved effective-dated fee configuration to completed services transactions and post platform fee and professional earnings to the ledger — predictable, auditable take-home pay with no client calculation.

## 3. Scope

### 3.1 Included

- Effective-dated fee configuration read (no rate hard-coded; missing configuration denies rather than assuming zero or a default); fee structure per BD-D02 (zero transaction commission for the first two quarters; then 8–10% on Hire/Offer services; no buyer-side fee; exact rates remain open and are configuration rows).
- Server-computed gross, fee and net for completed milestone/engagement transactions; rounding policy explicit and property-tested; reversal/correction through ledger reversing entries.
- Posting platform fee to `fee_revenue` and net earnings to the professional's wallet via EP-02 ledger interfaces; `services.earnings.receive` requires active Offer + identity approved + trade approved + KYC tier; `tier_0` receives nothing.
- Idempotent, balanced postings tied to the release; audit in-transaction; reconciliation visibility; earnings read model (no client calculation); OpenAPI contract; tests for property-based rounding, reversal, missing config denial and tier gating.

### 3.2 Excluded

- Escrow funding/release mechanics (EP-03-030 consumed).
- Earnings visibility UI and withdrawal path (EP-03-033); ledger/payout rebuild (EP-02).
- Inventing fee rates, effective dates or zero-commission period endpoints while BD-D02 numbers are open.
- Seller-side fees, delivery/errand fees or promoted placement (later phases).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Gross, fee and net are server-computed from effective-dated configuration; no rate is hard-coded. | EP-03 plan TG-08, §10 EP-03-031 |
| R-02 | Missing or ambiguous fee configuration denies the transaction; no zero/default assumption. | EP-03 plan §3 objective 7, TG-08 |
| R-03 | `services.earnings.receive` requires active Offer + identity + trade + KYC; `tier_0` receives nothing. | EP-03 plan TG-13; matrix §9.3 |
| R-04 | Fee and earnings postings are idempotent, balanced per currency and reconciled; reversal is a reversing entry. | EP-03 plan TG-08, TG-16; `ARCHITECTURE.md` §9.10 |
| R-05 | Property tests cover rounding, fee/net arithmetic and reversal; every money mutation writes audit. | EP-03 plan TG-08, TG-14 |
| R-06 | No financial calculation exists in client code; earnings are attributed to the services activity. | EP-03 plan §1 exit gate; matrix §9.5 |
| R-07 | Fee structure honours BD-D02 and only uses recorded effective-dated numbers. | Roadmap §21 BD-D02; entry record G0-03 |

## 5. Dependencies

- **Task dependencies:** EP-03-030; BD-D02 fee configuration.
- **Decisions:** entry record signed; G0-03 fee numbers/effective-dated configuration (structure decided; exact rates open); G0-01 currency.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-031, roadmap BD-D02, `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md` §2–§3 and the entry record.
2. Inspect finance ledger posting interface, `fee_revenue` account kind, limits/idempotency and services release handoff from EP-03-030.
3. Define the effective-dated fee configuration table/contract (configuration rows, not code constants) and the fee computation pure function with explicit rounding.
4. Implement fee/earnings service invoked on completed release: read configuration, compute gross/fee/net, check `services.earnings.receive` capability and tier, post balanced idempotent entries, emit audit.
5. Add property tests for rounding, arithmetic, reversal and missing-config denial; tier gating tests; reconciliation test.
6. Add controller/read endpoints and OpenAPI contract where exposed; regenerate client.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/finance/ledger.service.ts`, `index.ts` | Posting and reversal through public interface |
| `packages/shared/src/finance.ts` | Money minor-unit helpers, entry kinds, fee_revenue account kind |
| `server/src/modules/finance/limit.service.ts` | Effective-dated configuration pattern |
| `server/src/modules/services/*` (EP-03-030) | Release handoff |
| `server/src/modules/profile/verification.service.ts` | Trade/identity/KYC inputs |
| `tests/ledger-engine.test.ts` | Property-based money test patterns |

Reuse check: ledger, money arithmetic and effective-dated limit patterns exist; reuse them and do not create a parallel ledger or calculation in the client.

## 8. Files and systems affected

- `server/src/modules/services/*` (fee/earnings service, configuration read, read model)
- `supabase/migrations/*` (effective-dated fee configuration table if not in EP-03-010, forward-only)
- `packages/shared/src/services.ts` or `finance.ts` (fee contract), OpenAPI and generated client
- `tests/services-fees*.test.ts`, `tests/services-earnings*.test.ts`

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Fee computation reads effective-dated configuration; no hard-coded rate; missing configuration denies. | Unit tests and code review |
| DoD-02 | Gross, fee and net are server-computed; property tests cover rounding and reversal. | Property test output |
| DoD-03 | `services.earnings.receive` gate enforced; `tier_0` receives nothing. | Deny tests |
| DoD-04 | Fee/earnings postings are idempotent, balanced and reconciled; audit emitted in-transaction. | Ledger, replay, reconciliation and audit tests |
| DoD-05 | No client financial calculation; earnings attributed to services. | Review and contract tests |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note and financial threat analysis recorded (R1/R2 classified or `[OPEN]`). | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- With valid configuration, a completed release produces balanced postings for fee revenue and net professional earnings with the expected gross/fee/net figures.
- With missing configuration, the release/fee step is denied and no default or zero fee is assumed.
- A `tier_0` professional receives no earnings; a `tier_1+` professional receives net earnings subject to configured limits.
- Replaying the fee/earnings posting produces no second entry; a reversal restores the ledger balance.

## 11. Testing and validation

- Property-based tests for fee arithmetic, rounding boundaries and reversal inversion.
- Configuration tests: effective-dated selection, missing configuration denial, expired configuration handling.
- Tier/capability deny tests; idempotency replay; ledger balance; audit coverage; reconciliation test.
- OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- Exact service rates and the zero-commission period endpoints are open under BD-D02; do not hard-code 0% or any percentage. Seed configuration is a separate approved act.
- Rounding must be deterministic and documented; avoid floating point (use minor units).
- Fee posting must be atomic with release or compensatable; no half-posted state.
- Earnings read model must derive from ledger postings, not a duplicated balance column.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-031.md` |
| **Blocked by** | — |
| **Notes** | Effective-dated fee configuration read with no seeded/hard-coded rate and `CONFIGURATION_MISSING` (409) denial; integer minor-unit half-up fee math and property-tested reversal; `services.earnings.receive` gate with `tier_0` denial; balanced fee-split release postings; idempotent append-only earnings projection; caller-only `GET /v1/services/earnings`; forward-only migration `20261220001200_services_add_fee_earnings.sql`; schema baseline, PostgreSQL 17 probes and OpenAPI/client (133 paths); 1186 tests + 7 real-PostgreSQL integration tests passed. Exact G0-03 rates and zero-commission endpoints remain a separate founder/operator seeding act; no rate is seeded. |
