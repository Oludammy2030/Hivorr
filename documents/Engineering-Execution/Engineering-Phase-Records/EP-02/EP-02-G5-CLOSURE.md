# G5 Phase Closure Record — EP-02

| Field | Value |
|---|---|
| **Document ID** | `EP-02-073` |
| **Phase** | `EP-02` — Trust, Identity & Financial Integrity Engine |
| **Class** | `[FOUNDER]` |
| **Status** | **`Prepared — founder G5 signature pending`** — unsigned draft for the founder's G5 decision. EP-02 is **not closed** and `C24` remains **UNMET** unless and until the founder signs; the founder may instead record a documented decision to hold. |
| **Phase outcome** | **`Pending founder G5 decision`** — not `Closed`. On signature this record becomes the closure record for the staging digest in §3; the founder may instead record a documented hold in §6. |
| **Date prepared** | 2026-12-20 |
| **Date signed** | — (not signed) |
| **Prepared by** | AI implementation agent (drafting only) |
| **Closure authority** | Founder, on the architect's recommendation (`EES` §7.1) |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-02 — Trust, Identity & Financial Integrity Engine.md` |
| **Evidence index** | `documents/Task-Implementation/EP-02/EP-02-EVIDENCE-INDEX.md` |
| **Review record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-072-REVIEW.md` |
| **Staging digest** | `fd90732a9ec43e07e6395b77a47dd0efb2595e94` — current staging on 2026-12-20; `/v1/health/ready` `ready` with `configuration: ok` and `database: ok`; fresh `pnpm e2e:exit-gate` run at `2026-12-20T09:49:56.894Z` passed 12 `PASS` lines, 6/6 lanes and `database: ok` (§3) |

> **What this record is.** It consolidates the EP-02 evidence pack, the 24 completion criteria,
> the security and quality review outcome, the residual risks and partial scope, and the entry
> conditions EP-03 inherits, for the founder's G5 decision. It approves nothing, signs nothing on
> the founder's behalf and does not open EP-03. **In draft it records 22 met, 0 partial, 1 not
> applicable (`C14` — VFD retired) and 1 unmet (`C24` — closure signature).**

---

## 1. Closure decision

**Decision: PENDING — founder G5 signature required.**

**Recommendation presented to the founder:** close EP-02 through G5 on the evidenced terms in
§1–§7, including the residual risks, recorded deviations and partial work-package scope in §4. The
agent cannot make that decision and does not treat this draft as a closure.

The basis on which the founder is asked to decide is:

1. **Twenty-two of the 24 criteria are met** — `C1`–`C13` and `C15`–`C23` — each with an inspectable
   artefact recorded in `EP-02-EVIDENCE-INDEX.md` and summarised in §2.
2. **`C14` is Not applicable — VFD retired, not "Met".** By the founder decision of 2026-12-20
   ("we are not using vfd service again"), VFD is retired and Paystack is the sole active payment
   provider. No VFD certification exists and none is claimed; `EP-02-045` never produced one and its
   historical VFD scope is not applicable. The decision is recorded in `EP-02-ENTRY-RECORD.md`
   decision 16 and §4B.5, and in `execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md`.
3. **`C24` remains UNMET in this draft.** `EP-02-073` is prepared but not completed. No founder G5
   signature has been recorded for EP-02; the founder's earlier phase instructions (for example the
   2026-12-20 VFD retirement, the 2026-12-20 inline-viewer deviation and the 2026-12-16 payer-name
   ruling) are decisions within the phase and are not a G5 signature.
4. **No unmitigated critical or high finding remains.** `EP-02-072` found no critical finding,
   mitigated `H-01` (concurrent payout overdraw) and `M-01` (missing wallet-write rate limits), and
   recorded the remaining medium/low residues and deviations in §4. The reviewer is not independent
   (`D-072-01`) and this record does not present the review as a second opinion.
5. **The staging evidence is current and inspectable.** The fresh exit-gate run on staging digest
   `fd90732a9ec43e07e6395b77a47dd0efb2595e94` passed 12 `PASS` lines and submitted all six lanes
   with clean scanned documents; the earlier `00b4383` run and six real founder portal approvals
   establish `C16`; the VFD retirement and verification-detail follow-ups were separately deployed
   and verified on staging (§3). The `main` branch and production were not changed by this
   preparation; production is not promoted by this record.
6. **Five work packages remain `IN PROGRESS` on partial scope and `EP-02-045` is `PENDING` as not
   applicable after VFD retirement.** Their deferred scope is disclosed in §4.3; this record does
   not convert them to `COMPLETED`. A G5 signature closes the phase on the disclosed basis or
   records a hold; it does not complete those tasks.
7. **Signing closes EP-02 on staging evidence only.** It does not approve production, does not
   satisfy G4, and does not open EP-03. EP-03 remains subject to its own entry gate and the
   conditions it inherits in §5.

---

## 2. Completion criteria

| # | Criterion | State | Evidence |
|---|---|---|---|
| C1 | Entry gate satisfied | **Met** | `EP-02-ENTRY-RECORD.md` and `execution-records/EP-02-001.md` — EP-01 G5 signed 2026-11-15; partial start and decision register recorded; later founder rulings recorded (decision 7 on 2026-12-16; decision 16 on VFD retirement 2026-12-20) |
| C2 | Six lanes implemented | **Met** | `tests/ep02-contracts.test.ts` ("owns the six independent lanes and the approved states"); `tests/verification-lane-domain.test.ts` ("allows every approved pair and refuses the rest"); `scripts/test-db-migrations.mjs` transition-matrix probe (49 state pairs) |
| C3 | Lane independence proven | **Met** | Per-account/lane partial unique index in `20261127000100_profile_add_verification_lanes.sql`; `scripts/test-db-migrations.mjs` table-driven cross-lane probe: for each of six lanes and approve/reject outcomes, deciding lane X moves only X and writes one decision row (12 cases, PostgreSQL 17 **OK**, 2026-12-16) |
| C4 | One active submission enforced | **Met** | `scripts/test-db-migrations.mjs` probes "one active submission per lane is enforced" (`23505`) and "a rejected attempt frees the lane for resubmission"; the partial unique index itself |
| C5 | Decisions immutable | **Met** | `scripts/test-db-migrations.mjs` probes "verification decisions are append-only" (`update` refused) and the `verification_decisions: ["SELECT"]` grant; `tests/audit-trace-integration.test.ts` append-only audit checks |
| C6 | Evidence private | **Met** | `tests/verification-evidence-service.test.ts` (signed read audits the grant, another account's evidence is not revealed, bad digest/size/media and the 21st file refused); `tests/storage-r2.test.ts`; live upload → scan → submit recorded in `EP-02-012`/`EP-02-013` |
| C7 | KYC gating proven | **Met** | `tests/tier-gates-integration.test.ts` (`tier_0` deposit refused, over-cap deposit blocked with KYC-upgrade hold and audit row, within-cap deposit blocked while held, withdrawal caps, direct tier write/account update refused); `tests/finance-limits.test.ts`; `tests/wallet-tier-zero.test.tsx`; exit gate asserts both `tier_0` deny branches on staging |
| C8 | Ledger balances | **Met** | `tests/ledger-engine.test.ts` property test ("every generated balanced entry is accepted and nets to zero"), reversal inversion, decimal round-trip and unbalanced/mixed-currency refusal; deferred balance invariant in the finance schema |
| C9 | Ledger append-only | **Met** | `scripts/test-db-migrations.mjs` probes "postings are append-only" and "journal entries are append-only"; `tests/ledger-service.test.ts` reversal path |
| C10 | Idempotency proven | **Met** | `tests/ledger-idempotency.test.ts` (account-scoped key, normalised formatting/posting order); `tests/idempotency.test.ts`; `tests/finance-payout-request.test.ts` ("replays the same idempotency key without a second request"); provider-reference replay in `EP-02-052`/`EP-02-034` |
| C11 | Provider-agnostic | **Met** | `tests/payment-provider.test.ts` ("keeps VFD out of the domain and ledger") and `tests/support/payment-provider-contract.ts`; Paystack adapters implement the same port; `tests/module-boundaries.test.ts`; VFD is retired and no VFD type enters the domain or ledger |
| C12 | Payer match proven | **Met** | Founder decision 7 ruled 2026-12-16 (`EP-02-ENTRY-RECORD.md` §3 row 7 and §4B.4). Implementation: `server/src/modules/finance/payer-name-match.ts`; `tests/payer-name-match.test.ts`; `tests/finance-deposit-posting.test.ts` (allow/deny audit, stored reason, failed replay, missing sender); `tests/paystack-collections.test.ts` (no email fallback); `scripts/test-db-migrations.mjs` schema/grants/queue/idempotency probes; `execution-records/EP-02-051.md`. Proven 2026-12-18 and promoted to `main` in PR #263 (`730f1ab`) on 2026-12-19 |
| C13 | Payout gate proven twice | **Met** | Service: `tests/finance-payout-request.test.ts` (below-tier, unbound, unverified, held, over-balance, denied limit) and `tests/finance-payout-account.test.ts` (name mismatch, cap, encryption). RLS: `scripts/test-db-migrations.mjs` probes for eligible, disabled, unbound, mismatched, `tier_0` and held destinations |
| C14 | VFD certified | **Not applicable — VFD retired** | No certification exists or will be sought. Founder decision 2026-12-20 ("we are not using vfd service again"), recorded in `EP-02-ENTRY-RECORD.md` decision 16 and §4B.5 and `execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md`; Paystack is the sole active provider. This is **not** "Met" |
| C15 | Reconciliation proven | **Met** | `tests/finance-reconciliation.test.ts` (clean run, seeded mismatch with both amounts/difference, provider-only, ledger-only, duplicate reference, status/direction disagreement, unreadable amount, owner attribution, completion race); live staging runs `01a26f0c-…` (211.0000 provider vs 100.0000 ledger), `01a26f0e-…` (211/211), `01a26f33-…` (261/261) in `execution-records/EP-02-055.md` |
| C16 | Control review proven | **Met** | Dual control/no self-approval: `tests/approvals.test.ts`, `tests/admin-authorization.test.ts`, `tests/control-p0-matrix.test.ts`, `tests/verification.test.ts`. Real portal review on staging `00b4383` (2026-12-20): PR #275 (`dfe0712`) fixed the blocking `SUBMITTED -> UNDER_REVIEW` claim in `admin.record_verification_decision` (`20261220000100`); `admin@hivorr.com` signed in at `control-staging.hivorr.com` through Cloudflare Access + TOTP and approved six fresh cases across all lanes. Staging verification confirmed six `approved`/`DECIDED` reviews, six `APPROVED` submissions and lane cases with `frozen_at`, six `UNDER_REVIEW -> APPROVED` decisions with one evidence ID each, tier `tier_0 -> tier_1` on the `kyc` approval and six `verification.approved` audit rows (`EP-02-070` §5e). Reject/request-information paths are proven by tests and PostgreSQL 17 probes, not a second live portal run |
| C17 | Taxonomy admin-configurable | **Met** | `tests/taxonomy-domain.test.ts` (hierarchy, cycles, cross-taxonomy, attributes); `tests/taxonomy-admin-contract.test.ts` (version-safe updates, enum values); `tests/taxonomy-read-contract.test.ts`; database probes add profession/product nodes and typed attributes and reject duplicate, orphan, cross-level and misplaced nodes; audit catalogue covers admin actions; nodes are rows so a new vertical needs no deploy |
| C18 | Audit complete | **Met** | `tests/audit-coverage.test.ts` (no undeclared action emitted, no declared action without an emit site, each action declared once, shape and capability checks); `tests/audit-enforcement.test.ts`; `tests/audit-trace-integration.test.ts` (declared EP-02 action catalogue and correlation trace); financial and verification mutations emit audit in the same transaction |
| C19 | Visual identity preserved | **Met** | `visual/slice-baseline/` (9 PNGs + manifest) compared by `scripts/slice-e2e.mjs` and `scripts/visual-diff.mjs` at `--threshold 0 --pixel-tolerance 2`; `scripts/slice-screen-parity.mjs` proves sign-in parity with the prototype; two captures on 2026-12-15 were bit-identical and matched the baseline; CI visual regression gate blocking |
| C20 | No marketplace flow | **Met** | `tests/openapi-route-coverage.test.ts` (every controller route documented and nothing else); `tests/module-boundaries.test.ts` (ten modules, activity modules without code, finance tables only in approved migrations); `tests/bundle-targets.test.ts`; `tests/backend-target.test.ts` |
| C21 | Staging E2E green | **Met** | Fresh `pnpm e2e:exit-gate` against deployed staging `fd90732a9ec43e07e6395b77a47dd0efb2595e94` at `2026-12-20T09:49:56.894Z`: 12 `PASS` lines, 6/6 lanes submitted with clean documents, `database: ok`, digest read from `/v1/health/ready`. Earlier green runs: `f6d133a` (2026-12-16), `e9df5b3`, `b670959` and `00b4383` (2026-12-20). Gate `NOTE`s are recorded in §3; the deposit path itself is proven end to end in `EP-02-070` §5b |
| C22 | Quality gates honest | **Met** | CI run `49430967977`: install, typecheck, lint/format, unit/contract/policy, database migrations, OpenAPI diff, secret/dependency scan, seeded-failure gate proofs, build and visual regression all pass; `pnpm test:gates` **27/27** seeded-failure proofs, including the visual gate at its wired tolerance; later PR/CI and staging runs for review detail, inline view and VFD retirement are green (§3) |
| C23 | Review complete | **Met** | `EP-02-072-REVIEW.md` (method, checklist, findings by severity, deviations, residual risks, no unmitigated critical/high finding) and `execution-records/EP-02-072.md`; `H-01` and `M-01` mitigated with tests and race proof; reviewer non-independence recorded as `D-072-01` |
| C24 | Closure signed | **UNMET** | No founder G5 signature exists. `EP-02-073` is prepared unsigned in this record; `execution-records/EP-02-073.md`; the task is `REQUIRES_REVIEW`, not `COMPLETED` |

**Result of this draft:** **22 met, 0 partial, 1 not applicable (`C14` — VFD retired), 1 unmet (`C24`
— closure signature).** EP-02 is **not closed**. On founder signature, `C24` becomes met and the
phase outcome becomes `Closed` only through a separate verified record update; a documented
decision to hold leaves `C24` unmet and records the hold in §6.

---

## 3. Evidence and staging verification

### 3.1 Current staging digest and fresh exit gate

No production environment was touched and no secret, token or production personal data was used.

| Item | Observed evidence |
|---|---|
| Staging release | `GET https://staging.hivorr.com/api/v1/health/ready` at `2026-12-20T09:51:43.578Z` returned `service: hivorr-api`, `environment: staging`, `releaseSha: fd90732a9ec43e07e6395b77a47dd0efb2595e94`, `status: ready`, `checks.configuration: ok`, `checks.database: ok` |
| Fresh exit gate | `pnpm e2e:exit-gate` ran once against deployed staging `fd90732` and finished **OK**: 12 `PASS` lines — registration, sign-in, activity activation, `tier_0` wallet lock explanation, `tier_0` withdrawal refusal (`VALIDATION_FAILED`), six lane submissions with clean scanned documents (`identity`, `kyc`, `trade`, `seller`, `logistics`, `business`) and all six lanes submitted (6/6). `artifacts/e2e/exit-gate-digest.json` records `releaseSha: fd90732a9ec43e07e6395b77a47dd0efb2595e94`, `environment: staging`, `database: ok`, `submitted: 6`, account `e2e-exit-1797759898699@example.test`, `ranAt: 2026-12-20T09:49:56.894Z` |
| Gate `NOTE`s (not failures) | (1) `PAYSTACK_SECRET_KEY_TEST` is founder-held and not in CI, so the gate's own deposit sub-check is a `NOTE`; the deposit path itself is proven end to end on staging in `EP-02-070` §5b (2026-12-13). (2) The control-review decision needs a bootstrapped MFA-enrolled reviewer; the actual six-lane review was performed in the founder portal on `00b4383` and verified (`C16`, `EP-02-070` §5e). (3) The script still prints the earlier `VFD certification is parked by the founder decision of 30 November 2026` wording; the operative decision is **VFD retired, 2026-12-20**, and no VFD certification exists or is required |
| What this run proves | The deployed slice on the current staging digest registers, signs in, activates an activity, denies `tier_0` financially, uploads a real PDF per lane, waits for a real CLEAN malware scan, and submits all six lanes. It does not re-run the founder's MFA portal review or the manual deposit-delivery leg, which are separately evidenced below |

### 3.2 What was deployed and verified after the `00b4383` gate

The `00b4383` run remains the evidence base for `C16` (six fresh review cases + six real portal
approvals). Later changes were deployed and verified separately; they are not claimed as part of
the `00b4383` gate run:

| Change | Verification |
|---|---|
| Verification review detail and audited clean-evidence signed read (founder-requested follow-up, not an EP-02 criterion) | PR #279, implementation `8abc749` → staging `46813f7`; PR CI run `50594644640` green; staging runs `50594909966`/`50594910076`/`50594910018`/`50594910011` green; health ready at `2026-12-20T07:13:44.245Z`; local PostgreSQL 17 suite OK; read-only staging DB probe confirmed migration, three security-definer functions, execute grants, clean resolver and outsider `42501`; live control-portal click-through **not performed by the agent** |
| Inline document preview and visible detail fix (not an EP-02 criterion) | PR #283, implementation `80f7a71` → staging `65bec6d`; PR CI run `50598068328` green; staging runs `50598362820`/`50598362747`/`50598362725`/`50598362718` green; health ready at `2026-12-20T07:53:06.555Z`; deployed control asset `/assets/index-DrVWi7fU.js` has `Applicant details`/`Document preview`/`View document` and no `Download document`; deployed CSP allows only private R2 origin for `frame-src`/`img-src` previews while keeping `object-src 'none'`; local Playwright synthetic harness verified click-to-visible detail and auto preview; real browser PDF rendering through deployed CSP and live founder click-through **not claimed** |
| VFD retirement (founder decision 2026-12-20; `C14` Not applicable) | PR #287, implementation `e18b414` → staging `9b1c8a7`; PR CI run `50605535739` green; staging runs `50607224094`/`50607224016`/`50607224050`/`50607224012` green; health ready at `2026-12-20T09:27:52.217Z`; read-only staging DB check `active_provider=paystack`, `active_mode=test`; deployed control asset `/assets/index-Dc92VwOP.js` contains `VFD is retired`/`Switch Paystack mode` and no `VFD (paused)`/`Switch provider`; API refuses VFD selection (`400 VALIDATION_FAILED`), router fails closed (`PROVIDER_UNAVAILABLE`, `retryable: false`) without calling VFD, collection/deposit paths fail closed; local targeted 5 files / 44 tests and full `pnpm test` 115 files / 954 passed (136 skipped) plus typecheck/lint/boundaries/format/docs/secret/build/bundles/openapi checks green. Live founder click-through of the Payments page **not claimed** |
| Docs evidence and staging record | PR #289 merged to staging as `fd90732` (docs-only after `9b1c8a7`); staging runs `50608103950`/`50608103966`/`50608103980`/`50608103975` green; health ready at `2026-12-20T09:36:51.086Z` and again at `09:51:43.578Z`; fresh exit gate on `fd90732` passed (§3.1) |
| Reproducible database evidence | `scripts/test-db-migrations.mjs` applied every migration and passed RLS, append-only, ledger, verification, payout, policy, function-grant and cross-lane probes on PostgreSQL 17 (`EP-02-051` 83 migrations on 2026-12-18; verification detail 85 migrations on 2026-12-20; review-detail migration remains applied on staging); `db:diff --fail-on-change` reported no schema change after each baseline update |
| CI and quality-gate evidence | Prior main CI run `49458045613` at `730f1ab` passed all jobs; staging runs after `730f1ab` are recorded above and in `EP-02-EVIDENCE-INDEX.md` §3; `pnpm test:gates` **27/27** seeded-failure proofs; `pnpm security:secrets` clean; exact dependency pins with no known high-severity vulnerability (the Vite advisory encountered in PR #259 was remediated to patched 6.4.6 and recorded in `EP-02-051` §7.1) |

### 3.3 What this closure record does not claim

- **No marketplace transaction completes.** No Buy, Hire, Errand, Sell, Offer-services or Logistics
  flow exists; escrow release, refund and dispute outcomes remain disabled/open under BD-D03; fee
  computation, take-rate, commission and promoted placement do not exist; multi-currency and FX do
  not exist.
- **Not production-ready.** EP-02 exits on staging; production was not changed by this preparation
  and no G4 release is approved. The staging proof does not replace production sizing, DNS, Pages,
  secret-store review or a production release gate.
- **No VFD certification or behaviour is claimed.** VFD is retired; `C14` is Not applicable, not
  "Met". Dormant VFD adapter code/configuration and any secret-store entries are historical and are
  not called by any active path; cleanup is a separate reviewed change.
- **No real money moved.** Staging runs in Paystack test mode (`active_provider=paystack`,
  `active_mode=test`); deposit delivery and reconciliation evidence is test-mode evidence.
- **No independent review or penetration test.** `D-072-01`: the reviewer is the implementing agent
  and there is no second reviewer; coverage is not measured (`QUA-20`); no independent security test
  was performed.
- **No live click-through of the later follow-ups and no real browser PDF render through deployed
  CSP is claimed by the agent.** The founder's real portal session on `00b4383` is evidenced for the
  six lane approvals; the verification-detail and Payments follow-ups were verified by deployed
  artifacts, database probes and local browser/tests, not a second founder click-through.
- **No second live portal run for reject/request-information.** Those paths are proven by
  `tests/verification.test.ts` and PostgreSQL 17 database probes.
- **No application-level two-session payout test through a real pool.** The database race proof and
  query-order regression test are the evidence for `H-01`'s fix (test-depth residual in §4.1).
- **No legal or regulatory sufficiency claim.** KYC/AML applicability, retention periods, and the
  provisional naira caps remain with founder and counsel; no deletion or reporting path is built.
- **No formal verification-vendor decision.** The delivered verification path is the control review
  queue; no third-party vendor adapter was selected or integrated.

---

## 4. Residual risks, recorded deviations and partial scope

These items are presented for the founder's G5 disposition. Items marked as founder-approved or
founder-decided were already settled during EP-02; the remaining residuals are **not** treated as
accepted by G5 until the founder signs or records a decision.

### 4.1 Residual risks from the security and quality review (`EP-02-072`)

| ID | Severity | Risk / limit | Handling and owner | State at draft |
|---|---|---|---|---|
| `H-01` residual | Test depth on a High finding (the finding itself is mitigated) | No application-level two-session payout test drives two `PayoutExecutionService` instances through a real pool; the PostgreSQL race proof and lock-order regression test prove the control | Add a real-pool concurrency integration test for payouts before production. Owner: architect / engineering | For G5 acceptance as test-depth residual |
| `M-02` | Medium | `FixedWindowRateLimiter` is per process; wallet, verification, identity and admin limits weaken under horizontal scaling | Move to a shared store (Redis or PostgreSQL) before the API runs more than one instance. Owner: architect | For G5 acceptance; carry into pre-production |
| `M-03` | Medium | Public Paystack webhook has no rate limit; an unauthenticated caller can force settings read and HMAC work. Signature and provider re-verification prevent false credit, not request amplification | Add an edge rule or shared limiter before public launch. Owner: architect / engineering | For G5 acceptance; carry into pre-production |
| `L-01` | Low | `bindPayoutAccount` performs provider name enquiry before the active-destination cap check; a user already at the cap still spends a provider call | Bounded by the `M-01` per-user limiter; add a cheap pre-count if desired. Owner: engineering | For G5 acceptance |
| `L-02` | Low | A refused execution (for example `INSUFFICIENT_FUNDS` after a concurrent reserve) leaves the `REQUESTED` row with no user cancel or expiry path; no money moves | Recorded against `EP-02-053`; add cancellation/expiry in the payout lifecycle. Owner: engineering | For G5 acceptance; disclosed with partial `053` |
| `L-03` | Low | `GET /v1/verification/{lane}/evidence/{id}` issues signed reads without a rate limit | 300 s TTL and audited grant are the controls; add a limiter if abuse is observed. Owner: engineering | For G5 acceptance |
| `D-072-01` | Review deviation / limitation | Reviewer is not independent; no second reviewer exists (founder's standing position). Review is not a second opinion | Limitation recorded; production releases carry the `D-P0-1B` founder-signed exception. The founder's G5 decision remains the closure authority. Owner: founder | Recorded limitation; disclose at signature |

`H-01` and `M-01` themselves are mitigated (advisory lock before limit/balance reads with race proof
and regression test; per-user limits on binds, collection-account provisions and withdrawals with
tests and contract descriptions). `L-04` is the duplicate reference to `D-072-01`; `L-05` recorded
the pre-resolution criterion gaps (`C12`, `C14`, `C16`, `C21`) and is superseded: `C12`, `C16` and
`C21` are met and `C14` is Not applicable after VFD retirement.

### 4.2 Recorded deviations and founder decisions already made

| Item | Record / status |
|---|---|
| **SEC-15 / AFS-FILE-04 — inline PDF preview** | **Founder-approved deviation, 2026-12-20.** Clean submitted evidence reads sign `Content-Disposition: inline` with an explicit allowlisted media type, server-generated filename and `300s` expiry, rendered in a sandboxed iframe/`<img>` with `referrerPolicy="no-referrer"`; download control removed; only `CLEAN` submission evidence is signable; capability `admin.verification.review`; audited `verification.review_evidence_read_granted` without URL/object key; CSP adds only private R2 origin to `frame-src`/`img-src` while keeping `object-src 'none'`. Residual risk: the browser's built-in PDF parser handles applicant-supplied PDFs and the R2 signed response cannot carry `nosniff`/CSP headers. Compensating controls and residual acceptance are in `execution-records/EP-02-VERIFICATION-DETAIL-IMPACT-NOTE.md` §5. Reflecting this in the standards deviation register is a separate founder/architect amendment; this record does not edit the standards |
| **EP-02-044 webhook handling** | **Recorded task deviation, still open for G5 disposition.** The task requires raw-payload storage before interpretation and asynchronous processing; the built Paystack handler verifies the signature, re-verifies the transaction with Paystack and posts synchronously inside the request. No raw payload is stored and no queue is used, so a provider outage after acknowledgement cannot be replayed from stored payload (provider retry is the remaining path). Combined with `M-03`, this is a pre-public-launch residual; `EP-02-044` remains `IN PROGRESS`. Owner: architect / founder decision at G5 or before public launch |
| **VFD retirement** | **Founder decision, 2026-12-20**: "we are not using vfd service again." Paystack is the sole active provider; no VFD service call, credential use, sandbox certification or further VFD adapter work is required; `C14` is Not applicable — VFD retired, not "Met". Historical VFD partial code/records/config are retained as recorded history; removing dormant code/config or secret-store entries is a separate reviewed change. Recorded in `EP-02-ENTRY-RECORD.md` decision 16 / §4B.5 and `EP-02-VFD-RETIREMENT-IMPACT-NOTE.md` |
| **Payer-name matching** | **Founder decision 7 ruled 2026-12-16**: verified legal name only via `IdentityService`; NFKC/trim/collapse/uppercase token-multiset exact match (order ignored, duplicates counted, punctuation/titles preserved, no fuzzy/initial/partial); reasons `payer_name_missing` → `legal_name_missing` → mismatch; mismatch/missing blocks posting and queues one idempotent manual review with audit; no email fallback. Implemented by `EP-02-051` (`C12` Met) |
| **Self-service withdrawals** | **Founder decision 14, 2026-11-23**: a user withdraws their own funds without staff approval; manual maker-checker is removed from the user withdrawal path. The automatic request/reserve/provider/settlement/reversal path is authoritative |

### 4.3 Partial work packages and open decisions carried beyond this draft

These task statuses are recorded in `PHASE_EXECUTION_TRACKER.md` and are not changed by this
closure record. They are disclosed so the founder can decide whether to close on this basis or
hold.

| Task / item | Status at draft | Deferred scope / open matter (owner) |
|---|---|---|
| `EP-02-042` | `IN PROGRESS` | Paystack collections adapter, collection-account storage and owner DVA endpoint built; VFD collections never built and now retired; no VFD sandbox certification. (founder/architect) |
| `EP-02-043` | `IN PROGRESS` | Paystack payout adapter active; documented VFD payout adapter retained dormant after retirement; no live/sandbox payout certification claimed; VFD-specific open items (amount unit, bank list) moot after retirement. (founder/architect) |
| `EP-02-044` | `IN PROGRESS` | Signed Paystack webhook, provider status verification and idempotent posting built synchronously; raw-payload storage and asynchronous processing not built (deviation in §4.2); VFD intake retired; `M-03` webhook rate limit open. (architect) |
| `EP-02-045` | `PENDING` — **Not applicable — VFD retired** | VFD sandbox certification and settlement evidence never produced and not required; not "Met"; no execution record. (founder) |
| `EP-02-050` | `IN PROGRESS` | Payout-account binding, encryption, provider name enquiry, legal-name match, disable and audit built; approved active-destination count (`PAYOUT_ACCOUNT_MAX_ACTIVE`) remains `[OPEN]` — unset refuses binding; no live/sandbox payout certification claimed. (founder) |
| `EP-02-053` | `IN PROGRESS` | Self-service withdrawal API, eligibility, reserve, provider call, settlement/reversal, idempotency and audit built; manual approval out of scope by founder decision 14; live provider payout certification not claimed; `L-02` request-row residual remains. (architect/founder) |

Open decisions and counsel items inherited (not silently treated as settled):

| Item | State / effect | Owner |
|---|---|---|
| Retention periods (`DAT-34`, `AUD-47`, register #7) | **[OPEN]** — retain-and-hold; no deletion or purge path built; retention period not invented | Founder / counsel |
| KYC/AML applicability (`AUD-07`, `AUD-33`, standards §16 #25) | **[OPEN]** — no reporting path built; no legal/regulatory sufficiency claimed | Founder / counsel |
| KYC tier caps | Ladder decided 2026-11-26; naira caps remain **provisional pending counsel** and are configuration rows, not code defaults | Founder / counsel |
| Verification vendor (register #15) | Not formally selected; delivered path is the control review queue with no third-party vendor adapter | Founder |
| Second reviewer (register #5) | No independent second reviewer; `D-072-01` recorded; founder G5 signature is the authority | Founder |
| Escrow release / dispute / refunds (BD-D03) | Release policy **partially decided**; transitions remain disabled; dispute outcomes and refunds open — EP-03 must not invent them | Founder |
| Fee/take-rate numbers (BD-D02) and currency model (BD-D07) | **[OPEN]** and out of EP-02 scope; no fee computation or conversion exists | Founder |
| Approved payout destination count (`EP-02-050`) | **[OPEN]** — `PAYOUT_ACCOUNT_MAX_ACTIVE` unset refuses binding; no number invented | Founder |

### 4.4 What the phase deliberately does not prove

No marketplace transaction completes; no escrow release, refund or dispute outcome works; no fees,
splits, commission or promoted placement are calculated; no multi-currency or FX works; the platform
is not production-ready (EP-02 exits on staging; G4 is later); no VFD production or sandbox
behaviour is claimed; no KYC/AML obligation is asserted or satisfied; no real money has moved; and
the verification and wallet surfaces run against real APIs only in staging/test mode.

---

## 5. EP-03 entry conditions inherited

**Signing this record closes EP-02 on staging evidence; it does not open EP-03.** EP-03 remains
subject to its own entry gate and must not treat this record as a production release or as a
marketplace implementation.

EP-03 inherits, and must not rebuild, the EP-02 foundations:

1. **Verification and KYC** — the six independent verification lanes and state machines, immutable
   decisions, private/audited evidence storage and scanning, the control-review queue and
   dual-control pattern, and the KYC tier input and financial gating.
2. **Taxonomy** — the Profession and Product registry, versioned admin API/control surface and read
   contracts; new verticals are rows, not a deploy.
3. **Ledger and finance** — the append-only double-entry ledger and posting engine, derived wallet
   views/statement, escrow account structure (release/refund disabled), financial limits and
   idempotency/provider-reference model, payer-matched deposits and reconciliation.
4. **Payouts** — payout-account binding with field-level encryption and name match, payout
   eligibility enforced in service and RLS, and the self-service withdrawal execution path with
   reserve/reversal/idempotency; the active destination count and live payout certification remain
   open.
5. **Provider boundary** — the provider-agnostic `PaymentProvider` port, with **Paystack as the sole
   active provider** and VFD retired; dormant VFD code/config are historical and not an active path.
6. **Governance and audit** — the admin case/evidence/approval spine, in-transaction audit, audit
   trace/correlation, RLS/security-definer patterns, migration/schema-baseline discipline, CI gates,
   visual baseline and generated OpenAPI/client contracts.

EP-03 must still build, or obtain founder decisions for:

- the two-party transaction flow (Buy, Hire, Errand, Sell, Offer-services, Logistics) and the
  contract/milestone state, reviews, messaging and earnings visibility it implies;
- escrow release policy and dispute/refund outcomes under **BD-D03** (do not enable disabled
  transitions by assumption);
- fee application and take-rate numbers under **BD-D02** (no fee computation exists yet);
- any additional currency or FX capability under **BD-D07** (only the ledger currency dimension
  exists);
- resolution or explicit acceptance of the carry-over residuals in §4.1–§4.3, including `M-02`
  shared rate limiting before multi-instance scale, `M-03` webhook rate limiting before public
  launch, the `EP-02-044` raw-storage/async deviation, `H-01` real-pool concurrency test depth, the
  open retention and KYC/AML counsel items and the open approved destination count;
- selection of a verification vendor if the review-queue-only path is to be replaced (new scope and
  its own recorded decision), and a second reviewer or renewed deviation where required by
  `EES`/standards;
- a separate production release decision (G4) with its own evidence, main-change approval, staging
  promotion and production verification; EP-02's staging digest is not a production release.

The detailed transition language is in the approved plan §14; where that plan still names the VFD
adapter, this record's VFD retirement decision (2026-12-20) supersedes it for active scope, and
where it names shared rate-limiting or other pre-production controls those remain inherited
residuals, not completed EP-02 capabilities.

---

## 6. Signature block — pending

| Role | Name | Decision | Scope | Date |
|---|---|---|---|---|
| Architect / project technical owner | Prince Abidemi Oluwadamilare | **Pending** — recommendation not yet recorded | Fidelity of the evidence and the disposition of the review, partial work packages and residual risks | — |
| Founder | Prince Abidemi Oluwadamilare (AfriNova) | **Not signed — G5 decision pending** | Closure or documented hold of EP-02; disposition of `C1`–`C24` (including `C14` Not applicable — VFD retired and `C24` closure); acceptance of the residual risks and recorded deviations in §4; confirmation of the EP-03 conditions in §5 | — |

**Approval source:** — not yet provided. This draft is `UNSIGNED`; no written founder instruction to
close EP-02 through G5 has been recorded. The founder's 2026-12-20 VFD retirement decision and
other phase rulings are not a G5 signature.

**Signature limitation.** The same individual holds the architect and founder roles; the roles are
recorded separately and are not merged (`EES` §5.1). No independent second reviewer exists;
`D-072-01` remains recorded, and this review is not a second opinion.

At signature, the founder records:

1. the class applied is `[FOUNDER]`;
2. whether EP-02 is **closed through G5** on this record and the staging digest in §3, or whether a
   **documented decision to hold** is recorded (a hold leaves EP-02 open and `C24` unmet);
3. that `C14` is **Not applicable — VFD retired**, not "Met", and no VFD certification is claimed;
4. acceptance of the residual risks and recorded deviations in §4, including `D-072-01`, the
   SEC-15/AFS-FILE-04 inline PDF preview deviation, the `EP-02-044` webhook-handling deviation, the
   partial work-package scope in §4.3 and the open counsel/decision items disclosed there (or the
   specific exceptions the founder requires before closure);
5. confirmation that EP-03 is not opened by this signature and remains subject to its own entry
   gate, and that production is untouched and any G4 release is a separate decision.

**After the founder provides the decision**, a separate verified commit records it in this signature
block, updates `EP-02-EVIDENCE-INDEX.md` (`C24` and the phase tally), `PHASE_EXECUTION_TRACKER.md`,
`PHASE_OVERVIEW.md`, the `EP-02-073` task document and the execution record. If the decision is a
hold, the same records state the hold and the required follow-up actions; `C24` stays unmet and
EP-02 stays open.

---

## 7. Audit-readiness impact and scope boundary

This closure record makes **no runtime, data, money, identity, permission, schema or production
change**. It consolidates existing evidence and discloses residual risks and open items so that the
founder's G5 signature is informed. It is a governance artefact supporting AR-0/AR-1 readiness and
the EP-02 evidence pack; it does not itself assert compliance or certification, does not approve a
production release and does not edit `ARCHITECTURE.md`, `VISION.md`, the permission matrix, the
database rules, the standards or `src/app/App.tsx`. Existing impact notes for EP-02 changes
(including `EP-02-VERIFICATION-DETAIL-IMPACT-NOTE.md`, `EP-02-VFD-RETIREMENT-IMPACT-NOTE.md` and the
execution records) remain the operational records; no new personal, sensitive or financial data was
read, written or exported in preparing this record.

---

## 8. Amendment log

| Version | Date | Change | Approval |
|---|---|---|---|
| 0.1 | 2026-12-20 | Draft closure record prepared for founder G5 signature: consolidates evidence through staging `fd90732`, fresh exit gate at `2026-12-20T09:49:56.894Z`, 22 met / 0 partial / 1 not applicable (`C14`) / 1 unmet (`C24`), residual risks, partial scope and EP-03 entry conditions. Signature pending; EP-02 not closed. | Draft only — no approval |
