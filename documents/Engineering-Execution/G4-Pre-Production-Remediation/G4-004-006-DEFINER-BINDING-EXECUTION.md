# G4-004–G4-006 — Definer Binding and Deny Probes Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-004–G4-006` — Definer binding and deny probes for dispatch context, logistics helpers and rating reveal |
| **Register items** | `G4-004` / `M-06`; `G4-005` / `M-07`; `G4-006` / `M-08` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-29 |
| **Executed by** | AI implementation agent under founder written instruction `go on` (2026-12-28, scoping) and `continue` (2026-12-29, execution authorisation recorded) |
| **Current status** | `COMPLETED` — implementation, probes, local PostgreSQL/CI verification and independent specialist reviews complete; **founder written instruction `let do it now` (2026-12-29) records `G4-004`, `G4-005`, `G4-006` closed and accepts MEDIUM-01 (order-party revealed-rating/response RLS visibility)**; PR #425 merged to staging; no production/G4 approval; no EP-05 opening; `G4-007` untouched and separate |
| **Final implementation revision** | `bad54240921d8a79ddcb8c916ec36be7ccc9a2a6` (PR #425; merge of staging into the branch at staging `500284e…`); G4-004–G4-006 logic final at `9710ac02d7cc1439cea88a070f91ec1b1bfe603e` / comment `375a152`, and migrations were renamed from `20261229000100`–`000400` to `20261229000500`–`000800` to avoid colliding with the concurrently merged unrelated EP-UPD-006 migration `20261229000100_engineering_add_release_evidence.sql`. Staging `500284e` also contains unrelated EP-UPD-006 application/CI changes; G4-004–G4-006's own diff remains the four migrations, baseline refresh, probes, services/rating mocks and docs. |
| **CI (final implementation)** | Run `52464094570` on `bad5424…` and final docs run `52464959887` on `ad0de28…`: **all jobs passed** (database migrations, unit/contract/policy, typecheck, lint/format, OpenAPI diff, secret scan, build, visual regression, seeded-failure gate proofs, ci-complete). Earlier green runs: `52461076074` on `375a152`, `52459916865` on `9710ac0`, `52456452287` on `ac456b3`, `52450841008` on `7ea545a` |
| **Merge and staging deploy** | PR #425 merged as `02f1ab9855c0578af9bc66f877aba5d0fc75437a`; staging deploy run `52465696593` on `02f1ab9` succeeded — preflight (`verify-backend-target`, worker/API role guards) OK, `apply-migrations: OK — 4 applied, 131 already present` (all four G4-004–G4-006 migrations applied to staging), `health/ready` `status: ready`, `configuration: ok`, `database: ok`, `releaseSha=02f1ab9…` at `2026-12-29T06:40:13.479Z` |
| **Local PostgreSQL 17** | `pnpm test:db` passed on final migrations (134 migrations applied + probes); `pnpm test:integration:ep04` 18 files / 83 tests passed after participant-scoped refresh change; 76 targeted unit files / 517 tests passed earlier; typecheck/lint/boundaries/format/lint:migrations passed |
| **Production impact** | **None** — no production/staging secret, role, deployment or production resource change; `G4-007` convention untouched |

---

## 1. Summary and caller matrix

### G4-004 — dispatch context binding

| Function | Callers (verified) | Binding implemented |
|---|---|---|
| `market.order_dispatch_context(uuid)` | `market/dispatch.ts`, `logistics/dispatch-evaluation.ts`, messaging SQL definer callers in `20261223001300_messaging_add_commerce_contexts.sql` | Returns a row only when `platform.current_account_id()` is the order buyer, seller or assigned rider, or a provider holding an `OFFERED`/`ACCEPTED`/`IN_PROGRESS` logistics assignment for that order. Arbitrary authenticated accounts/unset context receive no row (safe non-existence). |
| `errands.errand_dispatch_context(uuid)` | `errands/dispatch.ts`, `logistics/dispatch-evaluation.ts`, messaging SQL definer callers | Returns a row only when current account is the errand requester, assigned provider, or a provider with an `OFFERED`/`ACCEPTED`/`IN_PROGRESS` logistics assignment for that errand; others receive no row. |

### G4-005 — logistics helper/grant binding

| Function | Changed grant/signature | Binding implemented |
|---|---|---|
| `logistics.public_dispatch_provider_profiles(text, uuid)` | Old zero-arg function dropped; new context args; API-only execute | Returns provider profiles only to the request owner (`buyer` for order, `requester` for errand) or a provider with an active/offered assignment for that context; zero rows otherwise. |
| `logistics.public_active_assignment_provider_ids(text, uuid, uuid[])` | Old `(uuid[])` function dropped; new context args; API-only execute | Returns active provider ids only under the same context-owner/eligible-provider check; zero rows otherwise. |
| `logistics.public_context_active_assignment(text, uuid)` | Same signature; API-only execute | Boolean true only for the request owner or a provider with any assignment history for that context when an active assignment exists (preserving `ALREADY_ACCEPTED` conflict semantics for cancelled/expired losers); false for other callers. |
| `logistics.cancel_competing_dispatch_offers(uuid)` | Same signature; API-only execute | Requires current account to be the `ACCEPTED` winning assignment provider; otherwise raises `42501` `dispatch_cancel_forbidden`. |
| `logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)` | Same signature; API + worker grants retained | Requires `pg_has_role(session_user, 'hivorr_worker', 'USAGE')` (worker path; uses `p_due_at`) or an authenticated API caller holding an `OFFERED`/`ACCEPTED`/`IN_PROGRESS` assignment for the context (expired-offer acceptance path; API branch always uses server `now()`, never caller-supplied future time); otherwise raises `42501` `dispatch_expiry_forbidden`. |

Callers updated: `server/src/modules/logistics/dispatch-store.ts` (`listDispatchProviderProfiles`, `listActiveAssignmentProviderIds` now take `contextType`, `contextId`), `server/src/modules/logistics/dispatch-evaluation.ts`, and `tests/logistics-dispatch-evaluation.test.ts` mock.

### G4-006 — rating reveal binding, participant-scoped refresh and RLS

| Function/policy | Binding/output |
|---|---|
| `market.reveal_due_order_ratings(uuid)` | Requires non-null order id and current account as buyer/seller/rider on that order; null/foreign/outsider raises `42501` `rating_reveal_forbidden`. Returns revealed rows only for that participant's order. |
| `errands.reveal_due_errand_ratings(uuid)` | Requires non-null errand id and current account as requester/assigned provider; null/foreign/outsider raises `42501`. Returns revealed rows only for that participant's errand. |
| `market.reveal_all_due_order_ratings()` | New API-only function used by summary/rider-stat refresh; requires authenticated caller, touches **only the caller's own orders** (buyer/seller/rider) and is bounded to `limit 100` per call; returns only transitioned identifiers/metadata (`rating_id`, `order_id`, `rater_account_id`, `rater_role`, `target_account_id`, `target_role`, `revealed_at`, `trigger_reason`) — **no rating value or comment**; never raw cross-context rating rows. |
| `errands.reveal_all_due_errand_ratings()` | Same participant-scoped bounded refresh for the caller's own errands (requester/assigned provider), `limit 100`, no rating value/comment. |
| `market.order_ratings` / `errands.errand_ratings` `SELECT` RLS | Rater keeps own submitted rows; `REVEALED` rows visible only to order parties (buyer/seller/rider) or errand parties (requester/assigned provider via `errands.errand_rating_context`). |
| `market.order_rating_responses` / `errands.errand_rating_responses` `SELECT` RLS | Same party-bound rule; rater retains own responses. |

Callers updated: `server/src/modules/market/ratings.service.ts` and `server/src/modules/errands/ratings.service.ts` use the participant-bound function when a concrete order/errand id is present and the participant-scoped bounded refresh function for the `null` summary/rider-stat refresh path; unused `rating` field removed from the reveal row type.

## 2. Changes

- New forward-only migrations (applied migrations untouched):
  - `supabase/migrations/20261229000500_market_alter_dispatch_context.sql`
  - `supabase/migrations/20261229000600_errands_alter_dispatch_context.sql`
  - `supabase/migrations/20261229000700_logistics_alter_dispatch_helpers.sql`
  - `supabase/migrations/20261229000800_market_alter_rating_reveal.sql`
- `supabase/schema-baseline.txt` regenerated through `migrations:apply` + `db:snapshot` at `ac456b3`: function entries updated (functions 325→327; two renamed helper signatures; two new reveal functions) and the four changed RLS policy expressions included (4 policy rows changed, policy count 387).
- `server/src/modules/logistics/dispatch-store.ts`, `dispatch-evaluation.ts`; `server/src/modules/market/ratings.service.ts`, `errands/ratings.service.ts`.
- `scripts/test-db-migrations.mjs`: updated helper/rating signatures and grants; added direct SQL allow/deny probes under constrained runtime logins; added reveal/response/RLS outsider probes.
- `tests/logistics-dispatch-evaluation.test.ts` mock query/param update.

## 3. Verification evidence

- **Migrations/probes (local PostgreSQL 17 via Docker):** `pnpm test:db` **passed** on final migrations — all 134 migrations applied and all schema/probe assertions passed.
- **EP-04 integration (local PostgreSQL 17):** `pnpm test:integration:ep04` **18 files / 83 tests passed** after final participant-scoped refresh change.
  - Intermediate first run: 3 failures (errands-lifecycle + logistics-dispatch ×2) where a losing provider's cancelled offer returned `INVALID_STATE_TRANSITION` instead of `ASSIGNMENT_ALREADY_ACCEPTED` because `public_context_active_assignment` denied cancelled/expired providers; corrected by allowing any assignment history for that boolean context check; rerun **83/83 passed**. Recorded fail-before/pass-after evidence for the conflict semantic.
- **Targeted unit suites (local):** 76 non-integration test files matching market/errands/logistics/finance/audit/messaging/notifications/commerce — **517 tests passed**.
- **Static checks (local):** `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations` (134 migrations checked; 123 strict + 11 legacy) and `FORMAT_BASE=origin/staging pnpm format:check` passed.
- **CI:** `52450841008` on `7ea545a`, `52456452287` on `ac456b3`, `52459916865` on `9710ac0`, `52461076074` on `375a152`, and final implementation run `52464094570` on `bad5424` (merge of staging with renamed migrations) — **all jobs passed** (database migrations incl. test:db + integration suites, unit/contract/policy, typecheck, lint/format, secret scan, build, visual regression, seeded-failure gate proofs). Local `pnpm test:db` on the merged 135-migration set also passed.
- **Deny/allow probes:** `scripts/test-db-migrations.mjs` directly asserts:
  - outsider/arbitrary account gets no order/errand dispatch context row under API login; unset context gets zero rows/false for context/helper calls;
  - request owner, order seller, OFFERED/ACCEPTED provider (incl. provider holding OFFERED errand assignment) get allowed context/helper reads;
  - non-winning provider and outsider `cancel_competing_dispatch_offers` raise `42501`; winning provider succeeds; unset context `42501`;
  - `hivorr_api_login` outsider and request owner without assignment cannot execute `expire_due_dispatch_offers` (`42501`); assignment-holder API caller cannot pass a future due time (0 rows), can expire its own due offer (1 row + hint), cannot expire another context (`42501`); `hivorr_worker_login` can expire scheduled offers using `p_due_at`;
  - outsider/null/foreign `reveal_due_order_ratings` and `reveal_due_errand_ratings` raise `42501`; participant reveal succeeds;
  - aggregate-refresh reveal functions' return shape excludes `rating`/`comment`; unset identity raises `42501`; outsider calling them receives 0 rows (participant-scoped, bounded);
  - outsider cannot read revealed order/errand ratings (including RLS read probes) or rating response rows; seller/order party and requester/rider participant flows pass.
- **Happy-path compatibility:** existing EP-04 integration suites (dispatch, assignment, delivery, ratings, errands lifecycle, messaging contexts, finance split) all passed against the new bindings.

### 3.1 Review remediation history

- **database-reviewer round 1 — FAIL:** **D-01 (BLOCKING, evidence defect)** expiry allow probe ran after `reset session authorization` with `session_user = postgres`, so the superuser/worker branch — not the intended provider-assignment branch — allowed a requester call; **D-02 (MEDIUM)** constrained-login probe coverage gaps; **D-03 (LOW)** API branch accepted caller-controlled future `p_due_at`; **P-01 (pre-existing HIGH observation)** revealed-ratings RLS allowed any authenticated `hivorr_api` session to read every `REVEALED` rating.
- **Remediation:** expiry probes now run under actual `hivorr_api_login` and `hivorr_worker_login` session authorization (outsider/owner 42501, API future ignored, API assignment-holder expiry, worker scheduled expiry); API expiry branch uses `now()` while only the worker branch uses `p_due_at`; constrained-login probes added for seller/provider/errand/outsider/unset/cancel cases; revealed-rating and response RLS tightened to participants with outsider deny probes.
- **database-reviewer re-review at `ac456b3` — PASS:** D-01, D-02, D-03 and P-01 resolved; no new blocking/high/medium.
- **security-auditor — PASS WITH CONDITIONS (later delta: PASS on F-01):** no blocking/critical/high/medium implementation defect; LOW F-02 (assignment-history boolean on `public_context_active_assignment`, intentional conflict semantics), F-03 (competing provider ids returned for audit/outbox), F-04/F-05 informational. F-01 (global aggregate refresh callable by any authenticated caller) identified as LOW/residual; addressed in delta `9710ac0` by participant-scoping and `limit 100`; re-confirmed resolved.
- **test-reviewer — PASS WITH CONDITIONS:** probes adequate and fail-before-capable; conditions were docs refresh to final SHA/CI/verdicts (done in this record), MEDIUM-01 founder disposition, optional LOW probe/mock strengthenings. Response outsider probes added after this review; delta confirmed.
- **code-reviewer — PASS WITH CONDITIONS:** no blocking/high implementation defect; conditions C-01/C-02 docs refresh/verdict record and F-01 disposition (F-01 resolved; docs refreshed here); LOWs L-02 order-party RLS (carried as MEDIUM-01), L-03 response outsider probes (now added), L-04 informational.
- **architecture-reviewer — PASS WITH CONDITIONS (after delta):** HIGH-01/F-01 resolved by participant-scoped bounded refresh; MEDIUM-01 (order-party vs rating-pair RLS) remains for founder disposition; MEDIUM-02 docs refresh in progress; MEDIUM-03 messaging participant derivation is coupled to dispatch-context visibility via `private.messaging_context_participants` and works for current participant flows (recorded dependency; future background messaging needs a dedicated owner-module interface); LOW notes recorded below.
- **Recorded non-blocking notes/limitations:**
  - **Order-party RLS breadth (MEDIUM-01 / code L-02 / architecture MEDIUM-01 / security L-02):** `market.order_ratings` and `order_rating_responses` `SELECT` RLS currently allow any order party (buyer/seller/rider) to read any `REVEALED` rating/response on that order, while the application detail path is pair-level (`rater`/`target`). This is strictly narrower than the prior policy but broader than pair isolation; requires founder product/security disposition (accept order-party visibility or scope a follow-up migration to pair-level; note `order_rating_summary` security_invoker view aggregates would need review if tightened).
  - **Messaging coupling (MEDIUM-03):** messaging definer participant derivation calls the bound dispatch-context functions; current participant flows work; future background/worker messaging would need a dedicated owner-module participant interface.
  - **Deploy sequencing (LOW-01):** old zero/one-arg logistics helper signatures are dropped; database migration and updated TypeScript callers should deploy together (all in-repo callers updated).
  - **Worker role invariant (LOW-02):** worker expiry branch (`session_user` in `hivorr_worker`) relies on `hivorr_api_login` never becoming a member of `hivorr_worker`; tested in role-membership probes.
  - **Cancel locking (F-04/LOW-04):** service transaction locks/advisory lock guard acceptance/cancel; `cancel_competing_dispatch_offers` itself does not row-lock the winning assignment (standalone defence-in-depth note).
  - **Idempotency note (F-05):** new functions use `create function`; runner-level forward-only/checksum model applies, consistent with existing migrations.
  - **Participant-scoped refresh:** a caller viewing a non-participant's rating summary will not trigger reveal of that account's other due ratings; the aggregate may lag until a participant triggers reveal (security/behavioural note, not a vulnerability).

## 4. Limitations / open items

- **Founder completion approval recorded 2026-12-29** (`let do it now`) and **MEDIUM-01 accepted** (order-party revealed-rating/response RLS visibility); `G4-004`–`G4-006` closed (see §7).
- `G4-007` remains pending founder ruling and is untouched; other G4 items unchanged.
- No staging/production deployment was performed; the normal staging deploy path will apply migrations when the PR is merged and the staging workflow runs (frontend/worker deployment ordering noted).
- No production/G4 approval; no EP-05 opening; EP-04 tally remains 24 Met / 0 Partial / 0 N/A / 0 Unmet.

## 5. Specialist review verdicts (logic revision `9710ac0` / comment `375a152`; merged final `bad5424`)

| Specialist | Verdict | Findings / conditions and disposition |
|---|---|---|
| `database-reviewer` | **PASS** | First round FAIL; D-01/D-02/D-03/P-01 remediated and re-reviewed PASS at `ac456b3`; no new blocking/high/medium. |
| `security-auditor` | **PASS WITH CONDITIONS** | F-01 resolved by participant-scoped bounded refresh (delta PASS); remaining conditions are founder disposition of MEDIUM-01 (order-party RLS) and completion approval; LOW F-02/F-03, informational F-04/F-05 only. |
| `test-reviewer` | **PASS WITH CONDITIONS** | Probes adequate; conditions: docs refresh/verdicts (done in record), founder disposition of MEDIUM-01, optional LOWs (some added). |
| `code-reviewer` | **PASS WITH CONDITIONS** | No blocking/high implementation defect; C-01/C-02 addressed by this refresh; L-01 resolved by refresh scoping; L-02 carried as MEDIUM-01; L-03 response outsider probes added; L-04 informational. |
| `architecture-reviewer` | **PASS WITH CONDITIONS** | HIGH-01/F-01 resolved; MEDIUM-01 founder disposition; MEDIUM-02 docs refresh (done); MEDIUM-03 and LOW notes recorded above. |

**Unresolved blocking/high or critical:** none. **Open founder decision:** MEDIUM-01 order-party revealed-rating RLS visibility (accept or direct pair-level follow-up) and explicit completion approval for `G4-004`–`G4-006`.

## 6. Founder completion request (approved 2026-12-29)

Requested: explicit founder written approval to (a) mark `G4-004`, `G4-005` and `G4-006` closed/resolved in the register and EP-04 evidence, and (b) accept MEDIUM-01 (order-party revealed-rating/response RLS breadth) as the documented boundary, or direct a pair-level RLS follow-up before closure. **Approved by founder written instruction `let do it now` on 2026-12-29 (see §7).** `G4-007` remains a separate founder ruling.


## 7. Founder completion confirmation (recorded 2026-12-29)

| Field | Value |
|---|---|
| **Authority** | `[FOUNDER]` — founder-only; agent recorded the instruction and did not self-approve |
| **Founder written instruction** | **`let do it now`** (2026-12-29) in response to the G4-004–G4-006 approval request |
| **Scope recorded** | (1) `G4-004`, `G4-005` and `G4-006` closed in the register (`CLOSED — VERIFIED`) and EP-04 evidence; (2) MEDIUM-01 accepted: order-party visibility of revealed order ratings/responses (buyer/seller/rider on the order) is the documented boundary; (3) PR #425 merged to staging through the normal PR path and staging deploy workflow |
| **Not authorised / unchanged** | No production/G4 approval; no production change; no EP-05 opening; no `G4-007` ruling (remains OPEN/separate); other G4 items unchanged; no secure/compliant/certified claim |
| **Recorded in** | `G4-004-006-DEFINER-BINDING-TASK.md` §14; `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` rows/change log v0.15; `G4-REMEDIATION-EXECUTION-BRIEF.md`; staging deploy `52465696593` on merged `02f1ab9…` applied the four migrations and health is ready |

**Effect:** `G4-004`, `G4-005` and `G4-006` are closed; MEDIUM-01 is an accepted residual boundary decision. EP-04 remains Closed through G5 with tally 24 Met / 0 Partial / 0 N/A / 0 Unmet; `G4-007` and other G4 items remain open.