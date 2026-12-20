# EP-02 — Phase Security and Quality Review

**Task:** `EP-02-072`
**Date:** 2026-12-15
**Reviewer:** AI implementation agent (reviewer is not independent)
**Scope:** EP-02 verification, KYC data handling, ledger invariants, payout gating, RLS,
audit immutability, provider security and test adequacy.
**Evidence base:** `EP-02-EVIDENCE-INDEX.md`, the 40 execution records, the migrations, the
identity/profile/finance services, the database proof suite, the local gate runs and the
payout race proof recorded in §9.

**Verdict: REVIEW COMPLETE — criterion `C23` is met. No critical finding was found. One high
finding was found and mitigated in this task; one medium finding was found and mitigated. The
phase is not ready for closure:** `C12`, `C14` and `C24` remain unmet, and `C3`, `C16` and `C21`
remain partial. `EP-02-073` is the founder's signature and is not signed here.

> **Reviewer independence.** There is no second reviewer. The founder has stated this position
> repeatedly and it is a standing fact, not an outstanding request. This review was performed by
> the implementing agent, is recorded as non-independent (`D-072-01`), and does not claim to be a
> second opinion. It is still a real review: every finding below has a code path, a command or a
> database result behind it.

---

## 1. Method and limits

- Document review of `EP-02-EVIDENCE-INDEX.md`, the tracker, the task documents and all execution
  records, checking that every claimed artefact exists and says what the index says it says.
- Code review of the verification, evidence, KYC/tier, finance, payout, webhook, audit and
  rate-limit paths named in §3.
- **Database-backed review.** A disposable PostgreSQL 17 container was started and every migration
  in `supabase/migrations` was applied by `node scripts/test-db-migrations.mjs`. The suite passed:
  schemas, roles, RLS probes, append-only probes, ledger probes, verification transitions, payout
  eligibility and reconciliation probes all ran against a real database.
- **Concurrency proof.** `scripts/ep02-payout-race-proof.mjs` reproduced the high finding and the
  effect of its fix against the same migrated schema. The exact output is in §9.
- Local gates: `pnpm test`, `pnpm test:gates`, `pnpm test:slice`, `pnpm test:contracts`,
  `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm docs:check`, `pnpm openapi:check`,
  `pnpm security:secrets`, `pnpm security:deps`, `pnpm build:server`.
- **Not performed:** an independent penetration test; a live re-gate of staging `ff497f8` (the
  scan worker has no machines); the authenticated control-review E2E (no MFA-enrolled control
  sign-in exists); VFD sandbox certification (parked by the founder); measurement of coverage
  (`QUA-20` says line coverage is not a gate); and an application-level two-session payout test
  against PostgreSQL. The database proof executes the same SQL sequence the service issues, and a
  regression test asserts the service takes the lock before reading the balance, but that is not
  the same as driving two `PayoutExecutionService` instances through a real pool. The residual is
  recorded in §7.

---

## 2. Checklist

Status is **Pass**, **Partial** (with what is missing), **Finding** (see §3) or **Deviation**.

| Area | Rule / control | Verdict | Evidence |
|---|---|---|---|
| Authentication | EP-01 session, cookie and MFA controls unchanged by EP-02 | Pass | `session-policy.ts`, `identity.service.ts`; EP-01-071 review; no new auth path in EP-02 |
| Authorisation | The account is taken from the session, never from a path or body | Pass | `wallet.controller.ts` `loadSession`; `verification-lane.controller.ts`; wallet services receive `accountId` from the session |
| Authorisation | Control-portal actions require a capability; no self-approval | Pass | `tests/approvals.test.ts`, `tests/admin-authorization.test.ts`, `tests/control-p0-matrix.test.ts`, `tests/verification.test.ts` |
| RLS | Every EP-02 table has RLS, grants and owner-scoped policies | Pass | `test-db-migrations.mjs` probes; 82 migrations checked by `lint:migrations` |
| Ledger | Double-entry invariant is enforced at commit | Pass | Deferred `postings_balance` and `journal_entries_balance` triggers; `tests/ledger-engine.test.ts` property test |
| Ledger | Postings and journal entries are append-only | Pass | `test-db-migrations.mjs` update/delete/truncate probes; DB run in §9 |
| Idempotency | A provider reference posts exactly once | Pass | `deposit-posting.service.ts` insert `on conflict do nothing`, then `for update`; `tests/finance-deposit-posting.test.ts` |
| Idempotency | A payout key replays one request | Pass | `payout-request.service.ts` idempotency lookup and payload match; `tests/finance-payout-request.test.ts` |
| Payout gating | Tier, destination, limit, balance and hold are checked before money moves | Pass | `payout-request.service.ts`; `payout-execution.service.ts`; `tests/finance-payout-request.test.ts`; `tests/finance-payout-execution.test.ts` |
| Payout gating | RLS refuses an ineligible destination independently of the service | Pass | `test-db-migrations.mjs` eligible/disabled/unbound/mismatched/`tier_0`/held probes |
| **Concurrency** | **Two concurrent reserves cannot overdraw one wallet** | **High finding, mitigated** | `H-01`; race proof in §9; advisory lock in `payout-execution.service.ts`; regression test |
| Rate limiting | Provider-calling wallet writes are bounded per user | **Medium finding, mitigated** | `M-01`; `wallet.controller.ts` limiter; `tests/wallet-api.test.ts`; OpenAPI descriptions |
| Evidence | Evidence is private; reads are signed and audited | Pass | `verification-evidence.service.ts`; upload 600 s / read 300 s; `tests/verification-evidence-service.test.ts` |
| Evidence | Media type, size and digest are checked; 20-file cap | Pass | `verification-evidence.service.ts`; the same test suite refuses bad digest, size and media and the 21st file |
| KYC data | Payout account numbers are encrypted, never stored or projected in plaintext | Pass | `payout-account-crypto.ts` AES-256-GCM, separate fingerprint key; `account_number_last4` only; `tests/finance-payout-account.test.ts` |
| KYC data | Legal-name match is enforced before a payout destination is bound | Pass | `payout-account.service.ts` `accountNamesMatch`; mismatch refused `422`; `tests/finance-payout-account.test.ts` |
| Audit | Every verification and financial mutation writes audit in the same transaction | Pass | `appendAudit` call sites; `tests/audit-coverage.test.ts` (no undeclared action, no declared action without an emit site) |
| Audit | Audit log is append-only and truncate-guarded | Pass | `test-db-migrations.mjs`; migration `20261208000200_platform_add_audit_log_truncate_guard.sql` |
| Provider | Webhook signature is verified over the raw body, timing-safe | Pass | `verifyPaystackSignature` HMAC-SHA512 + `timingSafeEqual`; `deposit-posting.service.ts`; `tests/finance-deposit-posting.test.ts` |
| Provider | A valid signature is not sufficient to credit a wallet | Pass | `deposit-posting.service.ts` re-verifies the transaction with the provider and checks status `received` |
| Provider | A paused provider does not post | Pass | `deposit-posting.service.ts` `provider_paused`; settings service |
| Provider | The public webhook cannot be used to exhaust the API | **Partial** | `M-03`: no edge or process rate limit; HMAC and re-verification bound the work, not the request count |
| Input | Bodies and query values are validated; money is a decimal string | Pass | Zod schemas; `wallet.service.ts` `resolveLimit`, cursor and activity validation; `tests/ep02-contracts.test.ts` |
| Errors | No stack, query string or secret in a response or log | Pass | API filter; correlation only; `server/src/common/logger.ts` |
| Logging | Structured logs and Sentry redact credentials and PII patterns | Pass | `logger.ts` key- and pattern-based redaction; `sentry-error-tracker.ts`; inherited EP-01 `M-03` free-text residual remains |
| Transport | CSP, HSTS, frame-ancestors and content-type protection at the edge | Pass | `public/_headers`, `apps/control/public/_headers`, `apps/partner/public/_headers`, `apps/staff/public/_headers` |
| Secrets | No secret in the repository, logs, errors, URLs or client | Pass | `pnpm security:secrets` clean on 957 files; config never echoes values |
| Supply chain | Exact pins; high-severity audit clean | Pass | `pnpm security:deps`: no known vulnerabilities; exact versions in `package.json` |
| Test adequacy | Unit, contract, gate, slice and database suites pass | Pass/Partial | 913 passed / 129 skipped; 27/27 gate proofs; 24 slice checks × 3 widths; 29 contract tests; database suite OK; coverage not measured (`QUA-20`) |
| Review | Independent second reviewer | **Deviation** | `D-072-01`; no second reviewer exists |

---

## 3. Findings

### Critical

None found in the reviewed paths.

### High

| ID | Finding | Evidence | Disposition |
|---|---|---|---|
| **H-01** | **Two concurrent payout executions could overdraw one wallet and bypass the withdrawal period limit.** `PayoutRequestService.request` and `PayoutExecutionService.reserve` read `finance.wallet_balances` and the period postings, then insert the reserve postings. The transaction is READ COMMITTED and neither the wallet nor the account was locked, so two executions with different idempotency keys could both read the pre-reserve balance and both post. The ledger's deferred trigger proves an entry is balanced; it does not prove the wallet stays non-negative. The same interleaving lets both executions see the same period usage, so a per-period limit is also bypassed. | Code: `payout-execution.service.ts` `reserve`; `db/transaction.ts` (READ COMMITTED); no wallet lock in `ledger.service.ts`; `finance.wallet_balances` is a derived sum. Proof: `scripts/ep02-payout-race-proof.mjs` — two sessions read `100.0000` / `100.0000`, both commit a `100.0000` reserve, final available `-100.0000`. | **Mitigated in this task.** `reserve` now takes `pg_advisory_xact_lock(hashtextextended($1, 0))` on the account before the request load, the limit check and the balance read. The same proof's locked scenario blocks the second session on the lock, then it reads `0.0000` and stops; final available `0.0000`. Regression test `tests/finance-payout-execution.test.ts` — "serialises a reserve per account before reading the balance" asserts the lock is issued before the balance query and is keyed by the account. The lock also closes the period-limit bypass because `assertWithin` runs after it. |

**Residual for H-01.** An application-level two-session test through the real pool was not run
(no app-level DB test harness for payouts exists). The database proof and the query-order test are
the evidence. A future payout integration test should drive two `execute()` calls concurrently
against PostgreSQL; until then the residual is test depth, not a missing control.

### Medium

| ID | Finding | Evidence | Disposition |
|---|---|---|---|
| **M-01** | **Provider-calling wallet writes had no rate limit.** `POST /v1/wallet/payout-accounts` performs a provider name enquiry, `POST /v1/wallet/collection-account` provisions a provider account, and `POST /v1/wallet/withdrawals` initiates a provider transfer. None was throttled, so an authenticated user could amplify provider cost and exhaust provider rate limits. The active-destination cap did not help: the name enquiry runs before the cap check. | `wallet.controller.ts` had no limiter; `payout-account.service.ts` `resolveAccountName` before the cap transaction; `collection-account.service.ts` `provisionCollectionAccount`; `payout-execution.service.ts` `initiatePayout`. | **Mitigated in this task.** A `FixedWindowRateLimiter` now allows 10 binds, 5 collection-account provisions and 10 withdrawals per user per 15 minutes, returning `RATE_LIMITED` with `Retry-After`. Tests: `tests/wallet-api.test.ts` ("rate limits repeated payout-account binds per user", "rate limits repeated withdrawals per user", "rate limits repeated collection-account provisions per user", "does not spend another user's rate-limit budget"). The OpenAPI descriptions now say `rate limited`. |
| **M-02** | **Rate limits are per process.** `FixedWindowRateLimiter` is an in-memory map (documented as such). The new wallet limits and the existing verification, identity and admin limits weaken under horizontal scaling. | `common/rate-limiter.ts`; the class comment names the shared-store seam. | **Recorded residual.** A shared store (Redis or Postgres) is required before the API runs more than one instance. Not introduced in EP-02 scope. |
| **M-03** | **The public Paystack webhook has no rate limit.** An unauthenticated caller can force a settings read and an HMAC check per request. Invalid signatures stop before the provider call, and a valid one is re-verified, so the control against false credit is intact; the exposure is request amplification against the API and database. | `paystack-webhook.controller.ts`; `deposit-posting.service.ts` (signature, then parse, then provider verification) | **Recorded residual.** Add an edge rule or a process-local limiter before public launch. The signature and provider re-verification are the controls; this is not a path to a false credit. |

### Low

| ID | Finding | Disposition |
|---|---|---|
| **L-01** | `bindPayoutAccount` calls the provider name enquiry before the active-destination cap is checked, so a user already at the cap still spends a provider call (now bounded by `M-01`). | Recorded. A cheap pre-count before the enquiry would remove the waste; the rate limit bounds it. |
| **L-02** | A refused execution (for example `INSUFFICIENT_FUNDS` after a concurrent reserve) leaves the `REQUESTED` row created by `request` with no user cancel or expiry path. No money moves. | Recorded against `EP-02-053`, which is still `IN PROGRESS`. |
| **L-03** | `GET /v1/verification/{lane}/evidence/{id}` issues signed reads without a rate limit. URLs live 300 s and every grant is audited. | Recorded. Low cost; the audit trail is the control. |
| **L-04** | The reviewer is the implementing agent and is not independent. | `D-072-01`, below. |
| **L-05** | `C12` payer match, `C14` VFD certification, `C16` control-review E2E, `C21` current-digest re-gate remain as recorded in the evidence index. | Not new findings; they are the phase gaps that keep `073` open. |

---

## 4. Deviations

| ID | Deviation | Status |
|---|---|---|
| **`D-072-01`** | **The reviewer is not independent.** The task dependency names a second reviewer; none exists. The founder's standing position is that there is no second reviewer. This review is performed by the implementing agent, with the limitation stated in the header and here. | **Recorded.** It is a limitation on the review, not a blocker to running it, and it is not an outstanding request. `EP-02-073` remains the founder's signature. |
| `DEV-003` | EP-01's single-reviewer deviation expired at EP-01 G5. It is not revived for this review. | Closed; not relied on. |
| `F-04`/EP-01 `M-03` | Free-text provider errors can still carry PII that key-based redaction cannot see. | Inherited residual, unchanged by EP-02. |

---

## 5. Positive controls confirmed

- The Paystack webhook verifies HMAC-SHA512 over the raw body with `timingSafeEqual`, then
  re-verifies the transaction with the provider and refuses a paused provider. A valid signature
  alone does not credit a wallet.
- Deposit posting serialises on the provider reference (`on conflict do nothing`, then
  `for update`) and replays the journal entry instead of posting twice.
- Payout account numbers are AES-256-GCM ciphertext with a separate HMAC fingerprint key; only
  the last four digits are stored or projected.
- Evidence upload is 600 s, read is 300 s, media is restricted to PDF/JPEG/PNG, size and SHA-256
  are checked, a read is audited, and another account's evidence is not revealed.
- The ledger is append-only with deferred balance triggers; update, delete and truncate are
  refused by trigger, not only by grant.
- RLS is forced and owner-scoped; the database suite probes the deny cases rather than reading the
  policy text.
- Verification and financial mutations write audit inside the same transaction; the 31-action
  catalogue is checked in both directions (no undeclared action, no declared action without an
  emit site).
- Withdrawal eligibility is enforced twice: the service checks tier, destination, limit, balance
  and the KYC-upgrade hold; RLS independently refuses ineligible destinations.
- Security headers are present on the app and the three portal apps: CSP, HSTS, `frame-ancestors
  'none'`, `X-Content-Type-Options`, `Referrer-Policy` and a restrictive `Permissions-Policy`.
- The secret scan is clean on 957 files; the dependency audit reports no known high-severity
  vulnerability; the server build passes.

---

## 6. Test adequacy

| Measure | Result |
|---|---|
| Unit, contract and policy suite | **913 passed**, 129 skipped (`pnpm test`, 2026-12-15) |
| Seeded gate proofs | **27/27** (`pnpm test:gates`) |
| Contract suite | **29 passed** (`pnpm test:contracts`) |
| Slice and visual checks | **OK** at 375/768/1280 (24 checks × 3 widths; `pnpm test:slice`) |
| Database migrations and probes | **OK** — every migration applied to PostgreSQL 17; RLS, append-only, ledger, verification and payout probes passed |
| Payout concurrency proof | **Reproduced** the overdraw (`-100.0000`) and the lock's serialisation (`0.0000`) |
| Typecheck / lint / format / docs | Typecheck clean; lint 0 new (20 known baseline); format OK; `docs:check` PASS |
| OpenAPI | `openapi:check` clean once the regenerated file is staged |
| Secret scan / dependency audit | Clean on 957 files; no known high-severity vulnerabilities |
| Server build | `build:server` wrote the CommonJS package |
| Coverage | **Not measured**; `QUA-20` says line coverage is not a gate |
| Authenticated control E2E | **Not run**; no MFA-enrolled control sign-in (`C16` partial) |
| Live staging re-gate of `ff497f8` | **Not run**; the scan worker has no machines (`C21` partial) |
| Independent security test | **Not performed** |

The suite is broad and the deny paths are enumerated. The two new tests close the evidence gap for
the two remediated findings. The remaining gaps are the ones already recorded in the index, not
undiscovered coverage.

---

## 7. Conclusion and residual risks

**The review is complete and `C23` is met. The phase is not ready for closure.**

- No critical finding.
- One high finding (`H-01`) was found and mitigated: concurrent payout reserves could overdraw a
  wallet and bypass the period limit; the reserve path now takes a per-account advisory lock
  before the limit and balance reads, and the race proof shows the second session waits and then
  sees zero.
- One medium finding (`M-01`) was found and mitigated: the provider-calling wallet writes are now
  rate limited per user, with tests and contract descriptions.
- Medium residuals: per-process rate limits (`M-02`) and the unthrottled public webhook (`M-03`).
- Low residuals: name-enquiry ordering, stale `REQUESTED` rows, unsigned-read rate limiting and
  the reviewer's non-independence.
- The phase gaps stand: `C12` payer match is unmet (entry decision 7 is open), `C14` VFD
  certification is unmet (parked by the founder), `C24` closure is unmet, and `C3`, `C16` and
  `C21` are partial.
- **`EP-02-073` must not be signed until the founder rules on `C12` and `C14`, and either closes
  or explicitly accepts `C3`, `C16` and `C21` with the risk stated.** A signature that treats
  this review as an independent second opinion would be false; it is not one.

---

## 8. Sign-off

| Role | Name | Decision | Date |
|---|---|---|---|
| Reviewer (AI agent) | Implementation agent | Review complete; non-independent (`D-072-01`) | 2026-12-15 |
| Architect | Prince Abidemi Oluwadamilare | Pending | — |
| Founder | Prince Abidemi Oluwadamilare | **Not signed** — `EP-02-073` is the founder's G5 decision | — |

---

## 9. Evidence appendix

### 9.1 Database suite

```
node scripts/test-db-migrations.mjs
...
database: applied 20261208000300_finance_add_audit_trace.sql
database: OK — schemas, platform tables, identity spine, roles, and append-only audit verified
```

Run against a disposable `postgres:17` container with `DATABASE_URL` pointing at
`127.0.0.1:55432`. The container was removed after the run.

### 9.2 Payout race proof

```
node scripts/ep02-payout-race-proof.mjs
race: both reads 100.0000 / 100.0000; final available -100.0000
lock: second session blocked, then reads 0.0000
{
  "race": { "overdraw": "-100.0000" },
  "lock": { "final": "0.0000" },
  "verdict": "reproduced"
}
```

The script creates and drops `hivorr_race_proof`, refuses a non-local host, applies every
migration, and runs two scenarios: the unlocked interleaving (the defect) and the per-account
advisory lock (the fix).

### 9.3 Local gates

| Command | Result |
|---|---|
| `pnpm test` | 913 passed, 129 skipped |
| `pnpm test:gates` | 27/27 proofs |
| `pnpm test:contracts` | 29 passed |
| `pnpm test:slice` | OK — every check at 375/768/1280 |
| `pnpm typecheck` | clean |
| `pnpm lint` | OK — 20 known baseline, 0 new |
| `pnpm format:check` | OK — 6 changed files formatted |
| `pnpm docs:check` | PASS — 3 phase plans, 93 identifiers |
| `pnpm openapi:check` | clean after staging the regenerated `openapi/openapi.json` |
| `pnpm security:secrets` | clean — 957 files |
| `pnpm security:deps` | no known vulnerabilities |
| `pnpm build:server` | wrote `server/dist/package.json` |

### 9.4 Files changed by the remediation

| Action | Path |
|---|---|
| Modified | `server/src/modules/finance/payout-execution.service.ts` — per-account advisory lock before the limit and balance reads |
| Modified | `server/src/api/wallet.controller.ts` — per-user limiter on bind, collection creation and withdrawal |
| Modified | `server/src/openapi/operations.ts` — wallet descriptions say `rate limited` |
| Regenerated | `openapi/openapi.json` |
| Modified | `tests/finance-payout-execution.test.ts` — lock-before-balance regression test |
| Created | `tests/wallet-api.test.ts` — four rate-limit tests |
| Created | `scripts/ep02-payout-race-proof.mjs` — reproducible race proof |
| Created | This review |

---

## 10. Post-review addendum — 2026-12-18

The findings, checklist and sign-off above are unchanged. After this review: `C3` and `C21` moved to
met on 2026-12-16 (table-driven cross-lane DB probe; staging `f6d133a` exit gate), and `C12` moved to
met on 2026-12-18 after founder decision 7 was ruled on 2026-12-16 and `EP-02-051` was implemented
(`execution-records/EP-02-051.md`). `EP-02-052` is now `COMPLETED`. The remaining closure gaps are
`C14` (parked VFD certification), `C16` (real MFA-enrolled control sign-in) and `C24` (`EP-02-073`,
still unsigned). The standing instruction not to sign `073` while `C12` was open is satisfied by
this ruling and implementation; the remaining conditions still stand. The reviewer remains
non-independent (`D-072-01`).

---

## 11. Post-review addendum — 2026-12-20

The findings, checklist and the reviewer's 2026-12-15 sign-off above are unchanged and remain the
record of that review. The phase-criteria snapshot has since moved: `C16` moved to **Met** on
2026-12-20 when the founder's six real portal approvals on staging `00b4383` were verified
(`EP-02-070` §5e); VFD was retired by the founder decision of 2026-12-20, so `C14` is **Not
applicable - VFD retired** and is not claimed as "Met" (`EP-02-ENTRY-RECORD.md` §4B.5); and
`EP-02-070` was marked `COMPLETED`. After the closure record `EP-02-G5-CLOSURE.md` was prepared
unsigned on 2026-12-20, the founder signed G5 by explicit written instruction and closed EP-02 on
2026-12-20: `C24` is **Met**, the evidence-index tally is **23 met, 0 partial, 1 not applicable
(`C14`), 0 unmet**, and residual risks, deviations and partial scope are recorded as accepted or
carried in the closure record §4. The review's conclusions on `H-01`, `M-01`, residual risks `M-02`,
`M-03`, `L-01`–`L-03` and `D-072-01` stand, and §7–§8 of this review should be read with this
addendum: the 2026-12-15 "not ready for closure" snapshot is superseded on criterion state, while
the findings and the non-independence limitation are not superseded.
