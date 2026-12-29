# G4-004–G4-006 — Definer Binding and Deny Probes Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-004–G4-006` — Definer binding and deny probes for dispatch context, logistics helpers and rating reveal |
| **Register items** | `G4-004` / `M-06`; `G4-005` / `M-07`; `G4-006` / `M-08` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-29 |
| **Executed by** | AI implementation agent under founder written instruction `go on` (2026-12-28, scoping) and `continue` (2026-12-29, execution authorisation recorded) |
| **Current status** | `REQUIRES_REVIEW` — implementation, local PostgreSQL/CI verification and deny probes complete; independent specialist reviews and explicit founder completion approval pending; `G4-004`–`G4-006` remain `EVIDENCE PENDING`; `G4-007` untouched and separate |
| **Implementation revision** | `7ea545a5bd967b931a171c41763c1c7cce308eb6` (PR #425, base staging `a3b5b1e…`) |
| **CI** | Run `52450841008` on `7ea545a…`: **all jobs passed** (database migrations, unit/contract/policy, typecheck, lint/format, OpenAPI diff, secret scan, build, visual regression, seeded-failure gate proofs, ci-complete) |
| **Local PostgreSQL 17** | `pnpm test:db` passed (all 134 migrations applied, probes passed); `pnpm test:integration:ep04` 18 files / 83 tests passed; targeted unit suites 76 files / 517 tests passed; typecheck/lint/boundaries/format/lint:migrations passed |
| **Production impact** | **None** — no production/staging secret, role, deployment or production resource change; `G4-007` convention untouched |

---

## 1. Summary and caller matrix

### G4-004 — dispatch context binding

| Function | Callers (verified) | Binding implemented |
|---|---|---|
| `market.order_dispatch_context(uuid)` | `market/dispatch.ts` (tracking stream, messaging context, logistics dispatch evaluation), `logistics/dispatch-evaluation.ts`, messaging SQL definer context in `20261223001300_messaging_add_commerce_contexts.sql` | Returns a row only when `platform.current_account_id()` is the order buyer, seller or assigned rider, or a provider holding an `OFFERED`/`ACCEPTED`/`IN_PROGRESS` logistics assignment for that order. Arbitrary authenticated accounts/unset context receive no row (safe non-existence). |
| `errands.errand_dispatch_context(uuid)` | `errands/dispatch.ts`, `logistics/dispatch-evaluation.ts`, messaging SQL definer callers | Returns a row only when current account is the errand requester, assigned provider, or a provider with an `OFFERED`/`ACCEPTED`/`IN_PROGRESS` logistics assignment for that errand; others receive no row. |

### G4-005 — logistics helper/grant binding

| Function | Changed grant/signature | Binding implemented |
|---|---|---|
| `logistics.public_dispatch_provider_profiles(text, uuid)` | Old zero-arg function dropped; new context args; API-only execute | Returns provider profiles only to the request owner (`buyer` for order, `requester` for errand) or a provider with an active/offered assignment for that context; zero rows otherwise. |
| `logistics.public_active_assignment_provider_ids(text, uuid, uuid[])` | Old `(uuid[])` function dropped; new context args; API-only execute | Returns active provider ids only under the same context-owner/eligible-provider check; zero rows otherwise. |
| `logistics.public_context_active_assignment(text, uuid)` | Same signature; API-only execute | Boolean true only for the request owner or a provider with an assignment row for that context (any status, preserving `ALREADY_ACCEPTED` conflict semantics for cancelled/expired losers); false for other callers. |
| `logistics.cancel_competing_dispatch_offers(uuid)` | Same signature; API-only execute | Requires current account to be the `ACCEPTED` winning assignment provider; otherwise raises `42501` `dispatch_cancel_forbidden`. |
| `logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)` | Same signature; API + worker grants retained | Requires `pg_has_role(session_user, 'hivorr_worker', 'USAGE')` (worker runtime login inherits `hivorr_worker`; timeout worker path) or an authenticated API caller holding an `OFFERED`/`ACCEPTED`/`IN_PROGRESS` assignment for the context (expired-offer acceptance path); otherwise raises `42501` `dispatch_expiry_forbidden`. |

Callers updated: `server/src/modules/logistics/dispatch-store.ts` (`listDispatchProviderProfiles`, `listActiveAssignmentProviderIds` now take `contextType`, `contextId`), `server/src/modules/logistics/dispatch-evaluation.ts`, and `tests/logistics-dispatch-evaluation.test.ts` mock.

### G4-006 — rating reveal binding and minimal refresh

| Function | Binding/output |
|---|---|
| `market.reveal_due_order_ratings(uuid)` | Requires non-null order id and current account as buyer/seller/rider on that order; null/foreign/outsider raises `42501` `rating_reveal_forbidden`. Returns revealed rows only for that participant's order. |
| `errands.reveal_due_errand_ratings(uuid)` | Requires non-null errand id and current account as requester/assigned provider; null/foreign/outsider raises `42501`. Returns revealed rows only for that participant's errand. |
| `market.reveal_all_due_order_ratings()` | New API-only function for summary/rider-stat aggregate refresh; requires authenticated caller (`current_account_id` non-null, else `42501`); returns only transitioned identifiers/metadata (`rating_id`, `order_id`, `rater_account_id`, `rater_role`, `target_account_id`, `target_role`, `revealed_at`, `trigger_reason`) — **no rating value or comment**; never raw cross-context rating rows. |
| `errands.reveal_all_due_errand_ratings()` | Same minimal aggregate-refresh function for errands (context id `errand_id`), no rating value/comment. |

Callers updated: `server/src/modules/market/ratings.service.ts` and `server/src/modules/errands/ratings.service.ts` use the participant-bound function when a concrete order/errand id is present and the minimal global function for the existing `null` summary/rider-stat refresh path; unused `rating` field removed from the reveal row type.

### G4-006 follow-through — revealed-rating RLS read surface (pre-existing exposure found in review)

Database review flagged that the pre-existing `order_ratings_select` / `errand_ratings_select` RLS policies let any authenticated `hivorr_api` session read every `REVEALED` rating row regardless of participation (P-01). Because that undermines the G4-006 data boundary for revealed ratings, the same forward-only migration tightens:
- `market.order_ratings` / `errands.errand_ratings` `SELECT`: a rater keeps reading their own rows; `REVEALED` rows are visible only to an order party (buyer/seller/rider) or errand party (requester/assigned provider via `errands.errand_rating_context`).
- `market.order_rating_responses` / `errands.errand_rating_responses` `SELECT`: same party-bound rule, rater keeps own responses.
Direct SQL probes now assert an outsider cannot read another account's revealed order/errand ratings; existing participant/response/aggregate flows still pass.

## 2. Changes

- New forward-only migrations (applied migrations untouched):
  - `supabase/migrations/20261229000100_market_alter_dispatch_context.sql`
  - `supabase/migrations/20261229000200_errands_alter_dispatch_context.sql`
  - `supabase/migrations/20261229000300_logistics_alter_dispatch_helpers.sql`
  - `supabase/migrations/20261229000400_market_alter_rating_reveal.sql`
- `supabase/schema-baseline.txt` regenerated through `migrations:apply` + `db:snapshot` (5 insertions / 3 deletions in function entries only: functions 325→327; two renamed helper signatures; two new aggregate reveal functions; RLS policy changes do not add policy rows to the baseline — checked via existing RLS section format).
- `server/src/modules/logistics/dispatch-store.ts`, `dispatch-evaluation.ts`; `server/src/modules/market/ratings.service.ts`, `errands/ratings.service.ts`.
- `scripts/test-db-migrations.mjs`: updated helper signatures/rating function definitions/grants; added direct SQL allow/deny probes (G4-004 context/requester/outsider/provider; G4-005 owner/outsider/provider, cancel non-winner/outsider, API-login expiry outsider; G4-006 outsider/null/foreign order and errand reveal, global refresh shape/no rating/comment and unset-context denial).
- `tests/logistics-dispatch-evaluation.test.ts` mock query/param update.

## 3. Verification evidence

- **Migrations/probes (local PostgreSQL 17 via Docker):** `pnpm test:db` **passed** — all 134 migrations applied and all schema/probe assertions passed.
- **EP-04 integration (local PostgreSQL 17):** `pnpm test:integration:ep04` **18 files / 83 tests passed**.
  - Intermediate first run: 3 failures (errands-lifecycle + logistics-dispatch ×2) where a losing provider's cancelled offer returned `INVALID_STATE_TRANSITION` instead of `ASSIGNMENT_ALREADY_ACCEPTED` because `public_context_active_assignment` denied cancelled/expired providers; corrected by allowing any assignment history for that boolean context check; rerun **83/83 passed**. This is recorded fail-before/pass-after regression evidence for the conflict semantic.
- **Targeted unit suites (local):** 76 non-integration test files matching market/errands/logistics/finance/audit/messaging/notifications/commerce — **517 tests passed**.
- **Static checks (local):** `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations` (134 migrations checked; 123 strict + 11 legacy) and `FORMAT_BASE=origin/staging pnpm format:check` passed.
- **CI run `52450841008` on `7ea545a5bd967b931a171c41763c1c7cce308eb6`:** **all jobs passed** (database migrations incl. `test:db` and integration suites, unit/contract/policy, typecheck, lint/format, secret scan, build, visual regression, seeded-failure gate proofs).
- **Deny probes:** `scripts/test-db-migrations.mjs` now directly asserts:
  - outsider/arbitrary account gets no order/errand dispatch context, no provider profiles, no active-assignment ids and `false` context-active;
  - request owner and OFFERED/ACCEPTED provider get the allowed context/helper reads;
  - non-winning provider and outsider `cancel_competing_dispatch_offers` raise `42501`; winning provider succeeds and cancels competing offers;
  - actual `hivorr_api_login` (via `set session authorization`) with outsider identity cannot execute `expire_due_dispatch_offers` (`42501`);
  - outsider/null/foreign `reveal_due_order_ratings` and `reveal_due_errand_ratings` raise `42501`; participant reveal succeeds;
  - aggregate-refresh reveal functions' return shape excludes `rating`/`comment`; unset identity raises `42501`.
- **Happy-path compatibility:** existing EP-04 integration suites (dispatch, assignment, delivery, ratings, errands lifecycle, messaging contexts, finance split) all passed against the new bindings; observed `ALREADY_ACCEPTED` conflict behavior preserved.

### 3.1 Review remediation (database-reviewer round)

`database-reviewer` returned **FAIL** with:
- **D-01 (BLOCKING, evidence defect):** the `expire_due_dispatch_offers` allow probe ran after `reset session authorization` with `session_user = postgres`, so the superuser/worker branch — not the intended provider-assignment branch — allowed a requester call. Fixed by running the expiry probes under actual `hivorr_api_login` and `hivorr_worker_login` session authorization:
  - `hivorr_api_login` + outsider → `42501`; `hivorr_api_login` + request owner (no assignment) → `42501`;
  - `hivorr_api_login` + provider A (own `OFFERED` assignment) with future `p_due_at` → 0 rows (API branch ignores future due time);
  - `hivorr_api_login` + provider B (own expired `OFFERED` assignment) → expires 1 row with hint true;
  - `hivorr_api_login` + provider with no assignment on another context → `42501`;
  - `hivorr_worker_login` → expires the scheduled future offer using `p_due_at` (worker scheduling branch preserved).
- **D-02 (MEDIUM, probe coverage):** added constrained-login probes for seller reading order dispatch context, provider with OFFERED errand assignment reading errand context, cancelled-history provider seeing accepted conflict true while active-assignment ids exclude cancelled provider, outsider context/helper zero rows, unset identity context zero rows/false and cancel `42501`.
- **D-03 (LOW, defence-in-depth):** API branch of `expire_due_dispatch_offers` now uses server `now()` instead of caller-supplied `p_due_at`; only the worker branch (`pg_has_role(session_user,'hivorr_worker','USAGE')`) uses `p_due_at`. Function comment updated.
- **P-01 (pre-existing rating RLS exposure):** tightened revealed-rating and rating-response RLS policies to participants (see G4-006 follow-through above) with outsider-read deny probes.

Post-fix local evidence: `pnpm test:db` passed (134 migrations, probes); `pnpm test:integration:ep04` **18 files / 83 tests passed**; `pnpm lint`, `pnpm lint:migrations`, `pnpm format:check`, `pnpm typecheck` passed.

## 4. Limitations / open items

- Independent specialist reviews (`code-reviewer`, `security-auditor`, `test-reviewer`, `architecture-reviewer`; `database-reviewer` re-review) not yet completed/recorded; explicit founder completion approval pending. `G4-004`–`G4-006` remain `EVIDENCE PENDING`; `G4-007` remains pending founder ruling and is untouched.
- `market.reveal_all_due_order_ratings()` / `errands.reveal_all_due_errand_ratings()` remain API-executable for any authenticated caller to support existing rating summary/rider-stat refresh; they return only transitioned identifiers/metadata needed for system audit/outbox and never rating value/comment or raw cross-context rating rows. If product/founder requires worker-only scheduling, that is a separate follow-up outside this binding fix.
- No new worker job/scheduler was added; existing worker expiry path (`session_user` inherits `hivorr_worker`) and API expired-offer acceptance path are both supported.
- No production/G4 approval; no EP-05 opening; no `G4-007` ruling; no other G4 items changed.
