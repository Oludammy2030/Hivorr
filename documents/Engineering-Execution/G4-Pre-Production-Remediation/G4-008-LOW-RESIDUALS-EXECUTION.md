# G4-008 - Low Residuals Remediation Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-008` - fix low residuals `L-01`, `L-02`, `L-04`, `L-05`, `L-06`, `L-07`; accept/monitor `L-08` |
| **Register item** | `G4-008` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-29 |
| **Executed by** | AI implementation agent under founder written instruction `fix all G4-008 except accept L-08` (2026-12-29) following the `G4-003`/`G4-008` decision brief |
| **Current status** | `EVIDENCE PENDING` - implementation, local PostgreSQL/CI verification pending; **independent specialist review and explicit founder completion approval pending**; `G4-008` remains `OPEN` in the register until founder completion approval |
| **Implementation revision** | Branch `fix/g4-008-low-residuals` from staging `c15bfb3`; final revision/PR/CI recorded after push |
| **Production impact** | **None** - staging-only verification; no production secret, role, database, deployment or real money movement change; no production/G4 approval; EP-05 not opened |

---

## 1. Item outcomes

| ID | Residual | Disposition | Implementation summary |
|---|---|---|---|
| **L-01** | Rider earnings page summary lacked page-scoped labels | **Fixed** | `src/features/logistics/earnings-screen.tsx` rider tiles now say `Gross earnings (latest page)`, `Platform fee (latest page)`, `Net released payout (latest page)` with `Server summary for newest earnings page`, matching the seller page-summary wording; `tests/logistics-screens.test.tsx` asserts the labels/sub and absence of the old `Server-released split gross` copy. |
| **L-02** | `getRiderRatingStats` trusted caller-supplied `riderAccountId` | **Fixed** | `server/src/modules/market/ratings.service.ts` and `server/src/modules/errands/ratings.service.ts` now require `input.riderAccountId.trim() === input.accountId` (and valid UUID) before opening a transaction; mismatch returns the same `NOT_FOUND` 404 as a missing aggregate and never reaches the database. New `tests/commerce-ratings-rider-stats.test.ts` covers mismatch and malformed values for both services with an untouchable database double. |
| **L-04** | `test:gates` header claimed proof for "every blocking gate" although seeded proofs cover a subset | **Fixed (wording)** | `scripts/test-ci-gates.mjs` header now states it proves a documented subset of gates (`check(...)` cases) and explicitly lists gates/CI steps not covered by seeded proofs (`test:db`, PostgreSQL integration, worker suites, docs/format/lint/boundaries, dependency audit, API smoke). No gate proof was removed or weakened; `pnpm test:gates` remains 41/41 scoped proofs. |
| **L-05** | POD confirmation-code table granted API update on state columns without monotonic/terminal guards | **Fixed** | New forward-only migration `supabase/migrations/20261229000900_logistics_alter_pod_confirmation_guards.sql`: revokes all `hivorr_api` update grants on `logistics.delivery_confirmation_codes`; adds caller-bound `SECURITY DEFINER` transition functions `logistics.record_delivery_confirmation_failure(uuid)` and `logistics.consume_delivery_confirmation(uuid)` (pinned `search_path`, `PUBLIC` execute revoked, API-only execute, provider binding inside; consume requires the delivery to be `ARRIVED`; failure leaves terminal rows unchanged rather than raising on a concurrent terminal transition); strengthens `private.validate_logistics_delivery_confirmation_code()` with monotonic attempt transitions (0-5, 5 locks <= 15 minutes, post-expiry restart at 1), consume/invalidation-only reset to 0, immutable terminal rows and server-owned terminal timestamps. `server/src/modules/logistics/delivery.service.ts` now calls the two functions (and no longer needs `FOR UPDATE` on the now non-updatable table); `tests/helpers/delivery-harness.ts` and direct SQL probes in `scripts/test-db-migrations.mjs` updated with caller-binding, direct update/reset/terminal/lock-window deny probes. |
| **L-06** | Bidirectional finance/admin schema coupling in definer functions | **Fixed (documentation)** | `documents/Context/ARCHITECTURE.md` §9.4 adds the cross-schema finance/admin dependency contract with the verified inventory: finance functions call admin permission/dispute predicates and use the admin approval/case spine; admin split-refund/services-dispute/commerce-dispute open/request/decide helpers read/lock `finance.split_settlements`, `finance.split_refunds` and `finance.escrow_accounts`/`finance.escrow_held_amount` (`admin.commerce_dispute_view` and `admin.list_commerce_disputes` are admin-only and listed as such); create-dependencies-before-callers ordering, coordinated signature-change rule, inventory-update rule for any new cross-boundary reference and review requirement. No schema redesign or money logic change. |
| **L-07** | Worker bootstrap used placeholder DI casts for auto-release services | **Fixed** | `MarketOrdersService` checkout and `ErrandsService` geo constructor dependencies are now typed `... | undefined` without `@Optional()` (Nest API DI remains fail-fast/required) with explicit `requireCheckout()`/`requireGeo()` guards on the non-release paths; `server/src/worker.ts` passes `undefined` for release-only instances (no `{} as unknown as MarketCheckoutService/GeoService` placeholders) and removes unused imports; release-only service construction in tests also passes `undefined` instead of placeholder objects; `tests/release-service-dependencies.test.ts` asserts the guards and release-only construction. Runtime release behaviour unchanged. |
| **L-08** | Repeated `auto_release_last_reason` denial audits/outbox noise with backoff | **Accepted residual / monitor** | Per founder written instruction `fix all G4-008 except accept L-08` (2026-12-29): no code change. Informational only, no money effect. Monitoring: review `platform.audit_log` actions `market.order_release_denied`/`errands.request_release_denied`/`escrow.split_release_denied` and `finance.split_settlements.auto_release_last_reason` counts for persistently ineligible rows during staging/production operations; owner Finance/Architect; revisit at production/G4 or earlier if operational noise is observed. |

## 2. Changes

- `src/features/logistics/earnings-screen.tsx`; `tests/logistics-screens.test.tsx`.
- `server/src/modules/market/ratings.service.ts`; `server/src/modules/errands/ratings.service.ts`; new `tests/commerce-ratings-rider-stats.test.ts`.
- `scripts/test-ci-gates.mjs` (scope wording only).
- New `supabase/migrations/20261229000900_logistics_alter_pod_confirmation_guards.sql`; `server/src/modules/logistics/delivery.service.ts`; `tests/helpers/delivery-harness.ts`; `scripts/test-db-migrations.mjs`; `tests/logistics-delivery-integration.test.ts` (time-passage test harness step only).
- `supabase/schema-baseline.txt` regenerated from applied migrations (functions 330 -> 332; two new logistics functions).
- `visual/slice-baseline/logistics-earnings-{375,768,1280}.png` refreshed from the deterministic slice capture for the intentional L-01 rider page-summary label/subtitle change (only these 3 of 237 PNGs differ; `verify-slice-identity` passes 237/237).
- `server/src/modules/market/orders.service.ts`; `server/src/modules/errands/errands.service.ts`; `server/src/worker.ts`; placeholder constructions updated in `tests/commerce-disputes-integration.test.ts`, `tests/finance-refund-integration.test.ts`, `tests/finance-split-settlement-integration.test.ts`, `tests/market-fulfilment-integration.test.ts`; new `tests/release-service-dependencies.test.ts`.
- `documents/Context/ARCHITECTURE.md` §9.4 dependency contract; `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-007-MODULE-SCHEMA-DEFINER-DEVIATION.md` addendum listing the two new helpers under the deviation conditions; register/brief status updates.

## 3. Verification evidence (local)

- **Migrations/probes (local PostgreSQL 17 via Docker):** `pnpm test:db` **passed** on all 136 migrations including the new migration; all schema, grant, definer and direct SQL probe assertions passed:
  - only `logistics.consume_delivery_confirmation(uuid)` and `logistics.record_delivery_confirmation_failure(uuid)` exist in the approved POD confirmation helper set; both are `SECURITY DEFINER`, pin `search_path`, and are API-only execute (`hivorr_api` true; `hivorr_worker`, `hivorr_readonly`, `PUBLIC` false);
  - both new definer helpers refuse requester, outsider and unset identity callers with `42501` `delivery_rider_required` and mutate no state;
  - consume refuses an active code when the delivery is not `ARRIVED` (`ASSIGNED` probe returns false with no state change) and refuses an invalidated code on an `ARRIVED` delivery (isolated by a privileged invalidation update while the delivery stays `ARRIVED`);
  - `hivorr_api` has no column update grant on `delivery_confirmation_codes.failed_attempts`, `locked_until`, `used_at`, `invalidated_at`; direct SQL update probes for each of the four columns are refused with `42501` under provider, requester and outsider identities;
  - failure function increments attempts monotonically to 5, sets a lock whose upper bound is `now() + 15 minutes` (within the asserted 14-15 minute window), refuses consume while locked and leaves both attempts and lock timestamp unchanged on repeated failure while locked; calls on used and invalidated terminal rows return the current state without raising and mutate nothing;
  - privileged trigger probes refuse direct reset attempts 2 -> 0/`locked_until = null` (`delivery_confirmation_attempt_transition_invalid`), lock window longer than 15 minutes (`delivery_confirmation_lock_window_invalid`), setting a lock before the fifth failure, changing `code_hash` identity (`delivery_confirmation_identity_immutable`) and consuming while locked (`delivery_confirmation_locked`); post-expiry failed attempt restarts at 1 with no lock; terminal trigger probe refuses mutation after consume (`delivery_confirmation_terminal_state_immutable`); post-expiry consume succeeds once, clears attempts/lock and stamps `used_at`; second consume returns false; cancelled delivery invalidation clears attempts/lock and invalidated code cannot be consumed, marked used via API (`42501`) or marked used via privileged direct SQL (`23514 delivery_confirmation_terminal_conflict`).
- **EP-04 integration (local PostgreSQL 17):** `pnpm test:integration:ep04` **18 files / 83 tests passed**, including `tests/logistics-delivery-integration.test.ts` (lock, refusal, expiry consume and completion paths) and finance/market/errands integration suites with optional-DI updates.
- **Targeted unit tests (local):** new rider-stats binding tests, new release-service-dependencies guard tests, `logistics-delivery-service`, POD confirmation, logistics delivery API, finance auto-release worker, commerce ratings domain, and rider earnings screen assertions passed (targeted runs; full unit suite is verified in CI).
- **Visual baseline:** deterministic slice capture for the intentional L-01 copy change updated only `visual/slice-baseline/logistics-earnings-{375,768,1280}.png`; `visual:identity` passes with 237/237 byte-identical PNGs and matching manifest.
- **Static checks (local):** `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations` (136 migrations; 125 strict + 11 legacy), `FORMAT_BASE=origin/staging pnpm format:check`, `pnpm security:secrets` (1970 files clean) and `pnpm docs:check` passed. `pnpm test:gates` passed 41/41 scoped seeded proofs after the L-04 wording change.
- **Local environment note:** running the screens test file locally in the git worktree shows one pre-existing `ApiClientError` `instanceof` failure caused by the worktree `node_modules/@hivorr/api-client` junction pointing at the main checkout while the test imports `../packages/api-client/src/index`; the new earnings assertions pass and the file is unchanged in this respect. CI runs on a clean install without this worktree junction and is the authoritative check.
- **CI / PR:** pending push; recorded here after CI completes.

## 4. Limitations, notes and residual

- **L-08 accepted residual/monitor:** repeated `auto_release_last_reason` denial audit rows for persistently ineligible rows may still produce operational audit/outbox noise with backoff; no money effect. Monitor the audit actions and `auto_release_last_reason` counts noted above (Finance/Architect) and revisit at production/G4 or if noise is observed earlier.
- **L-05 value movement/contract:** no money movement, response contract or plaintext-code storage change; HMAC verification remains in the API service and the database now owns the state machine, caller binding and server timestamps. The lock-expiry integration test temporarily sets `session_replication_role = replica` for the time-shift UPDATE only (restored to `origin` and asserted before the service call); production trigger guards and API direct-update/reset/terminal deny paths are proved separately in `test:db`. The two transition functions are provider-bound and API-only while module schemas remain unexposed (G4-007 condition 4); a caller holding the `hivorr_api` DB role can at most affect its own assigned delivery (self-lockout), not another account or money movement, and any schema exposure requires migrating these helpers to `private` first.
- **G4-007 deviation:** the two new module-schema `SECURITY DEFINER` functions comply with the recorded deviation conditions and are recorded in its addendum; no blanket approval for other definer helpers.
- **G4-003:** separate item; founder choice on Options A/B remains pending; untouched by this task.
- No production/G4 approval; EP-05 not opened; EP-04 remains Closed through G5 with tally 24 Met / 0 Partial / 0 N/A / 0 Unmet.

## 5. Specialist review verdicts (pending)

| Specialist | Verdict | Findings / conditions and disposition |
|---|---|---|
| `database-reviewer` | pending | L-05 migration/guards/functions/probes |
| `security-auditor` | pending | L-05 privilege escalation/direct SQL hardening |
| `test-reviewer` | pending | tests/probes and L-04 gate scope wording |
| `code-reviewer` | pending | overall code/UI/service/test changes |
| `architecture-reviewer` | pending | L-06 contract, L-07 optional DI and boundaries |
| `financial-systems-reviewer` | pending | finance/admin dependency contract and L-08 monitoring note (read-only) |

## 6. Founder completion request

Pending: explicit written founder completion approval to mark `G4-008` closed/verified in the register after specialist reviews (and acceptance of `L-08` as recorded residual/monitor, already directed by `fix all G4-008 except accept L-08`). This record does **not** self-approve closure; `G4-008` remains `OPEN`/`EVIDENCE PENDING` until that approval is recorded.
