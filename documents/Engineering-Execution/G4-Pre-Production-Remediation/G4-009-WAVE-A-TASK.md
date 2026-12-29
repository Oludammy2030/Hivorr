# G4-009 Wave A — Inherited Residual Fixes Scoping Task

| Field | Value |
|---|---|
| **Register item** | `G4-009` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Task** | `G4-009` Wave A — small access-control/oracle, discovery and account-eligibility residual fixes |
| **Status** | **EXECUTED and Wave A `CLOSED — VERIFIED`** under founder instructions `execute G4-009 Wave A` and `Accept/close G4-009 Wave A` (2026-12-29); implementation `79bb916`/`8eb3dda` (PR #465 merged `2c7d415...`); reviews complete APPROVE WITH MINOR; `G4-009` remains `OPEN` for remaining waves/decisions; see `G4-009-WAVE-A-EXECUTION.md` |
| **Date** | 2026-12-29 |
| **Prepared by** | AI implementation agent from `G4-009-INHERITED-RESIDUAL-TRIAGE.md` read-only triage |
| **Governing references** | `EP-03-062-REVIEW.md`; `EP-03-G5-CLOSURE.md` §1.1/§4; `G4-009-INHERITED-RESIDUAL-TRIAGE.md`; `documents/Context/AGENTS.md`; applicable security/quality standards |

> This document scoped the first fix wave. Founder written instruction **`execute G4-009 Wave A`** (2026-12-29) authorised implementation; see `G4-009-WAVE-A-EXECUTION.md` for implementation, review and verification evidence. It does not close or accept any remaining G4-009 item.

## 1. Proposed scope (Wave A)

| ID | Residual to fix | Current evidence | Proposed change |
|---|---|---|---|
| **EP-03 L-01** | Non-participant engagement-existence oracle in delivery evidence upload | `server/src/modules/services/evidence.service.ts:128-142` loads engagement by id before participant check; missing returns 404, existing foreign returns 403 | Scope the initial engagement lookup to the caller/participant (or return uniform not-found for non-participants); add existing-foreign-engagement outsider test in `tests/services-evidence-service.test.ts` |
| **EP-03 L-02** | Non-participant engagement/milestone oracle in `openDispute` when `milestoneId` omitted | `server/src/modules/services/disputes.service.ts:230-249` counts milestones before participant check; foreign multi-milestone engagement returns 400 vs 404 | Participant-scope the engagement lookup/lock before milestone selection; add omitted-milestone outsider tests (foreign + missing + participant) |
| **EP-03 L-03** | Review-response existence message oracle | `server/src/modules/services/reviews.service.ts:397-411,602-618` returns different 404 messages for missing review vs foreign engagement | Use a uniform not-found message and/or participant-filtered lookup; assert message/status and participant-only success in `tests/services-reviews-service.test.ts` |
| **EP-03 L-04** | Discovery candidate window loads non-public listings/jobs before 500-row cap | `listing.service.ts:672-683`, `jobs.service.ts:456-463` filter free text only then `limit 500` | Filter public/active status in SQL before cap; add >500-row crowd-out regression tests in services listing/jobs tests |
| **EP-03 L-05** | Published listing/portfolio edits not re-gated after verification loss | `listing.service.ts:359-380`, `portfolio.service.ts:262-301` update checks offer activity only; publish gate only on transition | Require publish capability for published edits or unpublish/deny on verification loss; add update-after-loss tests for both services |
| **EP-03 L-08** | `platform.outbox_health()` definer `search_path` not empty | `20261220001500_services_add_appointment_scheduling.sql:34-44,72` uses `set search_path = platform, pg_temp`; baseline `schema-baseline.txt:5580`; probes lack `proconfig` assertion | Forward-only migration replacing function with `set search_path = ''` and schema-qualified body; regenerate schema baseline; add migration-wide definer `search_path` assertion/probe in `scripts/test-db-migrations.mjs` |
| **EP-03 L-11** | Portfolio private-reference regex misses `messaging/...` and `services/disputes/...` | `server/src/modules/services/domain/portfolio.ts:56-60`; tests cover two forms only | Broaden `PRIVATE_REFERENCE_PATTERNS` and add regression cases in `tests/services-portfolio-domain.test.ts` |
| **EP-03 M-06** | Query cache across sign-out/account switch | Already code-addressed via `EP-04-053` AR-05 (`clearSessionScopedQueries`; `src/app/session-context.tsx`; `tests/app-shell.test.tsx`; shared-scope authorisation ratified) | No code change proposed; request founder/register disposition to record as resolved under G4-009 (verify no other feature query-key gap is in scope) |
| **EP-03 M-09** | Active financial hold labelled `KYC_REQUIRED` | `server/src/modules/services/fees.service.ts:409-415`; tests `services-fees-service.test.ts:457,467,510` codify it | Add distinct withdrawal-eligibility hold reason code (shared `services.ts` contract + API/UI/tests) and return it when `decision.allowed && holdActive`; preserve `KYC_REQUIRED` for actual KYC denial |

## 2. Explicitly out of scope for Wave A

- EP-03 `M-01`, `M-02`, `M-03`, `M-04`, `M-05`, `M-08`, `M-10`.
- EP-03 `L-06`, `L-07`, `L-09`, `L-10`, `L-12`, `L-13` (L-09/L-10 verified fixed; L-12 addressed by G4-008; L-06/L-07 are Wave B; M-01/M-04/M-05/L-13 are Wave C).
- EP-02 carry-overs (`M-02`, `M-03`, `EP-02-044`, `H-01` test depth, `L-02`, naira caps/vendor).
- Any schema migration other than the narrow L-08 function replacement; no money movement, ledger, payout, fee or production/G4/EP-05 change.

## 3. Planned verification / review

- Unit/API/real-PostgreSQL tests for each changed service and probe; targeted runs plus `pnpm test:db` for L-08 and `pnpm lint:boundaries`, migration lint, schema baseline check.
- New/changed migration only L-08: forward-only, minimal, pinned `search_path = ''`, no grant broadening; `database-reviewer` review plus `test-reviewer`/`code-reviewer`/`security-auditor` as applicable. No production/staging secrets or data.
- Update `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` G4-009 status only to `EVIDENCE PENDING` on completion of implemented items; explicit founder closure/acceptance remains required.
- No production/G4 approval; EP-05 not opened; EP-04 tally unchanged 24 Met / 0 Partial / 0 N/A / 0 Unmet.

## 4. Authorisation and execution

Founder written instruction **`execute G4-009 Wave A`** was recorded 2026-12-29; implementation is recorded in `G4-009-WAVE-A-EXECUTION.md`. `G4-009` remains `OPEN`/carried for the remaining Wave B/C items and founder policy decisions.
