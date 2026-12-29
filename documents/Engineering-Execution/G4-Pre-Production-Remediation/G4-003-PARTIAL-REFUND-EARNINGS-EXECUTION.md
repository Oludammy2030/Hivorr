# G4-003 - Partial-Refund Earnings Reporting Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-003` (`M-02`) - partial-refund earnings and analytics reporting |
| **Register item** | `G4-003` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-29 |
| **Executed by** | AI implementation agent under founder decision **`G4-003 Option A`** (2026-12-29) following the `G4-003`/`G4-008` decision brief |
| **Current status** | `CLOSED — VERIFIED` (2026-12-29) - founder written instruction **`Approve G4-003 closure`** recorded 2026-12-29 closes `G4-003` as `CLOSED — VERIFIED`; Option A implemented, tested, reviewed, merged to staging and deployed with health verified; no open technical conditions; no production/G4 approval and no EP-05 opening |
| **Implementation revision** | Branch `fix/g4-003-partial-refund-earnings` from staging `417f767`; PR #451; commits `cf5484d` (initial Option A implementation), `187fb32` (realized analytics basis, schema invariant and validation hardening), `d5c02a4` (NULL-safe analytics guards, refund-leg reconciliation, stale copy), `8c502db` (slice baseline and visual-evidence aggregate refresh for intentional reportable-earnings copy), `b44a786` (execution record/register/brief evidence); PR merged to staging as `7f78288b7e29c9a46acb6bde73a7098dd28f4ca3` |
| **Merge and staging deploy** | PR #451 merged to `staging` as `7f78288b7e29c9a46acb6bde73a7098dd28f4ca3`; merged-staging CI run `52515596896` passed (all jobs); Staging deployment gate run `52515597005` passed; Staging Fly deployment run `52515596925` succeeded - migration plan `0 pending, 136 applied`, apply `0 applied, 136 already present`, `migrations:verify` `136 applied, 136 file(s)`, staging API `health/live` returned `status: ok` with `releaseSha=7f78288b7e29c9a46acb6bde73a7098dd28f4ca3` |
| **CI (code revision)** | CI run `52513412846` on `8c502db`: **all jobs passed** (install, lint/format, seeded-failure gate proofs, OpenAPI diff, secret/dependency scan, typecheck, unit/contract/policy tests, database migrations incl. `test:db` + integration suites, visual regression and build; `ci-complete` pass). First attempt on this run failed at the visual `Drive the slice` step on an unrelated `filechooser` timeout; failed jobs were rerun and passed. Earlier run `52511948363` on `d5c02a4` failed only visual regression on 15 intentional copy PNGs, refreshed in `8c502db`. |
| **Specialist reviews** | `code-reviewer`: APPROVE (third round `d5c02a4`); `financial-systems-reviewer`: APPROVE WITH MINOR (`187fb32`; hardening items addressed in `d5c02a4`); `architecture-reviewer`: APPROVE WITH MINOR (`187fb32`; stale copy addressed in `d5c02a4`); `test-reviewer`: APPROVE WITH MINOR (third round `d5c02a4`; previous blocking negative-test gap resolved) |
| **Founder approval** | Explicit written founder instruction **`Approve G4-003 closure`** recorded 2026-12-29 in response to the completion request: closes `G4-003` as `CLOSED — VERIFIED`; no production/G4 approval; see §7. |

---

## 1. Confirmed defect and Option A decision

`finance/cancellation-refund.service.ts` executes a dual-control `PARTIAL_REFUND` by crediting seller/rider wallet payout legs and setting `finance.split_settlements.status = 'partially_refunded'` with `release_trigger = 'DUAL_CONTROL_OUTCOME'`, `released_at` stamped, stored `seller_commission_bps = null`, `rider_share_bps = null`, `seller_commission = 0`, and recorded payout legs matching the release-entry wallet postings. The prior earnings/analytics queries filtered `status = 'released'`, omitting these payouts from seller/rider earnings, merchant analytics and rider performance (reporting understatement only; no money loss).

Founder decision (2026-12-29): **`G4-003 Option A`** - include `partially_refunded` settlements in realized earnings/analytics representation, define gross/fee/net/date basis explicitly, accept null `sellerCommissionBps`/`riderShareBps` only for `partially_refunded` outcomes, update shared schemas/contracts, and add unit + real PostgreSQL tests proving partial payouts appear and reconcile to ledger postings. No money movement or schema migration.

## 2. Representation and implementation

### 2.1 Explicit reporting basis

- **Reportable settlement statuses:** `released` and `partially_refunded`, windowed by `released_at` (for a partial outcome this is the outcome execution time) and joined 1:1 to `finance.split_refunds` on `settlement_id`.
- **Released rows:** unchanged immutable split basis - seller gross `item_subtotal`, fee `seller_commission`, net `seller_payout`; rider gross `delivery_fee`, fee `platform_delivery_margin`, net `rider_payout`. Stored bps must be valid non-null values (0..10000); a released row with an attached refund record fails closed.
- **Partially refunded rows (realized net-of-refund basis):**
  - seller: gross `itemSubtotal = sellerPayout + sellerCommission` (recorded commission is zero, so realized gross = payout), `sellerCommission = 0`, `sellerCommissionBps = null`, net `sellerPayout`;
  - rider: gross `deliveryFee = riderPayout + platformDeliveryMargin`, `platformDeliveryMargin` = recorded platform delivery margin, `riderShareBps = null`, net `riderPayout`;
  - merchant analytics: `grossSales` uses the same realized basis (`released item_subtotal` or partial `seller_payout + seller_commission`), `sellerFees` = recorded `seller_commission` (zero for partial), `netPayout` = recorded `seller_payout`; `grossSales - sellerFees = netPayout = ledger wallet payout`;
  - best-seller `grossSales` remains the immutable original `market.order_items.line_subtotal` snapshot (pre-refund) for reportable orders; best-seller reconciliation uses the internal `orderItemGross` and can therefore exceed realized summary gross after a partial refund (documented on the shared schema and service interface);
  - rider performance `totalEarnings` includes partial `rider_payout` reconciled to release-entry wallet debits.
- **Fail-closed validation (earnings list/get and analytics SQL):** a partial row must have `release_trigger = 'DUAL_CONTROL_OUTCOME'`, non-null matching release entry, a `PARTIAL_REFUND` refund record whose `release_entry_id` and seller/rider/platform payout legs equal the settlement allocation, null stored bps, zero seller commission, non-negative payout legs with positive total, positive buyer refund, original and refund conservation of `buyer_payment`, platform allocation reconciliation, errand zero seller payout, and the payee's ledger wallet debit equal to the recorded payout. Analytics validity predicates use SQL `(...) is not true` so NULL-valued schema-permitted malformed rows cannot bypass validation.

### 2.2 Changed files

- `server/src/modules/finance/earnings.service.ts` - earnings row query includes partials and refund legs; `parsePartialSettlement` / released guards; seller and rider analytics queries with realized basis and NULL-safe validity counters; `orderItemGross` internal summary field.
- `server/src/modules/market/merchant-analytics.service.ts` - best-seller reconciliation against `orderItemGross`; documented realized summary vs original order-item basis.
- `packages/shared/src/finance.ts` - nullable bps contract documentation plus `superRefine` requiring null seller/rider rates only with `DUAL_CONTROL_OUTCOME` (and zero seller commission for seller entries).
- `packages/shared/src/market.ts` - explicit realized summary and original best-seller gross documentation.
- `src/features/market/seller/earnings-screen.tsx`, `src/features/market/seller/analytics-screen.tsx`, `src/features/market/seller/overview-screen.tsx`, `src/features/logistics/earnings-screen.tsx`, `src/features/logistics/overview-screen.tsx` - conditional partial-refund copy when bps is null; reportable/ledger-reconciled copy for screens now including partial outcomes; released-row rendering calculations unchanged.
- `server/src/modules/logistics/rider-performance.service.ts` - comment updated to reportable settlements.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` - regenerated for nullable earnings bps fields (265 paths).
- `visual/slice-baseline/{logistics-earnings,logistics-home,seller-analytics,seller-earnings,seller-home}-{375,768,1280}.png` and `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/evidence/EP-04-054-visual-evidence.json` - 15 intentional copy PNGs refreshed; aggregate sha256 `9c8304b623ad54e23f210130a07e83f4e48c01c1d033804bc7c2072f81a7a858`.
- Tests: `tests/finance-earnings-service.test.ts` (partial seller/rider/errand mapping, fail-closed malformed partial/released matrix, analytics guard unit tests), `tests/commerce-disputes-integration.test.ts` (real PostgreSQL partial outcome earnings list/get/summaries, ledger legs, merchant analytics and rider performance deltas, malformed NULL-trigger partial and released-with-refund fail-closed checks), `tests/ep04-contracts.test.ts` (nullable bps schema acceptance/rejection), `tests/seller-screens.test.tsx`, `tests/logistics-screens.test.tsx` (partial-entry and copy assertions).
- No schema migration, seed/baseline schema change, ledger/posting logic, payout execution or money movement change.

## 3. Verification evidence (local)

- **Targeted unit/contract/screen checks (worktree):** `tests/finance-earnings-service.test.ts` and `tests/ep04-contracts.test.ts` passed 26 tests including new analytics guard tests; screen tests passed all assertions except the known worktree `ApiClientError` `instanceof` duplicate caused by the `node_modules` junction (see G4-008 record note; CI clean install is authoritative).
- **Real PostgreSQL integration (local PostgreSQL 17 container `hivorr-ep04-db`):** `tests/commerce-disputes-integration.test.ts` passed 9 tests including new G4-003 partial-earnings/analytics reconciliation and both malformed-row fail-closed tests; earlier targeted run `tests/commerce-disputes-integration.test.ts tests/analytics-integration.test.ts tests/finance-earnings-integration.test.ts` passed 14 tests.
- **Local gate runs (earlier code revision before final delta):** `pnpm test` (243 files / 2117 tests passed, 43 skipped), `pnpm test:db` (136 migrations), `pnpm test:integration:ep04` (18 files / 83 tests), `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations`, `pnpm format:check`, `pnpm docs:check`, `pnpm agents:check`, `pnpm config:check`, `pnpm test:contracts`, `pnpm test:gates` (41/41), `pnpm openapi:check`, `pnpm build:all`, `pnpm bundles:check`, `pnpm build:server`, `pnpm security:secrets`.
- **Visual refresh:** `pnpm build` + `pnpm test:slice` regenerated `visual/slice-current`; `node scripts/verify-slice-identity.mjs --baseline visual/slice-baseline --current visual/slice-current` passed 237/237 byte-identical PNGs (0 differences); `node scripts/visual-diff.mjs --baseline visual/slice-baseline --current visual/slice-current --threshold 0 --pixel-tolerance 2 --fail-on-diff` passed 0 differences; `tests/visual-baseline.test.ts` passed 4 tests with refreshed aggregate.
- **CI:** Run `52513412846` on `8c502db` **all jobs passed** including database migrations (`test:db` 136 migrations + PostgreSQL integration suites), unit/contract/policy tests, visual regression (slice identity/compare passed after baseline refresh), typecheck, lint/format, OpenAPI diff, secret/dependency scan, seeded gate proofs, build and `ci-complete`. The first visual attempt on this run failed at `Drive the slice` on an unrelated `filechooser` timeout and passed on rerun; earlier run `52511948363` on `d5c02a4` failed only on the 15 intentional copy PNGs refreshed in `8c502db`. PR-head CI run `52514901337` on `b44a786` also passed all jobs.
- **Merge and staging deploy:** PR #451 merged to staging as `7f78288b7e29c9a46acb6bde73a7098dd28f4ca3`; merged-staging CI run `52515596896` **all jobs passed** (including database migrations and visual regression); Staging deployment gate run `52515597005` succeeded; Staging Fly deployment run `52515596925` succeeded with `apply-migrations` `0 applied, 136 already present`, `migrations:verify` `136 applied, 136 file(s)`, and staging API `health/live` returning `status: ok`, `releaseSha=7f78288b7e29c9a46acb6bde73a7098dd28f4ca3` (no schema migration was required for G4-003).

## 4. Specialist reviews

| Round | Specialist | Verdict | Disposition |
|---|---|---|---|
| 2 | `code-reviewer` | APPROVE WITH MINOR | Stale UI copy note; addressed in `d5c02a4`. |
| 2 | `financial-systems-reviewer` | APPROVE WITH MINOR | NULL-safe analytics predicate and refund-leg cross-check hardening; addressed in `d5c02a4`; residual schema-permitted shapes noted as non-blocking. |
| 2 | `architecture-reviewer` | APPROVE WITH MINOR | Stale copy/triplication notes; copy addressed in `d5c02a4`; partial invariant SQL triplication recorded as maintenance note. |
| 2 | `test-reviewer` | CHANGES REQUESTED | Missing negative tests for `invalid_released_count` and `assertNoInvalidAnalyticsSettlements` malformed counts; addressed in `d5c02a4`. |
| 3 | `test-reviewer` | APPROVE WITH MINOR | Blocking test gap resolved; remaining notes informational (post-restore listing assertions, null/undefined count unit, rider list in NULL-trigger test). |
| 3 | `code-reviewer` | APPROVE | No blocking or condition-level findings; prior minor items resolved. |

**Unresolved blocking/high or critical:** none. **Remaining procedural item:** explicit written founder completion approval (`G4-003` remains `OPEN`/`EVIDENCE PENDING` until that instruction; CI, merge and staging verification are now recorded).

## 5. Limitations, residuals and non-claims

- Realized net-of-refund basis means a partial outcome's seller gross equals its payout (commission zero), while merchant best-seller gross remains pre-refund original order-item value; this is explicitly documented in the shared contracts and UI/service comments so the two figures are not conflated.
- Schema still permits some `partially_refunded`/released shapes that reporting rejects fail-closed (as intended); no migration was authorised or required. Per-settlement ledger posting equality is enforced on earnings list/get and aggregate ledger reconciliation in analytics; analytics SQL guards now also enforce refund-leg equality and NULL-safe validity.
- SQL validity predicate duplication between seller and rider analytics remains a maintenance note; any future partial-shape change must update TS parser and both SQL predicates together.
- No production/G4 approval; EP-05 not opened; EP-04 remains Closed through G5 with tally 24 Met / 0 Partial / 0 N/A / 0 Unmet.

## 6. Founder completion request (approved 2026-12-29)

Approved by founder written instruction **`Approve G4-003 closure`** on 2026-12-29: `G4-003` is closed/verified with merge/staging evidence recorded above; no production/G4 approval and no EP-05 opening.

## 7. Founder approval and closure (2026-12-29)

Explicit written founder instruction **`Approve G4-003 closure`** recorded 2026-12-29 in response to the completion request: `G4-003` closed as `CLOSED — VERIFIED`; specialist verdicts and CI/merge/deploy evidence above stand. PR #451 merged to `staging` as `7f78288b7e29c9a46acb6bde73a7098dd28f4ca3`; merged-staging CI run `52515596896` passed; Staging Fly deployment `52515596925` succeeded (health `releaseSha=7f78288...`, 0 pending migrations/136 applied); follow-up docs PR #453 merged as `820aa5f...`. No production/G4 approval; EP-05 not opened; EP-04 tally unchanged 24 Met / 0 Partial / 0 N/A / 0 Unmet.
