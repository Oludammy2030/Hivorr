# G4-009 Wave A - Inherited Residual Fixes Execution Record

| Field | Value |
|---|---|
| **Register item** | `G4-009` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Task** | `G4-009` Wave A - EP-03 L-01, L-02, L-03, L-04, L-05, L-08, L-11, M-09 (plus M-06 disposition evidence) |
| **Execution date** | 2026-12-29 |
| **Executed by** | AI implementation agent under founder written instruction **`execute G4-009 Wave A`** (2026-12-29) following `G4-009-WAVE-A-TASK.md` |
| **Current status** | **Wave A `CLOSED — VERIFIED` (2026-12-29)** - founder written instruction **`Accept/close G4-009 Wave A`** recorded 2026-12-29 accepts/closes Wave A items as verified; `G4-009` remains `OPEN` for remaining Wave B/C and founder policy decisions |
| **Implementation revision** | Branch `fix/g4-009-wave-a` from staging `1c9b3f6`; PR #465; commits `79bb916` (initial Wave A implementation), `8eb3dda` (lock-order remediation, UI/contract copy, tests and probe hardening), `df7b1f0` (execution record/register/task docs), `f1c93b8` (FINANCIAL_HOLD slice baseline/prior hash/evidence refresh); PR merged to staging as `2c7d415787802d525e7d103d86a4014c613477a8` |
| **Merge and staging deploy** | PR #465 merged to `staging` as `2c7d415787802d525e7d103d86a4014c613477a8`; merged-staging CI run `52609217136` passed (all jobs); Staging deployment gate run `52609217146` passed; Staging Fly deployment run `52609217349` succeeded; staging API `health/live` returned `status: ok` with `releaseSha=2c7d415787802d525e7d103d86a4014c613477a8` |
| **Specialist reviews** | First round: `code-reviewer` CHANGES REQUESTED (F-01 lock-order inversion), `security-auditor` CHANGES REQUESTED (same F-01), `test-reviewer` APPROVE WITH MINOR, `database-reviewer` APPROVE WITH MINOR. Second round on `8eb3dda`: `code-reviewer`, `security-auditor`, `test-reviewer` all APPROVE WITH MINOR; no blocking findings remain. |
| **Founder approval** | Founder execution instruction `execute G4-009 Wave A` (2026-12-29) followed by explicit acceptance/closure instruction **`Accept/close G4-009 Wave A`** (2026-12-29): Wave A items accepted/closed as `CLOSED — VERIFIED`; `G4-009` remains `OPEN` for remaining Wave B/C and founder policy decisions |

---

## 1. Item outcomes

| ID | Residual | Disposition | Implementation summary |
|---|---|---|---|
| **EP-03 L-01** | Non-participant engagement-existence oracle in delivery evidence upload | **Fixed** | `server/src/modules/services/evidence.service.ts` now participant-scopes the initial engagement lookup (`client_account_id = $2 or professional_account_id = $2`); missing and existing-foreign both return 404 `"The engagement was not found."`; participant client still receives 403 `"Only the engagement professional..."`. Added existing-foreign outsider test in `tests/services-evidence-service.test.ts`. |
| **EP-03 L-02** | Dispute omitted-milestone existence/count oracle | **Fixed** | `server/src/modules/services/disputes.service.ts` uses a non-locking participant-scoped precheck before milestone selection and locks; non-participants get 404 without any milestone query or lock. Advisory lock remains before engagement/milestone `FOR UPDATE` (matching release paths; initial lock inversion found in review and fixed in `8eb3dda`). Added foreign omitted-milestone test asserting 404, no milestone query, participant SQL presence, and advisory-before-engagement lock order. |
| **EP-03 L-03** | Review-response existence message oracle | **Fixed** | `server/src/modules/services/reviews.service.ts` returns uniform 404 `"The review was not found."` for missing and non-participant/foreign reviews via participant-scoped engagement lookup; reviewer-as-participant 403 unchanged. Test asserts message equality and participant predicate. |
| **EP-03 L-04** | Discovery candidate window loads non-public rows before 500 cap | **Fixed** | Candidate SQL in `listing.service.ts` filters `l.status = 'PUBLISHED'` and `jobs.service.ts` filters `j.status = 'OPEN'` before `limit 500`; comments updated. Unit tests assert status predicate precedes the limit; no real-PostgreSQL >500-row crowd-out test was added (documented limitation below). |
| **EP-03 L-05** | Published listing/portfolio edit not re-gated after verification loss | **Fixed** | `listing.service.ts` and `portfolio.service.ts` require existing `services.service.publish` capability when editing a `PUBLISHED` item; draft editing unchanged; pause/unpublish/archive remain available. Added negative denied tests and positive published listing edit test. |
| **EP-03 L-08** | `platform.outbox_health()` definer `search_path` not empty | **Fixed** | Forward-only migration `supabase/migrations/20261229001100_platform_alter_outbox_health_search_path.sql` replaces the helper with `set search_path = ''`, identical signature/body semantics and preserved PUBLIC-revoked grants (`hivorr_worker`, `hivorr_readonly`). `supabase/schema-baseline.txt` updated (`search_path=""`). DB probes assert exact empty `search_path`, PUBLIC/readonly execute posture, and that every `services` security-definer function pins `search_path`. |
| **EP-03 L-11** | Portfolio private-reference regex misses `messaging/...` and `services/disputes/...` | **Fixed** | `server/src/modules/services/domain/portfolio.ts` patterns now cover `messaging/<uuid>/` and `services/disputes/`; regression cases added in `tests/services-portfolio-domain.test.ts`. Other private prefixes (`logistics/`, `commerce/disputes/`) remain optional follow-up (see limitations). |
| **EP-03 M-09** | Active financial hold labelled `KYC_REQUIRED` | **Fixed** | `server/src/modules/services/fees.service.ts` returns distinct `FINANCIAL_HOLD` when the capability decision is allowed but a financial hold is active; genuine KYC denial still returns `KYC_REQUIRED`. `src/features/services/professional/earnings-screen.tsx` renders explicit "Account financial hold" copy and "Reason: Financial hold" without a `/verification` link. Unit, contract and real-PostgreSQL integration tests updated/added. |
| **EP-03 M-06** | Query cache survives sign-out/account switch | **Disposition evidence only** | Already code-addressed via `EP-04-053` AR-05 (`clearSessionScopedQueries`; `src/app/session-context.tsx`; ratified shared-scope authorisation); no Wave A code change. Request founder/register disposition to record as resolved. |

## 2. Changes

- `server/src/modules/services/evidence.service.ts`, `disputes.service.ts`, `reviews.service.ts`, `listing.service.ts`, `jobs.service.ts`, `portfolio.service.ts`, `domain/portfolio.ts`, `fees.service.ts`.
- `src/features/services/professional/earnings-screen.tsx`.
- `supabase/migrations/20261229001100_platform_alter_outbox_health_search_path.sql`; `supabase/schema-baseline.txt`; `scripts/test-db-migrations.mjs` probes.
- Tests: `tests/services-evidence-service.test.ts`, `tests/services-disputes-service.test.ts`, `tests/services-reviews-service.test.ts`, `tests/services-listing-service.test.ts`, `tests/services-jobs-service.test.ts`, `tests/services-portfolio-service.test.ts`, `tests/services-portfolio-domain.test.ts`, `tests/services-fees-service.test.ts`, `tests/services-escrow-integration.test.ts`, `tests/ep03-contracts.test.ts`, `tests/professional-screens.test.tsx`.
- No money-movement logic change; no production/G4/EP-05 action.

## 3. Verification evidence (local)

- `pnpm vitest run tests/services-evidence-service.test.ts tests/services-disputes-service.test.ts tests/services-reviews-service.test.ts tests/services-listing-service.test.ts tests/services-jobs-service.test.ts tests/services-portfolio-service.test.ts tests/services-portfolio-domain.test.ts tests/services-fees-service.test.ts tests/professional-screens.test.tsx tests/ep03-contracts.test.ts`: **10 files / 146 tests passed**.
- Real PostgreSQL `tests/services-escrow-integration.test.ts`: **13/13 passed**.
- `pnpm test:db` (local PostgreSQL 17 container): **passed** on 138 migrations including new migration and new outbox/search_path probes.
- `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations` (138 migrations: 127 strict + 11 legacy), `pnpm docs:check`, `pnpm security:secrets`, `pnpm format:check` passed.
- Schema baseline regenerated via `pnpm db:snapshot` against freshly migrated `hivorr_g4_wave_a` database; only `platform.outbox_health` `search_path` line changed.
- Visual regression: intentional FINANCIAL_HOLD copy change updated one prior-screen slice baseline PNG (`pro-earnings-tier0-1280.png`); `prior-sha256.json` hash and prior/baseline aggregates refreshed (`priorAggregateSha256` `71d8b4c2...`, `baselineAggregateSha256` `52878c8e...`); `pnpm visual:identity` passed 237/237 byte-identical after refresh; `tests/visual-baseline.test.ts` passed.

## 4. Specialist review and remediation

- Initial reviews found **F-01 concurrency defect** in `openDispute`: moving engagement `FOR UPDATE` ahead of the `services-release:<milestoneId>` advisory lock inverted lock order versus release paths. Fixed in `8eb3dda` by restoring participant-scoped non-locking precheck, then milestone selection, then advisory lock, then engagement/milestone `FOR UPDATE` with full re-validation. Code and security re-reviews confirmed fixed with no oracle regression.
- Other review notes addressed in `8eb3dda`: FINANCIAL_HOLD UI/contract copy without verification link; positive published listing edit test; discovery comments; outbox_health PUBLIC/readonly execute probe; migration comment precision.
- **Recorded non-blocking limitations/follow-ups:** L-04 has SQL-shape unit assertions, not a real-Postgres >500-row crowd-out test; L-08 broad probe covers `services` definers plus specific `platform.outbox_health` (legacy identity/platform definer search_path values outside Wave A scope); L-11 other private prefixes (`logistics/<uuid>/`, `commerce/disputes/`) remain optional follow-up; M-09 hold copy is local to professional earnings screen rather than shared denial catalogue; remaining Wave B/C and founder policy items remain in `G4-009-INHERITED-RESIDUAL-TRIAGE.md`.

## 5. CI / staging / closure status

- PR-head CI run `52608254215` on `f1c93b8` passed all jobs (including database migrations with the new migration/probes and visual regression after the one-PNG baseline/prior-hash refresh).
- PR #465 merged to `staging` as `2c7d415787802d525e7d103d86a4014c613477a8`; merged-staging CI run `52609217136` all jobs passed; Staging deployment gate `52609217146` passed; Staging Fly deployment `52609217349` succeeded; staging API `health/live` returned `status: ok` with `releaseSha=2c7d415787802d525e7d103d86a4014c613477a8`.
- **Founder written instruction `Accept/close G4-009 Wave A` (2026-12-29):** Wave A items (`L-01`, `L-02`, `L-03`, `L-04`, `L-05`, `L-08`, `L-11`, `M-09`; `M-06` disposition) accepted as **`CLOSED — VERIFIED`**; `G4-009` remains `OPEN` for remaining Wave B/C and founder policy decisions tracked in `G4-009-INHERITED-RESIDUAL-TRIAGE.md`. No production/G4 approval; EP-05 not opened; EP-04 tally remains 24 Met / 0 Partial / 0 N/A / 0 Unmet.
