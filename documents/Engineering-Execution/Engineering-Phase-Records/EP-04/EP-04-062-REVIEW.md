# EP-04 — Phase Security and Quality Review

| Field | Value |
|---|---|
| **Task** | `EP-04-062` — Phase security and quality review |
| **Phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Review date** | 2026-12-26 |
| **Reviewer** | AI implementation agent, with independent read-only specialist domain reviews (see §8); reviewer is not independent (`D-072-01`) |
| **Scope** | EP-04 three-party authorisation, seller/logistics gates, dispatch/geo/privacy, split/escrow/refund integrity, messaging/POD/tracking privacy, dispute governance, RLS/grants/audit, test adequacy and staged evidence limits |
| **Evidence base** | `documents/Task-Implementation/EP-04/EP-04-EVIDENCE-INDEX.md`; EP-04 plan §3–§6/§10–§14; EP-04 entry/G0 decisions; EP-04-060 record + staging evidence; EP-04-054 visual evidence; 32 core execution records; EP-04 migrations/tests/scripts; OWASP baseline and standards §19; EP-03-062 review pattern |
| **Current status** | **Review complete — task `COMPLETED`** — all six initial domain reviews, high-finding remediation and all six second domain reviews complete (all second verdicts PASS WITH CONDITIONS, no unresolved high/critical/blocking finding); database focused re-review passed after filename/seed/probe fixes; founder approval `FOUNDER-EP-04-062-2026-12-26` recorded 2026-12-26 approving task completion and accepting/dispositioning recorded residual conditions for task completion/G5 progression; not closure |
| **C23 status** | **Met** — phase security/quality review complete with no unmitigated critical/high finding; all second reviews PASS WITH CONDITIONS and record-only/final-check conditions corrected; `C18` corrected from Met to **Partial** (audit catalogue/coverage scope) and `C19` remains **Partial** (inherited runtime-role RLS gap); `C24` remains **Unmet** |
| **Founder approval** | **APPROVED — 2026-12-26 — `FOUNDER-EP-04-062-2026-12-26`** (task completion approved; recorded Medium/Low residual conditions accepted/dispositioned for task completion/G5 progression; not G5 closure; no secure/compliant claim) |

> **Non-closure.** This review is **not** G5 closure, does not sign `EP-04-063`, does not open
> EP-05, does not approve production/G4, and makes no security, compliance, certification,
> audit-readiness or legal claim. The reviewer is not independent (`D-072-01`); specialist reports
> are AI read-only reviews, not a second opinion by an independent human or external assessor.

---

## 1. Method and limits

- **Document review:** evidence index, EP-04 plan §3–§6/§10–§14, entry and G0 decision records,
  tracker/overview, EP-04-060 staging evidence, EP-04-054 visual evidence, per-task execution
  records, EP-03-062 review pattern, OWASP baseline and standards §19.
- **Code/database review:** read-only inspection of EP-04 services, domain engines, controllers,
  workers, UI components, shared contracts, all EP-04 migrations and `scripts/test-db-migrations.mjs`,
  and key tests (market, errands, logistics, finance split/refund/earnings/fee-config, disputes,
  ratings, messaging/notifications, analytics, audit/RLS, visual gates).
- **Specialist reviews:** all four mandatory specialists (`code-reviewer`,
  `architecture-reviewer`, `security-auditor`, `test-reviewer`) plus `financial-systems-reviewer`
  and `database-reviewer` completed initial read-only domain reviews; several first attempts hit
  step limits and were completed with focused read-only follow-ups. Findings are recorded below
  with original specialist IDs and consolidated status.
- **Local verification after remediation:** `pnpm test:db` against PostgreSQL 17 (all 126
  migrations and probes), targeted unit/contract tests, real-PostgreSQL integration suites
  including new regression cases, `pnpm test:integration:ep04` (final 18 files/83 tests passed after
  remediation regression additions), docs/format/secret checks.
- **Not performed:** independent penetration test/VAPT, external audit, live production
  testing, real-money movement, full control-host staging outcome exercise, live worker/ClamAV
  staging execution after the remediation migration, line-coverage measurement (`QUA-20` says not
  a gate), or fresh staging E2E on the remediation working tree. Staging evidence remains
  test-mode/synthetic from `EP-04-060` at `1ef2cf9…`.

## 2. OWASP / standards §19 checklist

Status: **Pass**, **Pass with residual**, **Finding** or **Partial/Deviation**.

| Area | Control / checklist | Verdict | Evidence |
|---|---|---|---|
| Three-party authorisation / self-dealing | Exactly one buyer/requester, seller and rider, distinct accounts; no self-purchase/self-accept; non-party not-found | Pass | Service transaction checks; DB constraints; tests/integration; staging deny lines |
| Seller/logistics lanes and KYC gates | Unapproved seller cannot publish/fulfil/earn; unapproved rider cannot see/accept dispatch/earn; `tier_0` denied payee/withdrawal; approved identity/lane/KYC tier_1+/verified payout destination | Pass | Capability gates/lane checks; dispatch eligibility; earnings/payout; staging denies; unit/API/integration tests |
| Dispatch / geo fail-closed | Server deterministic `ep04-v1` ordering, radius/distance via platform `GeoService`, no client score/weight/amount, provider outage fails closed, redacted errors | Pass | `server/src/domain/ep04-dispatch.ts`, logistics dispatch/evaluation, geo adapter/fake tests, boundary lint, staging |
| Split arithmetic / fee config | Integer minor units, half-up per component, 0→500 bps commission, delivery formula, rider 80%/platform 20%, invariant, no float/client/default, missing config denies | Pass with residual | Pure engines/property tests; config integration; staging computed holds; M-02 residual is downstream partial-refund reporting, not arithmetic |
| Escrow/ledger/refund/reversal | One buyer payment, balanced idempotent postings, locks, no double funding/release, dual-control outcomes, pre-dispatch refund, post-dispatch dispute-only, 48h auto-release worker backoff/starvation guard, atomic reversals | Pass after remediation | H-01 and M-04 fixed; M-02 residual; real-PG split/refund/disputes tests; staging reconciliation |
| POD / tracking / messaging privacy | Participant-only reads; status-event-only tracking (no GPS); keyed single-use POD confirmation code (hash only, lockout, recipient-only view); private scanned attachments/evidence; audited signed reads | Pass | Delivery/POD/tracking/messaging code/migrations/tests; staging proof/scan/code; no E2EE claim |
| Dispute governance | Party-only disputes/evidence, constrained statuses, existing admin case/approval spine reuse, dual control, self-decision refusal, atomic outcomes | Pass | Dispute domain/service/API/integration; DB actor binding; staging API-driven dispute open/deny |
| RLS / grants / DB | Forced RLS, per-operation policies, column-scoped grants, probes; security-definer `search_path`, least privilege, participant/actor binding | Partial after remediation | H-02/H-03/M-03/M-05 fixed; C19 runtime-role bypass remains inherited partial; M-06/M-07/M-08/L-05/L-06 residuals |
| Audit / outbox | In-transaction append-only audit/outbox; reason where required; PII-free; EP-04 emissions inspected; coverage catalogue gap recorded | Partial | Current EP-04 mutations inspected emit audit and key flows assert rows; EP-02 catalogue/coverage does not include market/errands/logistics namespaces → C18 Partial, M-01 residual |
| OWASP baseline | Strict schemas, authz, secure errors, secret handling, injection/SQL boundaries, headers, dependency/secret scans, seeded gate proofs | Pass with residuals | `security:secrets` clean; CI gates; boundary/OpenAPI tests; TR-03/remaining residuals recorded; no independent assessment |
| Visual / out-of-scope | 237/237 deterministic baseline, prior 96 unchanged, seeded 1px proof, no new visual language, no out-of-scope flows | Pass | EP-04-054 record/evidence, `visual:identity`, route/import/boundary tests |
| Test adequacy / CI honesty | Unit/integration/DB/visual/E2E evidence; real-PG suites run in CI; no silent skip of EP-04 integration suites | Pass after remediation with residuals | H-04 fixed (new CI step/script/guard; 18 suites run and pass locally); M-01 and TR-03 residuals recorded |
| Secret/PII and staging limits | No secrets/production PII; synthetic/test-mode limits stated; no secure/compliant claim | Pass | Secret scan clean; no production data; staging limits in evidence index §5.3 and §6 |

## 3. Findings

### Critical

None found in the reviewed scope.

### High (all confirmed; remediation completed; all six second domain reviews verified, including focused database re-review PASS WITH CONDITIONS)

| ID | Finding / specialist IDs | Evidence | Remediation and verification | Status |
|---|---|---|---|---|
| **H-01** | Dual-control `FULL_RELEASE` settlement breaks seller/rider earnings reads (`release_trigger = DUAL_CONTROL_OUTCOME` rejected by mappers → 500). `CR-EP04-01`, `FIN-F1`. | `server/src/modules/finance/earnings.service.ts` mappers rejected trigger not in `{CONFIRMED,AUTO_RELEASE_DUE}` while `split-settlement.service.ts` writes `DUAL_CONTROL_OUTCOME`; contract includes it; no coverage. | `earnings.service.ts` now accepts `DUAL_CONTROL_OUTCOME` via `isSupportedEarningsReleaseTrigger`; unit regression in `tests/finance-earnings-service.test.ts`; real-PostgreSQL assertion in `tests/commerce-disputes-integration.test.ts` after dual-control full release checks seller/rider earnings. Targeted 3-file run 27/27 tests passed; second code/financial/architecture/security reviews verified. | **Remediated — second review verified (no high)** |
| **H-02** | `finance.split_settlement_summary` lacked participant binding (any authenticated account could request arbitrary activity refs). `SEC-EP04-062-01`, `DB-EP04-01`. | `supabase/migrations/20261223001100_finance_add_split_settlement.sql` only checked `current_account_id() is not null`. | New forward-only migration `supabase/migrations/20261226000300_finance_alter_ep04_review_hardening.sql` replaces function with buyer/seller/rider participant predicate; `scripts/test-db-migrations.mjs` adds outsider zero-row probe; `pnpm test:db` PASS (126 migrations/probes); second security/database/architecture reviews verified. | **Remediated — second review verified (no high)** |
| **H-03** | Fee-configuration write functions trusted caller-supplied actor (`p_actor_user_id`) without binding to session user. `SEC-EP04-062-02`, `FIN-F3`, `DB-EP04-05` (fee-config part). | `20261223001200_market_add_fee_configuration_write.sql` permission check only; service passed session user but DB invariant absent. | Same new migration replaces both functions requiring non-null `platform.current_user_id() = p_actor_user_id` plus permission; mismatch probe added to `scripts/test-db-migrations.mjs`; `pnpm test:db` PASS; second security/financial/architecture reviews verified; database focused re-review PASS WITH CONDITIONS after seed-script regression fixed (M-11) and record-only conditions corrected. | **Remediated — second review verified (no high); M-11 fixed** |
| **H-04** | EP-04 PostgreSQL integration suites were not wired into CI and skipped silently without `IDENTITY_TEST_DATABASE_URL`; CI green did not cover split/refund/earnings/disputes/ratings/dispatch/POD/messaging/RLS integration. `TR-01`. | 18 EP-04 integration suites gate on env; `package.json` fixed `test:integration` list excluded them; CI database job ran only identity/tier/governance/worker. | Added `test:integration:ep04` script with all 18 EP-04 suites, CI database-job step "EP-04 commerce integration" with `IDENTITY_TEST_DATABASE_URL`, and guard test `tests/integration-ci-coverage.test.ts`. Ran all 18 suites locally against PostgreSQL 17: final run **18 files / 83 tests passed** (118s) after final regression additions. Second review verified wiring/guard, with conditions on final CI run and execution-record sync. | **Remediated — second review PASS WITH CONDITIONS (no high); conditions tracked** |

### Medium

| ID | Finding / specialist IDs | Evidence | Disposition / owner / verification |
|---|---|---|---|
| **M-01** | EP-04 `market.*`/`errands.*`/`logistics.*` audit actions are not in `audit-actions.ts` catalogue; `tests/audit-coverage.test.ts` scans only EP-02 namespaces, so `appendAudit.assertDeclared` skips target/capability/prior-state/shape enforcement and bidirectional coverage for those namespaces. Initial `TR-02` classified HIGH; main-agent investigation found no missing audit emissions in inspected EP-04 mutations (all inspected sites call `appendAudit`; many integration suites assert audit rows), so the confirmed defect is the automated catalogue/coverage contract gap and the overstated C18 claim. | `tests/audit-coverage.test.ts` prefixes; `server/src/modules/platform/audit-actions.ts`; `audit.ts` `assertDeclared`; EP-04 services/tests. | **Recorded residual — owner Platform/audit + EP-04 module owners; severity reclassified Medium after investigation; second test-reviewer and security-auditor concur with Medium (no actual missing audit emission found).** Corrected `EP-04-EVIDENCE-INDEX.md` `C18` to **Partial**. Closing condition: add legacy-compatible declarations and bidirectional coverage/shape probes for EP-04 namespaces (or record founder-approved compensating test/control) before production/G4; no claim that missing EP-04 events currently fail a test. |
| **M-02** | Dual-control `PARTIAL_REFUND` outcomes credit seller/rider wallets but settlement status `partially_refunded` is excluded from earnings/analytics `status = 'released'` queries, understating paid-out earnings in reports. `FIN-F2`. | `cancellation-refund.service.ts` partial update; `earnings.service.ts` query filters/`seller_commission_bps` null. | **Recorded residual — owner Architect/Founder.** Decide whether/how partial-refund payouts appear in earnings/analytics (requires defined representation of null bps/commission), add tests; not a money-loss defect; accept or remediate before production/G4. |
| **M-03** | `finance.list_split_settlement_reconciliation` checked permission for supplied `p_actor_user_id` without binding to current session user. `SEC-EP04-062-03`, `DB-EP04-03`. | `20261223001100...` function; controller passes session user. | **Remediated — H-03 migration** adds non-null current-user binding; mismatch probe in `scripts/test-db-migrations.mjs`; `pnpm test:db` PASS; second security/database reviews verified; permission-denial probe also corrected to set matching no-permission identity and assert specific permission error. |
| **M-04** | Open-dispute lookup in release assessment was wrapped in `try/catch` that set `adminDisputeOpen = false` (fail-open intent). `SEC-EP04-062-04`, `FIN-F4`, `DB-EP04-04`. | `server/src/modules/finance/split-settlement.service.ts`. | **Remediated** by propagating lookup errors (removed catch); new real-PostgreSQL regression in `tests/finance-split-settlement-integration.test.ts` revokes execute and asserts release fails with no release entry; integrated real-PostgreSQL regression passed; second security/financial/database reviews verified. |
| **M-05** | `admin.commerce_dispute_view` / `admin.list_commerce_disputes` trusted supplied actor without current-user binding. `DB-EP04-05` (admin part). | `20261224000200...` functions. | **Remediated** in new migration with non-null current-user binding; commerce-disputes integration passed after fix; dedicated actor-mismatch DB probes for `commerce_dispute_view` and `list_commerce_disputes` added to `scripts/test-db-migrations.mjs` and `pnpm test:db` PASS. Second security/financial/database reviews verified (probe added after first database second review). |
| **M-06** | Dispatch context functions (`market.order_dispatch_context`, `errands.errand_dispatch_context`) only require any authenticated account and return participant IDs/state/areas for arbitrary request UUIDs. `DB-EP04-02`. | Migrations `20261223000500/000600` functions. | **Recorded residual — owner market/errands/logistics + Database.** Restrict to participant/assigned-provider/dispatch relationship or worker-safe projection; add non-party/role deny probes before production/G4. Current callers are service-controlled and return only allowlisted fields; no direct client RPC exposed. |
| **M-07** | Logistics helper functions (`logistics.public_dispatch_provider_profiles`, `public_active_assignment_provider_ids`, `public_context_active_assignment`) have no caller-context check; `logistics.expire_due_dispatch_offers` granted to API role and `cancel_competing_dispatch_offers` lacks caller binding. `DB-EP04-06`. | `20261223000700...` function definitions/grants. | **Recorded residual — owner logistics + Database.** Restrict helpers/expiry/cancel to worker or caller-bound eligibility; add non-provider/non-worker deny probes before production/G4. No direct HTTP RPC currently exposes these functions; API-only grants. |
| **M-08** | Rating reveal functions (`market.reveal_due_order_ratings`, `errands.reveal_due_errand_ratings`) require only non-null account and accept null/foreign context, returning raw rating rows across contexts to an API-role caller. `DB-EP04-07`. | `20261224000300...` lines 724–908. | **Recorded residual — owner market/errands + Database.** Bind reveal to a participant/counterparty or a dedicated worker/system function returning only transitioned identifiers; add outsider/null-context probes before production/G4. Service only calls with caller order/errand context; no raw route. |
| **M-09** | Module-schema `SECURITY DEFINER` functions conflict with Database Rules §7.4/§11.5 (helpers outside `private`) across EP-04 schemas; mitigations: pinned `search_path`, revoke PUBLIC, API-only grants, definer-only policies, Data API disabled. `AR-EP04-062-02`. | Migrations with definer functions; Database Rules. | **Recorded residual — owner Architect/Founder.** Previously recorded at `EP-04-060` (`AR-EP04-060-04`); record formal deviation/ruling or migrate helpers to `private` before production/G4. Not silently waived. |
| **M-10** | Inherited runtime RLS bypass: staging API runtime DB role has `rolbypassrls = true`; EP-04 table RLS/policies/grants/probes pass under `hivorr_api` and service participant filters are second line, but RLS is not enforced at runtime. `SEC-EP04-062-05`, `AR-EP04-062-01` (carry-over), `C19` partial. | EP-04 entry record, evidence index C19/REQ-021, staging evidence. | **Carried partial / pre-production condition — owner Architect.** Not a new EP-04 defect and not fixed by EP-04. Remove BYPASSRLS/use constrained role or record approved compensating control before production/G4; re-run allow/deny probes. |
| **M-11** | Second-review remediation regression: new fee-config actor binding caused `scripts/e2e-ep04-seed.mjs` direct staging seed calls to fail (`current_user_id()` unset). `DB2-EP04-02`. | `scripts/e2e-ep04-seed.mjs` admin lookup/transaction. | **Remediated** by selecting `identity.users.account_id` and calling `platform.set_identity_context(accountId, userId)` in the seed transaction before privileged writes. Static verification only; staging seed not re-run in this review (pre-existing script guard makes any staging execution explicit). Focused database re-review **PASS WITH CONDITIONS** (record-only conditions corrected). |

### Low

| ID | Finding / specialist IDs | Disposition |
|---|---|---|
| **L-01** | Rider earnings page summary shown without page-scoped labelling (seller UI labels page summary). `CR-EP04-02`. | **Recorded residual — Frontend owner.** Align rider copy with seller page-summary wording; no authority defect. |
| **L-02** | `getRiderRatingStats` trusts caller-supplied `riderAccountId` in market/errands ratings services; only internal caller currently passes caller's own id, no controller route. `CR-EP04-03`. | **Recorded residual — server owner.** Assert/derive `riderAccountId === input.accountId`; latent reuse hardening. |
| **L-03** | Withdrawal authorizer hardcoded `payoutDestinationVerified: true` relied on downstream payout verification. `FIN-F5`. | **Remediated** in `earnings.service.ts` by querying `listVerifiedPayoutAccountIds` in transaction for `assertPayeeWithdrawEligibleInTransaction`; finance-earnings unit tests passed. |
| **L-04** | `pnpm test:gates` 41/41 seeded proofs cover many gates but not `test:db`, integration, worker, docs/format/lint/dependency/API smoke; wording "every blocking gate" overbroad. `TR-03`. | **Recorded residual / wording correction — test/tooling owner.** Narrow claim to proven gates or add seeded proofs for DB/integration gates; 41/41 result remains scoped. |
| **L-05** | POD confirmation-code table grants API update on `failed_attempts`, `locked_until`, `used_at`, `invalidated_at`; trigger shape checks but not monotonic/terminal guard; RLS limits to assigned rider/API; verification relies on service HMAC logic. `DB-EP04-08`. | **Recorded residual — logistics/Database.** Move transitions into security-definer functions or enforce monotonic/terminal guards; add reset/direct-use probes before production/G4. |
| **L-06** | Bidirectional finance↔admin schema coupling in definer functions (`admin.*` reads finance tables and finance calls admin helpers); accepted reuse of approval spine but ordering/ownership fragile. `AR-EP04-062-03`. | **Recorded residual — Architect.** Document dependency/ordering contract; no redesign recommended. |
| **L-07** | Worker bootstrap uses placeholder DI (`{} as unknown as ...`) for auto-release services; future paths using non-injected dependencies would fail at runtime. `AR-EP04-062-04`. | **Recorded residual — Architect/Implementation.** Use narrow release-only interfaces/optional typed dependencies. |
| **L-08** | `auto_release_last_reason` repeated denial audits for persistently ineligible auto-release rows can produce audit/outbox noise with backoff. `FIN-F6`. | **Informational — Finance/Architect.** No money effect; monitor operational noise. |
| **L-09** | Initial remediation migration filename `20261226000300_ep04_062_review_function_hardening.sql` failed migration naming lint (verb/module pattern). `DB2-EP04-01`. | **Remediated** by renaming to `20261226000300_finance_alter_ep04_review_hardening.sql` (final path; not applied to staging/production); `pnpm lint:migrations` PASS — 126 migrations checked (115 strict, 11 legacy). |
| **L-10** | DB permission-denial probes for reconciliation/fee config now hit the new context guard because session user differed from supplied actor; assertions only checked SQLSTATE 42501. `DB2-EP04-03`. | **Remediated** by setting matching no-permission identities before permission probes and asserting the specific permission-denied messages; mismatch probes kept separately; `pnpm test:db` PASS (126 migrations/probes). |
| **L-11** | Guard test env assertion was file-global rather than step-scoped. `NR2-01`. | **Remediated** in `tests/integration-ci-coverage.test.ts` by slicing the EP-04 CI step and asserting env+run within that step; unit test passes. |

### Informational / positive observations

- `AR-EP04-062-05` / `AR-EP04-062-06`: shared `src/components/commerce` narrow exception accepted (`FOUNDER-EP-04-054-2026-12-26`), confined and boundary-linted; confirmation-code deliveryId/SSE dependency accepted residual.
- `DB-EP04-09`: dispatch/eligibility lookup functions return boolean flags/IDs only; API-only grants; keep internal and consider worker/caller binding if threat model changes.
- `TR-EP04-061-04` / `TR-04`: staging test-mode/synthetic limits and visual determinism limitations are honestly disclosed; no overclaim found.

## 4. Deviations, partial criteria and residual-risk register

| ID | State | Missing / condition | Owner | Closing condition / review |
|---|---|---|---|---|
| **C18** | **Partial** (corrected from Met) | EP-04 mutations inspected emit in-transaction audit and key flows/tests assert audit rows, but EP-02 audit catalogue/coverage does not cover `market.*`/`errands.*`/`logistics.*` namespaces and `assertDeclared` skips undeclared actions; "missing event fails a test" is not true for all EP-04 namespaces. | Platform/audit + module owners | Complete catalogue + bidirectional coverage/shape enforcement or record compensating control before production/G4; review in `EP-04-062` second review / G5 |
| **C19** | **Partial** (unchanged) | Inherited staging API runtime role `rolbypassrls = true`; table RLS/policies/grants/probes and explicit service filters exist, but runtime RLS is not enforced. | Architect | Remove BYPASSRLS/use constrained role or record founder-approved compensating control before production/G4; re-run probes. |
| **M-01/M-02/M-06/M-07/M-08/M-09** | Medium residuals | Audit coverage/catalogue gap; partial-refund earnings representation; dispatch-context caller binding; logistics helper/expiry caller binding; rating-reveal context binding; module-schema definer convention conflict. | Respective owners as recorded in §3 | Correct or founder-accept with documented rationale/residual risk before G5/production/G4; not claimed fixed. |
| **Low residuals** | Recorded | L-01/L-02/L-04/L-05/L-06/L-07/L-08 (L-03/L-09/L-10/L-11 remediated) | Owners in §3 | Accept/record at G5; none is an unmitigated high. |
| **R1/R2 open** | `[OPEN]` | Retention numeric periods, KYC/AML applicability, consumer-protection terms, Mapbox cross-border/lawful basis, SMS vendor approval remain with founder/counsel. | Founder with counsel | No legal/compliance determination is made; remain `[OPEN]`. |
| **D-072-01** | Recorded limitation | Reviewer and specialist subagents are AI, not independent human/external assessors; no VAPT/external audit. | Founder | Founder G5 remains closure authority; make no independent-assurance claim. |
| **Staging limits** | Disclosed | Test-mode/synthetic staging data; no real money; dual-control control-host outcome not live-exercised by staging runner (repository tests cover); worker scaled to 1 for scan then idle; raw artifacts gitignored; no fresh staging E2E after review remediation migration. | Architect / Founder | Pre-production/G4 verification and staging re-run as required; no production claim. |

## 5. Positive controls confirmed

- Three-party invariants enforced in service transactions and DB constraints; self-dealing/self-accept refusal; non-party not-found and explicit service participant filters alongside RLS.
- Seller/logistics lane and KYC gates enforced with payee eligibility revalidation at funding/release/outcome/withdrawal; `tier_0` denied; withdrawal reuses EP-02 payout path with in-transaction authorizer.
- Deterministic `ep04-v1` split/arithmetic exact integer minor-unit, effective-dated configuration, fail-closed missing/ambiguous config, no code defaults, no float/client authority; property tests and staging invariant holds.
- Escrow/ledger funding/release balanced, locked and idempotent; dual-control disputes reuse existing admin approval spine with self-decision refusal; pre-dispatch refunds/post-dispatch dispute route; auto-release worker lease/backoff/starvation protection; staging reconciliation statements match.
- POD confirmation code hashed/keyed, recipient-only view, attempt lockout, CLEAN-only proof; tracking status-events only and participant-only; messaging participant sync and private attachments; notification templates pinned/idempotent.
- Forced RLS/policies/grants/probes on EP-04 tables; audit emissions in transactions; append-only audit/outbox; no secrets/production PII in evidence.
- Visual baseline 237/237 byte-identical, prior 96 unchanged, seeded 1px proof; route/import/boundary tests prove no out-of-scope flow.
- Remediation hardened security-definer functions (participant binding for settlement summary; session-user binding for fee config, reconciliation and commerce dispute control reads), wired all 18 EP-04 real-PostgreSQL suites into CI, added regression tests for earnings dual-control triggers, fail-closed dispute lookup, summary non-participant deny and actor mismatch.

## 6. Test adequacy and verification (actual results)

| Check | Result |
|---|---|
| Initial six-domain specialist reviews | Complete (four mandatory + `financial-systems-reviewer` + `database-reviewer`); initial verdicts: `code-reviewer` FAIL (H-01), `architecture-reviewer` PASS WITH CONDITIONS, `security-auditor` FAIL (H-02/H-03), `test-reviewer` FAIL (H-04 + TR-02 high), `financial-systems-reviewer` FAIL (H-01 + F2–F6), `database-reviewer` FAIL (H-02 + DB-02..09) |
| `pnpm test:db` (`DATABASE_URL` local Postgres 17) | **PASS** — all 126 migrations applied; schema/RLS/grants/function probes passed including new summary non-participant deny, fee-config actor-mismatch deny, reconciliation actor-mismatch deny |
| Targeted unit/contract tests | **PASS** — `tests/finance-earnings-service.test.ts`, `tests/integration-ci-coverage.test.ts`, and earnings integration rerun: 3 files, 15 tests passed after final PAYOUT_ACCOUNT_REQUIRED/PAYEE_NOT_ELIGIBLE compatibility fix |
| Targeted integration regression | **PASS** — `tests/finance-split-settlement-integration.test.ts`, `tests/commerce-disputes-integration.test.ts`, `tests/finance-earnings-service.test.ts`: 3 files, 27 tests passed (includes new fail-closed dispute lookup test and dual-control earnings assertions) |
| Full EP-04 integration suite | `pnpm test:integration:ep04` — final run **18 files / 83 tests passed** (118s) against PostgreSQL 17 after all regression additions |
| CI remediation | `.github/workflows/ci.yml` database job now runs `pnpm test:integration:ep04` with `IDENTITY_TEST_DATABASE_URL`; `package.json` script lists all 18 suites; step-scoped `tests/integration-ci-coverage.test.ts` guards script/CI wiring (TR-01). No commit/push/CI run performed; GitHub Actions execution of the new step remains a pre-production/G4 verification condition |
| Seeded gates | `pnpm test:gates` 41/41 proofs recorded by prior evidence; TR-03 notes scope does not include DB/integration/worker proofs |
| Staging evidence | EP-04-060 final release `1ef2cf9…` 233 PASS/0 FAIL + seed 8 PASS visual 237/237 (test-mode/synthetic only); no fresh staging E2E after review remediation migration; disclose |
| Typecheck/lint/boundaries/migrations | `pnpm typecheck` PASS; `pnpm lint` PASS (20 known baseline/0 new/0 stale); `pnpm lint:boundaries` PASS (364 workspace/161 frontend/10 servers); `pnpm lint:migrations` PASS (126; 115 strict, 11 legacy) |
| Full `pnpm test` | 224 files passed / 1 failed / 40 skipped; 1,964 tests passed / 1 failed / 248 skipped. Failure was `tests/logistics-tracking-stream-service.test.ts` heartbeat timing assertion under full-suite load; isolated rerun passed 5/5 tests. Not caused by remediation code (unrelated timing-sensitive test; disclose honestly). |
| Docs/format/secrets | Final `pnpm docs:check` **PASS** (5 phase plans, 159 allocated identifiers); `pnpm format:check` **PASS** (`OK — 563 changed file(s) formatted` after formatting 5 changed files); `pnpm security:secrets` **PASS** (`clean (1321 file(s) scanned)`). Link audit: evidence index 325 candidate paths / 323 resolved / 2 explicit future `EP-04-063` gaps / 0 unexpected missing; review record 21/21 resolved; execution record 20/20 resolved. Recorded in `execution-records/EP-04-062.md` §11. |
| Coverage | Not measured (QUA-20; no line-coverage gate) |
| Independent VAPT/external audit | Not performed |

## 7. Conclusion and residual risk

- **No Critical finding.** Confirmed High findings H-01–H-04 were remediated with code/migration/test/CI changes and local verification. All six second domain reviews returned **PASS WITH CONDITIONS** with no unresolved Critical/High/Blocking finding; database second-review follow-up items (migration filename lint, seed-script identity context, probe specificity, record sync) were corrected and the focused database re-review returned **PASS WITH CONDITIONS** (record-only conditions corrected). `C23` is **Met**; `C24` remains Unmet.
- **Medium/low residuals** are recorded with owners and closing conditions; none is an unmitigated High. `C18` is corrected to **Partial** for the audit catalogue/coverage gap (M-01); `C19` remains **Partial** for inherited runtime-role bypass.
- **`C24` remains Unmet:** `EP-04-063` founder G5 closure is not signed. This review is not closure.
- **No claim of secure, compliant, certified, audited, audit-ready or production-ready.** Staging evidence is test-mode/synthetic only; reviewer non-independence `D-072-01` applies.

## 8. Specialist review record and sign-off

Initial reviews (2026-12-26, read-only):
- `code-reviewer` — FAIL (first attempt step limit; completion session `ses_d4d972a66ffe5MKk5q82L851mm`) — CR-EP04-01 high; CR-EP04-02/03 low/info; positives confirmed.
- `architecture-reviewer` — PASS WITH CONDITIONS (completion session `ses_d4d972a47ffeb1c1pweLQ3osTB`) — AR-EP04-062-01–06 (C19 carry-over high/partial; definer convention medium; low/info).
- `security-auditor` — FAIL (session `ses_d4d972a43ffeRimOLpkDuebcp3`) — SEC-EP04-062-01/02 high; SEC-03/04 medium; SEC-05 C19 residual.
- `test-reviewer` — FAIL (completion session `ses_d4d972a40ffe7hjN0UB6227N2y`) — TR-01/TR-02 high; TR-03 low; TR-04 info.
- `financial-systems-reviewer` — FAIL (session `ses_d4da0c7c1ffegWIesNtIFASJSW`) — F1 high; F2/F3/F4 medium; F5 low; F6 info.
- `database-reviewer` — FAIL (completion session `ses_d4da0c7c2ffeZoiNhn4izy0QUq`) — DB-EP04-01 high; DB-02/03/04(low)/05/06/07/08/09 medium/low/info.

Second reviews (2026-12-26, read-only):
- `code-reviewer` — **PASS WITH CONDITIONS** (session `ses_d4d972a66ffe5MKk5q82L851mm`): CR-EP04-01 resolved with unit+real-PG regression; CR-02/03 accurately recorded residuals; no new high/medium. Conditions: remove stray test property (fixed), record final docs/format/secret checks (fixed by execution record sync).
- `architecture-reviewer` — **PASS WITH CONDITIONS** (session `ses_d4d972a47ffeb1c1pweLQ3osTB`): AR-EP04-062-01–06 verified resolved/recorded; remediation verified; no new high/medium. Conditions: add admin dispute actor-mismatch probe (fixed), final full integration rerun/record update (fixed), retain C19/C18 partial/residual conditions.
- `security-auditor` — **PASS WITH CONDITIONS** (session `ses_d4d972a43ffeRimOLpkDuebcp3`): SEC-EP04-062-01/02 highs and SEC-03/04/F5 fixed and verified; concurred TR-02 Medium reclassification and C18 Partial; no new high. Conditions: add admin dispute actor-mismatch probe (fixed), final test/docs/secret rerun recorded (fixed), keep C19/M-01 partial/residual conditions.
- `test-reviewer` — **PASS WITH CONDITIONS** (session `ses_d4d972a40ffe7hjN0UB6227N2y`): TR-01 fixed and verified; explicitly concurred TR-02 reclassification to Medium M-01; TR-03/TR-04 residuals accurate. Conditions: update execution record (fixed), step-scoped env guard (fixed), record green GitHub Actions run of new EP-04 integration step (not performed due no commit/push; tracked pre-production/G4 condition), retain M-01/C18 Partial.
- `financial-systems-reviewer` — **PASS WITH CONDITIONS** (session `ses_d4da0c7c1ffegWIesNtIFASJSW`): F1/F3/F4/F5 fixed and verified; F2/M-02 and F6 accurately recorded residuals; no new financial defect. Conditions: M-02 founder acceptance/remediation before G5, residual dispositions, staging reverification before production/G4.
- `database-reviewer` — first second review **FAIL** (session `ses_d4d830dbcffem7kbegsmBMu4lO`) for migration filename lint failure (DB2-EP04-01), seed-script fee-config identity regression (DB2-EP04-02), permission-probe specificity (DB2-EP04-03), and record/test-db sync (DB2-EP04-04); no unresolved DB high. All four corrected (migration renamed to `20261226000300_finance_alter_ep04_review_hardening.sql`, seed identity context set, probes made specific, record/execution record/test:db updated); focused database re-review **PASS WITH CONDITIONS** (same specialist, session `ses_d4d830dbcffem7kbegsmBMu4lO`; only record-only filename/docs-check alignment conditions `DB3-EP04-01/02`, corrected in this record/evidence index/execution record). Reviewer/architect/founder sign-off: founder task-completion approval `FOUNDER-EP-04-062-2026-12-26` recorded 2026-12-26; founder G5 is `EP-04-063`; not signed here.

## 9. Evidence appendix

- Remediation code/migration changes: `server/src/modules/finance/earnings.service.ts`, `server/src/modules/finance/split-settlement.service.ts`, `supabase/migrations/20261226000300_finance_alter_ep04_review_hardening.sql`, `package.json`, `.github/workflows/ci.yml`.
- Remediation tests/probes: `tests/finance-earnings-service.test.ts`, `tests/integration-ci-coverage.test.ts`, `tests/finance-split-settlement-integration.test.ts`, `tests/commerce-disputes-integration.test.ts`, `scripts/test-db-migrations.mjs`.
- Evidence/records: `documents/Task-Implementation/EP-04/EP-04-EVIDENCE-INDEX.md` (updated after review), `documents/Task-Implementation/EP-04/execution-records/EP-04-062.md`, `documents/Task-Implementation/EP-04/PHASE_EXECUTION_TRACKER.md`, `documents/Task-Implementation/EP-04/PHASE_OVERVIEW.md`.
- No production deployment, real money movement, production data or closure signature.
