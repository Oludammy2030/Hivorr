# G4-009 - Inherited EP-03 / EP-02 Residuals Triage

| Field | Value |
|---|---|
| **Register item** | `G4-009` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Date** | 2026-12-29 |
| **Prepared by** | AI implementation agent (read-only code/config triage) |
| **Status** | **TRIAGE PREPARED — no fixes implemented or authorised; `G4-009` remains OPEN/carried** |
| **Scope** | EP-03 `C18`/`C19`, `M-01`–`M-11`, `L-01`–`L-13`; EP-02 `H-01` test-depth residual, `M-02`, `M-03`, `EP-02-044`, `L-02`, provisional naira caps, unselected verification vendor |
| **Governing references** | `EP-03-062-REVIEW.md`; `EP-03-G5-CLOSURE.md` §1.1/§4; `EP-04-ENTRY-RECORD.md` §2.1; `EP-02-G5-CLOSURE.md` §4; `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |

> This triage does not close, fix, accept or waive any residual. It records current code/config evidence so the founder/architect can authorise scoped fixes or explicit residual acceptance before production/G4. No code, schema, test, contract or environment change was made by this task.

## 1. Already resolved or later addressed

| ID | Original residual | Current evidence | Proposed disposition |
|---|---|---|---|
| **EP-03 C18 / M-11** | Staging API runtime role had `BYPASSRLS` | `20261226000500_roles_create_constrained_logins.sql` creates constrained `hivorr_api_login`/`hivorr_worker_login` (`NOBYPASSRLS`); `G4-001` closed 2026-12-27 with staging probes (API 26/0, worker 18/0) | Record as resolved via `G4-001`; no separate G4-009 fix needed |
| **EP-03 M-06** | Client query cache survived sign-out/account switch | `clearSessionScopedQueries` in `src/app/session-context.tsx` clears non-session queries on identity change/sign-out; `tests/app-shell.test.tsx` regression; `EP-04-053` AR-05 remediated and shared-scope authorisation recorded | Confirm founder/register disposition as resolved |
| **EP-03 M-07** | Expired `EX-20` picomatch acceptance | `EP-UPD-001` closed `EX-20` obsolete 2026-12-26 (advisory withdrawn; ignore removed; `picomatch` 4.0.7 pin and `tests/ci-pipeline.test.ts` guard remain); `G4-010` verification recorded `EVIDENCE PENDING` | Resolve via `G4-010` founder confirmation; no open risk acceptance |
| **EP-03 L-09** | Notification retries rendered latest template version | `server/src/worker/notification-dispatcher.ts` renders pinned `notification.template_version`; `tests/notifications-dispatcher.test.ts` retry-after-version-bump coverage | Confirm as fixed in current code |
| **EP-03 L-10** | Scan worker did not verify uploaded bytes SHA-256 | `server/src/worker/evidence-scan-worker.ts` streams and verifies SHA-256/size; `tests/evidence-scan-worker.test.ts` mismatch/unverified-digest coverage | Confirm as fixed in current code |
| **EP-03 L-12** | Seeded-failure gate proof claim broader than subset | `G4-008` L-04 narrowed `scripts/test-ci-gates.mjs` header to documented scope; current `41` scoped proofs; `L-04` fixed in `G4-008` | Record as addressed via `G4-008`; no further action unless broader proofs are desired |
| **EP-03 C19** | Visual baseline/token confirmation without separate founder sign-off | Additive token/baseline approval remains a carried condition; `G4-013` covers visual refresh on eventual G4 candidate digest; no baseline image change without deliberate approved diff | Founder/architect confirmation + `G4-013` at G4 candidate digest |

## 2. EP-03 medium residuals still present

| ID | Residual | Current evidence (read-only) | Recommended next action |
|---|---|---|---|
| **M-01** | Auto-release worker starvation by persistently failing due milestones | `services.due_milestone_releases` selects due rows oldest-first with batch limit and no exclusion/backoff/cursor (`20261220001100_services_add_escrow_funding_release.sql:323-351`); `server/src/worker/services-release-worker.ts:50-87` retries failing rows every tick; `tests/services-release-worker.test.ts:61-101` has no >batchSize starvation test | **Fix** (worker backoff/exclusion + starvation test) |
| **M-02** | Release-time eligibility ignores suspended/closed account status | `profile.public_account_service_eligibility` (`20261220000600:38-67`) checks activity + verification only; `admin.govern_user` updates `identity.users.status` only (`20261114000400:81-100`); release check in `server/src/modules/services/fees.service.ts:222-247` | **Fix** (eligibility read model + governance alignment + deny tests) |
| **M-03** | API role can execute evidence/attachment scan functions | Scan claim/record/release definer functions remain granted to `hivorr_api` for services (`20261220000900:189-191,225-227`), messaging (`20261220001700:663-665,699-701`), profile (`20261129000100:184-185,214-215`) and logistics (`20261223000800:972-974,1008-1010`); probes assert API execute (`scripts/test-db-migrations.mjs:4514-4551,6321-6322`); newer `security.*` scan functions are worker-only | **Fix** (revoke API execute on scan functions, worker-only grants, probes) |
| **M-04** | Signed downloads omit attachment disposition/content type | Services `signedRead` (`server/src/modules/services/evidence.service.ts:239-242`), disputes `signedEvidenceRead` (`disputes.service.ts:647-650`) and profile verification read (`verification-evidence.service.ts:198-201`) still call `presignDownload({ key, expiresIn })` only; messaging and logistics pass `contentType`/`attachment` | **Fix** (return/sign metadata + tests) |
| **M-05** | "Check scan" treats signed read as CLEAN | `src/features/services/contracts/milestones-panel.tsx:161-171` sets local `CLEAN` on any successful read; server `evidence.service.ts:231-237` allows owner read while not CLEAN; submit gate still refuses (`milestones.service.ts:347-350`); no UI pending→clean test | **Fix** (refresh server scan state + UI test) |
| **M-08** | Escrow funding has no funding limit | Finance `limit_type` remains `deposit`, `withdrawal`, `payout`, `wallet_balance` (`20261118000100:498-503`); `server/src/modules/services/escrow.service.ts:240-322` checks capability/hold/balance only; no `escrow_funding` symbol | **Founder decision**: add an approved funding limit type/check or explicitly accept no-funding-limit position and correct record |
| **M-09** | Active financial hold labelled `KYC_REQUIRED` | `server/src/modules/services/fees.service.ts:409-415` returns `KYC_REQUIRED` when allowed with hold; `tests/services-fees-service.test.ts:457,467,510` codify it; no distinct hold reason | **Fix** (distinct hold reason code + contract/UI/tests) |
| **M-10** | Fee assessment point open policy question | Release stamps `new Date()` (`escrow.service.ts:708-712`); fee rate selected at release (`fees.service.ts:185-211`); engagement terms snapshot has no pinned fee rate (`engagements.service.ts:392-435`); no decision record found | **Founder decision**: confirm creation/funding/submission/release assessment point; pin rate if required + boundary tests |

## 3. EP-03 low residuals still present

| ID | Residual | Current evidence (read-only) | Recommended next action |
|---|---|---|---|
| **L-01** | Delivery evidence upload existence oracle | `server/src/modules/services/evidence.service.ts:128-142` initial engagement lookup by id only; missing = 404, existing foreign = 403; outsider test covers missing only (`tests/services-evidence-service.test.ts:190-192`) | **Fix** (participant-scoped lookup / uniform 404 + test) |
| **L-02** | Dispute omitted-milestone oracle | `server/src/modules/services/disputes.service.ts:230-249` counts milestones before participant check; foreign multi-milestone engagement returns 400 vs 404; omitted-id outsider tests absent | **Fix** (participant-scoped engagement lock first + tests) |
| **L-03** | Review-response message oracle | `reviews.service.ts:397-411,602-618` returns different 404 messages for missing review vs foreign engagement; tests assert only status (`tests/services-reviews-service.test.ts:875-905`) | **Fix** (uniform message/participant-filtered lookup + assertions) |
| **L-04** | Discovery candidate window crowded by non-public rows before 500 cap | `listing.service.ts:672-683` and `jobs.service.ts:456-463` filter free text only then `limit 500`; no status predicate/crowd-out test | **Fix** (SQL status filter before cap + regression test) |
| **L-05** | Published listing/portfolio edit not re-gated after verification loss | `listing.service.ts:359-380`, `portfolio.service.ts:262-301` update checks offer activity only; publish gate only in publish methods | **Fix** (publish capability on published edits or unpublish on loss + tests) |
| **L-06** | Security-definer helper invariants weaker than service layer | No later migration alters `record_earnings_entry`, `apply_dispute_escrow_transition`, `appointment_overlap_exists`, actor-parameter helpers (`schema-baseline.txt:5495,5711,5722`); `G4-007` covers only later market/errands/logistics/rating helpers | **Fix** (scoped database hardening + direct SQL deny probes) |
| **L-07** | `hivorr_readonly` has SELECT on all services tables incl. private evidence/earnings/disputes | Grants at `20261220000300:1516,1538`, `20261220001400:262`; no narrowing migration found | **Fix** (named views/projections + probe updates) |
| **L-08** | `platform.outbox_health()` definer search_path not empty | Defined `set search_path = platform, pg_temp` (`20261220001500:34-44,72`; `schema-baseline.txt:5580`); probes do not assert `proconfig` | **Fix** (pin empty search_path + migration-wide assertion) |
| **L-11** | Portfolio private-reference regex misses `messaging/...`/`services/disputes/...` | `server/src/modules/services/domain/portfolio.ts:56-60`; tests cover only two forms (`tests/services-portfolio-domain.test.ts:53-58`) | **Fix** (broaden pattern + regression cases) |
| **L-13** | Production mail falls back to capture adapter when mail config absent | `server/src/integrations/email/zeptomail.adapter.ts:72-79`; `config/configuration-contract.json:214`; no production guard found | **Fix / production config guard** (fail closed when mail required) and verify at G4 |

## 4. EP-02 carry-overs

| ID | Residual | Current evidence (read-only) | Recommended next action |
|---|---|---|---|
| **EP-02 M-02** | Per-process rate limiter | `server/src/common/rate-limiter.ts:20-26` in-memory `Map`; no shared store/Redis config; used across controllers | **Founder/architecture decision + fix** before multi-instance scale (shared store) |
| **EP-02 M-03** | Public Paystack webhook has no rate limit | `server/src/api/paystack-webhook.controller.ts:15-36` no limiter; `deposit-posting.service.ts:72-151` synchronous verify path | **Fix** (edge rule or shared limiter before public launch) |
| **EP-02-044** | Webhook raw-payload storage/async processing deviation | Still synchronous verify/post, no raw-payload table/queue (`deposit-posting.service.ts:72-151`); accepted at G5 with pre-public-launch condition | **Founder decision/fix** (implement durable replay/async or equivalent before public launch) |
| **EP-02 H-01 residual** | Real-pool two-session payout concurrency test depth | Regression/race proof scripts exist; no two-session real-pool `PayoutExecutionService` integration test found | **Fix** (real-pool concurrency integration test before production) |
| **EP-02 L-02** | Rejected payout leaves `REQUESTED` row with no cancel/expiry path | `payout-request.service.ts:455-458` inserts `REQUESTED`; no cancel/expire transition found | **Founder decision/fix** (add cancel/expiry or explicitly accept) |
| **Provisional naira caps** | Tier caps are provisional configuration pending counsel | `ARCHITECTURE.md:2487,2565-2569`; seeded in `20261123000700`/`20261123000800` | **Founder/counsel decision via G4-011** (not a code fix by itself) |
| **Verification vendor** | No third-party verification vendor selected | `ARCHITECTURE.md:2496` remains Founder/open; built control review queue only; no vendor adapter in `server/src` | **Founder decision via G4-011/G4-014** |

## 5. Recommended scoping waves

1. **Wave A - Small access-control/oracle fixes (high value, low risk):** `L-01`, `L-02`, `L-03`, `L-04`, `L-05`, `L-08`, `L-11`, `M-09`, plus focused tests.
2. **Wave B - Database privilege/definer hardening:** `M-03` (revoke API execute on scan claim/record/release functions), `M-02` (suspended/closed eligibility), `L-07` (readonly table grants to views), `L-06` (definer invariants/binding + SQL probes); review with `database-reviewer`/`security-auditor` under `G4-007` constraints.
3. **Wave C - Worker/evidence/production hardening:** `M-01` (starvation backoff/test), `M-04` (signed-read metadata), `M-05` (scan-state UI), `L-13` (fail-closed mail guard), `EP-02 M-03` (webhook limiter), `EP-02 H-01` (real-pool payout concurrency test).
4. **Founder-only policy decisions:** `M-08` funding limit position; `M-10` fee assessment point; `EP-02 M-02` shared rate limiter timing/store; `EP-02-044` pre-public-launch durable replay/async; `EP-02 L-02` payout cancel/expiry; EP-03 `C19` token/baseline confirmation + `G4-013`; provisional naira caps and verification vendor via `G4-011`/`G4-014`.

## 6. Non-claims

No residual listed here is marked fixed, accepted or closed by this triage; several items may be found already fixed by later work but still require founder/architect disposition in the register. No production/G4 approval; EP-05 not opened; EP-04 remains Closed through G5 with tally 24 Met / 0 Partial / 0 N/A / 0 Unmet.
