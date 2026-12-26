# EP-02 Evidence Pack and Traceability Index

| Field | Value |
|---|---|
| **Artefact for** | `EP-02-071` — Phase evidence pack and traceability index |
| **Phase** | `EP-02` — Trust, Identity & Financial Integrity Engine |
| **Class** | `[REC]` |
| **Status** | `Verified` for the index itself; records the phase criteria, closure signature and dispositions |
| **Date** | 2026-12-20 |
| **Verified commit** | `730f1ab` — merge of PR #263 (`staging` `a132944`, carrying PR #259 implementation `ef0d193` and PR #261 docs) into `main` on 2026-12-19; implementation gates and PostgreSQL 17 database run verified at `ef0d193` on 2026-12-18 and main CI verified at `730f1ab`; later staging verification: verification review detail `46813f7`, inline-view fix `65bec6d`, VFD retirement `9b1c8a7`, docs evidence `fd90732`; `EP-02-070` control-review evidence verified on staging `00b4383` on 2026-12-20; fresh exit gate passed on staging `fd90732` on 2026-12-20 (§3). `main` is at `9e8f170`; production is untouched |
| **Green CI run** | **Pass** — main run <https://github.com/Oludammy2030/Hivorr/actions/runs/50458045613> at `730f1ab` (all jobs including secret and dependency scan, database migrations, tests, visual regression and build); PR #263 gate run <https://github.com/Oludammy2030/Hivorr/actions/runs/50457931156>; PR #259 run <https://github.com/Oludammy2030/Hivorr/actions/runs/50238037192> at `cb38b80`; prior baseline <https://github.com/Oludammy2030/Hivorr/actions/runs/49471937862> at `eba9b5e`, merged as `62cfe07`; later staging runs are recorded in §3 |
| **Staging digest** | `fd90732a9ec43e07e6395b77a47dd0efb2595e94` deployed and ready 2026-12-20 — docs evidence PR #289 (docs-only after VFD retirement `9b1c8a7`); staging runs `50608103950`/`50608103966`/`50608103980`/`50608103975` passed; `/v1/health/ready` at `2026-12-20T09:51:43.578Z` returned `status: ready`, `configuration: ok`, `database: ok`; fresh `pnpm e2e:exit-gate` run at `2026-12-20T09:49:56.894Z` passed with 12 `PASS` lines, 6/6 lanes and `database: ok`. Prior staging digest: `00b4383` (2026-12-20 exit gate and six real portal approvals verified), `b670959` (gate passed, review defect found and fixed), `a132944` (2026-12-19), `ef0d193` (2026-12-18) and `f6d133a` (2026-12-16) |

> This index does not turn an unmet criterion into a met one. **`C24` moved to met on 2026-12-20
> when the founder signed G5, and EP-02 is closed through G5 on staging evidence.** **`C14` is Not
> applicable - VFD retired** by the founder's 2026-12-20 decision ("we are not using vfd service
> again"): no VFD certification exists or will be sought, and Paystack is the sole active payment
> provider. **`C16` moved to met on 2026-12-20** when the founder's six real portal approvals on
> staging were verified (`EP-02-070` §5e). `C12` is met through founder decision 7 (ruled
> 2026-12-16) and `EP-02-051` (2026-12-18). `C3` and `C21` are met from the 2026-12-16 evidence
> and the later staging runs; `EP-02-072` is complete, so **`C23` is met**. The closure record
> `Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md` was signed by the founder on 2026-12-20
> after explicit written instruction; the residual risks, recorded deviations and partial
> work-package scope in its §4 are accepted or carried forward exactly as recorded there.
>
> A criterion without an artefact is unmet. A phase is not `Completed` because its tasks are
> `Completed` (phase plan §12); EP-02 is `Closed` through the founder's G5 signature.

---

## 1. Work-package evidence

Every EP-02 task has an execution record at
`documents/Task-Implementation/EP-02/execution-records/EP-02-<nnn>.md`. The table records status and
the record that carries the evidence; §2 maps the phase criteria to the artefacts inside them.

| ID | Title (short) | Status | Record |
|---|---|---|---|
| `001` | Entry gate closure and decision register | `COMPLETED` (partial start) | `EP-02-001.md` |
| `002` | Shared contracts, capability inputs, error semantics | `COMPLETED` | `EP-02-002.md` |
| `010` | Verification schema, lane registry, constraints | `COMPLETED` | `EP-02-010.md` |
| `011` | Lane state machines and submission domain | `COMPLETED` | `EP-02-011.md` |
| `012` | Evidence storage, scanning and signed access | `COMPLETED` | `EP-02-012.md` |
| `013` | Verification submission and status API | `COMPLETED` | `EP-02-013.md` |
| `014` | KYC tier model and financial gating inputs | `COMPLETED` | `EP-02-014.md` |
| `015` | Control review integration, immutable decision | `COMPLETED` | `EP-02-015.md` |
| `016` | Verification override and dual control | `COMPLETED` | `EP-02-016.md` |
| `020` | Taxonomy registry schema and hierarchy domain | `COMPLETED` | `EP-02-020.md` |
| `021` | Taxonomy administration API and control UI | `COMPLETED` | `EP-02-021.md` |
| `022` | Taxonomy seed data and read contracts | `COMPLETED` | `EP-02-022.md` |
| `030` | Finance schema, ledger accounts and RLS | `COMPLETED` | `EP-02-030.md` |
| `031` | Posting engine and double-entry invariants | `COMPLETED` | `EP-02-031.md` |
| `032` | Wallet derived views and statement read model | `COMPLETED` | `EP-02-032.md` |
| `033` | Escrow account model and state machine | `COMPLETED` | `EP-02-033.md` |
| `034` | Money idempotency and provider reference model | `COMPLETED` | `EP-02-034.md` |
| `035` | Financial limits, KYC gating, capability enforcement | `COMPLETED` | `EP-02-035.md` |
| `036` | Dispute case record and evidence linkage | `COMPLETED` | `EP-02-036.md` |
| `040` | PaymentProvider port and adapter contract | `COMPLETED` | `EP-02-040.md` |
| `041` | VFD authentication and resilience client | `COMPLETED` | `EP-02-041.md` |
| `042` | VFD collections adapter | `IN PROGRESS` (Paystack collections in force; VFD retired 2026-12-20) | `EP-02-042.md` |
| `043` | VFD payouts adapter | `IN PROGRESS` (partial; dormant after VFD retired 2026-12-20) | `EP-02-043.md` |
| `044` | VFD webhook intake, raw storage, dedupe | `IN PROGRESS` (Paystack webhook proven; VFD retired 2026-12-20) | `EP-02-044.md` |
| `045` | VFD sandbox certification and settlement evidence | `PENDING` (VFD retired 2026-12-20; not applicable) | - |
| `050` | Payout account binding, encryption, name enquiry | `IN PROGRESS` (partial) | `EP-02-050.md` |
| `051` | Payer-name match rule and manual review path | `COMPLETED` | `EP-02-051.md` |
| `052` | Deposit posting and idempotent ledger flow | `COMPLETED` | `EP-02-052.md` |
| `053` | Payout execution workflow and dual control | `IN PROGRESS` | `EP-02-053.md` |
| `054` | Payout eligibility gate in service and RLS | `COMPLETED` | `EP-02-054.md` |
| `055` | Reconciliation job and exception reporting | `COMPLETED` | `EP-02-055.md` |
| `056` | Financial audit coverage and traceability | `COMPLETED` | `EP-02-056.md` |
| `060` | Verification centre UI | `COMPLETED` | `EP-02-060.md` |
| `061` | Wallet and payout account UI | `COMPLETED` | `EP-02-061.md` |
| `062` | Financial action dialogs and deny-state UX | `COMPLETED` | `EP-02-062.md` |
| `063` | Visual regression and responsive verification | `COMPLETED` | `EP-02-063.md` |
| `070` | E2E suite and staging verification | `COMPLETED` (VFD leg retired 2026-12-20) | `EP-02-070.md` |
| `071` | This index | `COMPLETED` for the artefact | `EP-02-071.md` |
| `072` | Phase security and quality review | `COMPLETED` | `EP-02-072.md` |
| `073` | G5 phase closure record | `COMPLETED` — founder G5 signed 2026-12-20; `C24` met; EP-02 closed | `EP-02-073.md` |

## 2. Phase completion criteria

Phase plan §12. Status is **Met**, **Partial** (with what is missing), or **UNMET**.

| # | Criterion | Artefact | Status |
|---|---|---|---|
| **C1** | Entry gate satisfied | `execution-records/EP-02-001.md` (EP-01 G5 signed 2026-11-15; partial-start decision); `EP-02-ENTRY-RECORD.md` decision register | **Met** |
| **C2** | Six lanes implemented | `tests/ep02-contracts.test.ts` — "owns the six independent lanes and the approved states"; `tests/verification-lane-domain.test.ts` — "allows every approved pair and refuses the rest"; `scripts/test-db-migrations.mjs` transition-matrix probe (49 state pairs) | **Met** |
| **C3** | Lane independence proven | One row per `(account_id, lane)` with the partial unique index `verification_submissions_active_lane_idx` (`20261127000100_profile_add_verification_lanes.sql:109`); single-submission updates; `tests/capability-registry.test.ts:105` derives capability per lane; `scripts/test-db-migrations.mjs` table-driven cross-lane probe: for each of the six lanes and both reviewer outcomes (`approve`, `reject`), it decides lane X through `admin.record_verification_decision` and re-reads all six lane states, asserting only X moves to `APPROVED`/`REJECTED`, every other lane keeps its prior state, and exactly one decision row is written for X (12 cases; the suite **OK** on PostgreSQL 17, 2026-12-16) | **Met** — structural per-lane rows and a table-driven decide-then-re-read proof |
| **C4** | One active submission enforced | `scripts/test-db-migrations.mjs` — "one active submission per lane is enforced" (`23505`) and "a rejected attempt frees the lane for resubmission"; the partial unique index itself | **Met** |
| **C5** | Decisions immutable | DB probes — "verification decisions are append-only" (`update` refused) and `verification_decisions: ["SELECT"]` grant at `test-db-migrations.mjs:644`; `tests/audit-trace-integration.test.ts` (append-only audit log, update/delete/truncate refused) | **Met** |
| **C6** | Evidence private | `tests/verification-evidence-service.test.ts` — signed read audits the grant, another account's evidence is not revealed, bad digest/size/media refused, 21st file refused; `tests/storage-r2.test.ts`; live upload → scan → submit recorded in `EP-02-012`/`013` | **Met** |
| **C7** | KYC gating proven | `tests/tier-gates-integration.test.ts` — `tier_0` deposit refused, over-cap deposit blocked with the KYC-upgrade hold and audit row, within-cap deposit blocked while held, withdrawal caps, direct tier write and account update refused; `tests/finance-limits.test.ts`; `tests/wallet-tier-zero.test.tsx`; the exit gate asserts both `tier_0` deny branches on staging | **Met** |
| **C8** | Ledger balances | `tests/ledger-engine.test.ts` — "property: every generated balanced entry is accepted and nets to zero", reversal inversion, decimal round-trip, unbalanced/mixed-currency refusal; deferred balance invariant in the finance schema | **Met** |
| **C9** | Ledger append-only | DB probes — "postings are append-only", "journal entries are append-only" (`test-db-migrations.mjs:1282`, `:1290`); `tests/ledger-service.test.ts` reversal path | **Met** |
| **C10** | Idempotency proven | `tests/ledger-idempotency.test.ts` (key scoped by account, formatting and posting order normalised); `tests/idempotency.test.ts`; `tests/finance-payout-request.test.ts` — "replays the same idempotency key without a second request"; provider-reference replay | **Met** |
| **C11** | Provider-agnostic | `tests/payment-provider.test.ts` — "keeps VFD out of the domain and ledger", contract suite against the fake; `tests/support/payment-provider-contract.ts`; Paystack adapters implement the same port; `tests/module-boundaries.test.ts` | **Met** |
| **C12** | Payer match proven | Founder decision 7 ruled 2026-12-16 (`EP-02-ENTRY-RECORD.md` §3 row 7 and §4B.4): only verified `identity.accounts.legal_name` through `IdentityService`, NFKC/trim/collapse/uppercase then token-multiset exact match (order ignored, duplicates counted, punctuation/titles preserved, no fuzzy/initial/partial), precedence `payer_name_missing` → `legal_name_missing` → exact. `server/src/modules/finance/payer-name-match.ts`; `tests/payer-name-match.test.ts` (normalisation, ordering, duplicates, punctuation/titles, initials/partial/near miss, missing inputs and raw preservation); `tests/finance-deposit-posting.test.ts` (matched posts with match audit, reordered accepts, mismatch/missing payer/missing legal block and queue one review with rejected audit, no ledger/eligibility call on denial, failed replay returns stored reason, pre-migration names backfilled, missing `sender_name` queues `payer_name_missing`); `tests/paystack-collections.test.ts` (no email fallback); `scripts/test-db-migrations.mjs` (columns, check constraints, narrow update grants, partial unique index, security-definer `finance.queue_deposit_review`, invalid reason `22023`, foreign account `P0002`, posted/payout/failure conflicts `23514`, idempotent case/event/links and stored reason); `supabase/schema-baseline.txt` regenerated (7 additions, re-snapshot `no schema change`); `execution-records/EP-02-051.md`; promoted to `main` in PR #263 (`730f1ab`) on 2026-12-19 | **Met** - decision ruled and implementation proven by unit tests and PostgreSQL 17 database probes on 2026-12-18; main promotion verified by branch guard and CI on 2026-12-19 |
| **C13** | Payout gate proven twice | Service: `tests/finance-payout-request.test.ts` (below-tier, unbound, unverified, held, over-balance, denied limit) and `tests/finance-payout-account.test.ts` (name mismatch, cap, encryption). RLS: `scripts/test-db-migrations.mjs` probes for eligible, disabled, unbound, mismatched, `tier_0` and held destinations | **Met** |
| **C14** | VFD certified | None. `EP-02-045` was never certified and VFD is retired by the founder's 2026-12-20 decision ("we are not using vfd service again"); Paystack is the sole active provider | **Not applicable - VFD retired** |
| **C15** | Reconciliation proven | `tests/finance-reconciliation.test.ts` — clean run, seeded mismatch with both amounts and difference, provider-only, ledger-only, duplicate reference, status/direction disagreement, unreadable amount, owner attribution, completion race; live runs `01a26f0c-…` (mismatch 211.0000 provider vs 100.0000 ledger), `01a26f0e-…` (211/211), `01a26f33-…` (261/261) | **Met** |
| **C16** | Control review proven | Dual control and no self-approval: `tests/approvals.test.ts`, `tests/admin-authorization.test.ts`, `tests/control-p0-matrix.test.ts`, `tests/verification.test.ts` (approve/refuse/request-information). Real portal review on staging `00b4383` (2026-12-20): PR #275 (`dfe0712`) fixed the blocking `SUBMITTED -> UNDER_REVIEW` claim inside `admin.record_verification_decision` (migration `20261220000100`), and `admin@hivorr.com` signed in at `control-staging.hivorr.com` through Cloudflare Access + TOTP and approved six fresh cases (`CASE-84DF3893B` trade, `CASE-04E08AC46` identity, `CASE-44B8E8B91` kyc, `CASE-04CB4BF24` seller, `CASE-B4487BF20` logistics, `CASE-B4A48863F` business). Staging verification: six `approved`/`DECIDED` reviews, six submissions and lane cases `APPROVED` with `frozen_at`, six `UNDER_REVIEW -> APPROVED` decisions with one evidence ID each, account tier `tier_0 -> tier_1` on the `kyc` approval, six `verification.approved` audit rows (`actorType=admin`, `actorAudience=control`, `capability=admin.verification.review`, `actorRoleKeys=["founder"]`); `EP-02-070` §5e | **Met** — real six-lane portal review recorded and verified; reject/request-information proven by tests and PostgreSQL 17 DB probes, not a second live portal run |
| **C17** | Taxonomy admin-configurable | `tests/taxonomy-domain.test.ts` (hierarchy, cycles, cross-taxonomy, attributes); `tests/taxonomy-admin-contract.test.ts` (version-safe updates, enum values); `tests/taxonomy-read-contract.test.ts`; DB probes that add profession/product nodes and typed attributes and reject duplicate, orphan, cross-level and misplaced nodes; audit catalogue covers the admin actions. Nodes are rows, so a new vertical needs no deploy | **Met** |
| **C18** | Audit complete | `tests/audit-coverage.test.ts` — no undeclared action emitted, no declared action without an emit site, every action declared once, every action has target/reason/prior-state, capability-authorised actions declare a real capability; `tests/audit-enforcement.test.ts`; `tests/audit-trace-integration.test.ts` (31-action catalogue, correlation trace) | **Met** |
| **C19** | Visual identity preserved | `visual/slice-baseline/` (9 PNGs + manifest) compared by `scripts/slice-e2e.mjs` + `scripts/visual-diff.mjs` at `--threshold 0 --pixel-tolerance 2`; `scripts/slice-screen-parity.mjs` proves sign-in parity with the prototype; two captures on 2026-12-15 were bit-identical and matched the baseline | **Met** |
| **C20** | No marketplace flow | `tests/openapi-route-coverage.test.ts` — every controller route documented and nothing else; `tests/module-boundaries.test.ts` (ten modules, activity modules without code, finance tables only in approved migrations); `tests/bundle-targets.test.ts`; `tests/backend-target.test.ts` | **Met** |
| **C21** | Staging E2E green | Fresh `pnpm e2e:exit-gate` on current deployed staging `fd90732a9ec43e07e6395b77a47dd0efb2595e94` (2026-12-20): 12 `PASS` lines, 6/6 lanes submitted with clean documents, `database: ok`, digest read from `GET /v1/health/ready`; `artifacts/e2e/exit-gate-digest.json` records `ranAt: 2026-12-20T09:49:56.894Z`, account `e2e-exit-1797759898699@example.test`, `submitted: 6` (gitignored). Earlier green runs: `f6d133a` (2026-12-16), `e9df5b3`, `b670959` and `00b4383` (2026-12-20). Gate `NOTE`s: deposit sub-check needs founder-held `PAYSTACK_SECRET_KEY_TEST` (deposit path proven end to end in `EP-02-070` §5b), control-review MFA account (real founder portal approvals recorded under C16), and VFD wording that still says parked (superseded by the 2026-12-20 retirement) | **Met** - run against the recorded deployed digest; `070` is `COMPLETED` (VFD retired 2026-12-20) |
| **C22** | Quality gates honest | CI run `49430967977`: install, typecheck, lint/format, unit/contract/policy, database migrations, openapi diff, secret/dependency scan, seeded-failure gate proofs, build, visual regression — all pass; `pnpm test:gates` **27/27** seeded-failure proofs, including the visual gate at its wired tolerance | **Met** |
| **C23** | Review complete | `EP-02-072-REVIEW.md` — method, checklist, findings by severity, deviations, residual risks and no unmitigated critical/high; `execution-records/EP-02-072.md`; `tests/wallet-api.test.ts`; `tests/finance-payout-execution.test.ts` ("serialises a reserve per account before reading the balance"); `scripts/ep02-payout-race-proof.mjs` | **Met** — review complete; `H-01` (concurrent overdraw) and `M-01` (missing wallet rate limit) were found and mitigated; the reviewer is not independent (`D-072-01`) |
| **C24** | Closure signed | `EP-02-G5-CLOSURE.md` — founder G5 signature recorded 2026-12-20 (§6; approval source is the explicit written founder instruction in the implementation session); `execution-records/EP-02-073.md` | **Met — G5 signed 2026-12-20** |

**Tally:** 23 met, 0 partial, 1 not applicable (C14 - VFD retired), 0 unmet. **EP-02 is closed through G5 on staging evidence (2026-12-20).**

## 3. Run and probe index

| Purpose | Evidence |
|---|---|
| Green PR run for the `072` review and this index | <https://github.com/Oludammy2030/Hivorr/actions/runs/49471937862> (`eba9b5e`) |
| Green PR run for the `071` index | <https://github.com/Oludammy2030/Hivorr/actions/runs/49430967977> (`b54ca94`) |
| Green PR runs for the UI closures | `49427943905` (`EP-02-061`), `49429963202` (`EP-02-062`), `49426516605` (`EP-02-060`) |
| Seeded-failure proofs | `pnpm test:gates` — **27/27**, 2026-12-15 |
| Unit, contract, policy tests | `pnpm test` — **913 passed**, 129 skipped, 2026-12-15 (`072` adds the rate-limit and lock-order tests) |
| Database suite | `node scripts/test-db-migrations.mjs` — **OK** on PostgreSQL 17, 2026-12-16; every migration and probe, including the table-driven `C3` cross-lane probe (6 lanes × 2 outcomes = 12 cases) |
| Lane independence probe | `scripts/test-db-migrations.mjs` — for every lane and both reviewer outcomes, decides lane X and re-reads all six lane states; only X moves and one decision row is written; passed 2026-12-16 |
| Payout race proof | `node scripts/ep02-payout-race-proof.mjs` — unlocked `-100.0000`, locked `0.0000`, 2026-12-15 |
| Slice and visual gate | `pnpm test:slice` (24 checks × 375/768/1280); `visual:check: no visual change` twice on 2026-12-15 |
| Staging deployment | run `49806098948`, digest `f6d133a`, health `ready` (previous: run `49206653281`, `ff497f8`) |
| Staging exit gate | `EP-02-070` record §5c: `pnpm e2e:exit-gate` against `f6d133a`, 2026-12-16 — 12 `PASS` lines, 6/6 lanes, database ok, digest read from `/v1/health/ready`; `artifacts/e2e/exit-gate-digest.json` (`ranAt: 2026-12-16T13:35:08.590Z`) and `exit-gate.png` (gitignored) |
| Live withdrawal header gate | `scripts/e2e-probe-withdraw-header.mjs` via `staging.hivorr.com/api`: `400 VALIDATION_FAILED` without `Idempotency-Key`, `403 PAYOUT_ACCOUNT_REQUIRED` with it |
| Live deposit | real Paystack test charges delivered and posted once; wallet `261.0000`; DVA `1238461260` |
| Reconciliation | `01a26f0c-…` mismatch, `01a26f0e-…` and `01a26f33-…` matched |
| Payer-name rule and review queue | `pnpm test` (2026-12-18) — 112 files passed, 17 skipped; 933 tests passed, 129 skipped; `tests/payer-name-match.test.ts`, `tests/finance-deposit-posting.test.ts`, `tests/paystack-collections.test.ts` pass |
| Payer-name database probes | `DATABASE_URL=… pnpm test:db` on PostgreSQL 17 (2026-12-18) — **OK**, 83 migrations applied; new columns, constraints, grants, partial index, security-definer function, reason/ownership/state denials and idempotent case/event/links proved |
| Payer-name schema baseline | `pnpm migrations:apply` on fresh `hivorr_schema_snapshot_051` (83 applied); diff `0 removed, 7 added`; baseline replaced; re-snapshot `db:diff --fail-on-change` — **no schema change** |
| EP-02-051 local gates | `pnpm format:check` (14 files), `pnpm typecheck`, `pnpm lint` (0 new), `pnpm lint:migrations` (83 checked), `pnpm lint:boundaries` (195 files / 10 modules), `pnpm docs:check` (3 plans / 93 identifiers), `pnpm security:deps` (2 moderate below high gate), `pnpm install --frozen-lockfile`, `pnpm build` — **Pass** on 2026-12-18 |
| Payer-name PR CI finding | PR #259 run `50236557305` at `f4bfd15`: implementation gates passed; `secret and dependency scan` failed on critical Vite advisory `GHSA-p4f5-76q4-ffq7` against 6.4.5. Remediated without bypass: Vite bumped to patched 6.4.6 (published 2026-11-09) in `package.json` and the three workspace apps; lockfile regenerated; `pnpm install --frozen-lockfile` and `pnpm security:deps` pass; local gates and `pnpm build` rerun pass. Recorded in `execution-records/EP-02-051.md` §7.1 |
| EP-02-051 PR CI | PR #259 run <https://github.com/Oludammy2030/Hivorr/actions/runs/50238037192> at `cb38b80` — **all pass**: install (frozen lockfile), lint/format, typecheck, unit/contract/policy, database migrations, secret and dependency scan, openapi diff, seeded-failure gate proofs, visual regression, build, `ci-complete` |
| EP-02-051 staging deploy | PR #259 merged to staging as `ef0d193`; staging gate run `50238467673` and Fly deployment run `50238467796` passed; `GET /api/v1/health/ready` at 2026-12-18T06:18:35.037Z returned `releaseSha: ef0d1931a7c9e9ea874c2262917d76bd5f14447a`, `status: ready`, `configuration: ok`, `database: ok` |
| EP-02-051 staging evidence promotion | PR #261 merged to staging as `a132944`; CI run `50239627667`, Protected branch guard `50239627418`, staging gate `50239627684` and Fly `50239627471` all passed; health `ready`, `database: ok` |
| Main-change gate policy remediation | `pull_request_target` run `50240098032` at `a132944` ended `startup_failure` under policy `19410`; on 2026-12-19 policy `19410` excluded `main-change-gate.yml` and policy `36110` allows only `pull_request_target` and `issue_comment` for that workflow; read-back verified |
| Main-change approval recheck defect | Rechecks `50457515959` and `50457663712` failed on the `branch=main` workflow-run lookup; issue #264 approval comment `7862804408` at `2026-12-19T07:03:29Z` verified for head `a132944`, gate run `50456884662` manually rerun and passed; fixed in `scripts/lib/main-approval-gate-runs.mjs` with `pnpm test:main-approval` **39/39** checks |
| EP-02-051 main promotion | PR #263 (`staging` → `main`) approved on issue #264, gate run `50457931156` passed, merged at `2026-12-19T07:07:38Z` with `--match-head-commit a132944c39779e485cb24c650b3f2a6ccb40c206`; merge commit `730f1ab73938fe5a2cd8797e3bd6a9008495a543` |
| Main post-merge gates | Protected branch guard run `50458045608` passed `verify merged pull request` and `verify main change founder approval`; main CI run `50458045613` at `730f1ab` passed all jobs; production remained untouched at `143cb3f` |
| Main-change recheck fix validation | `pnpm test:main-approval` **39/39**; `pnpm format:check`, `pnpm docs:check`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm typecheck`, `pnpm test:gates` **27/27**, `pnpm test` (112 files / 933 tests passed) on 2026-12-19 |
| Main-change issue close lifecycle | Open approved issues #258, #264 and #268 closed as completed on 2026-12-19; `scripts/lib/main-approval.mjs`, `scripts/main-change-issue.mjs` and `scripts/recheck-main-approval.mjs` close approved issues and reopen when approval is invalid; `pnpm test:main-approval` **44/44**; `pnpm test:gates` **27/27**; `pnpm format:check`, `pnpm docs:check`, `pnpm lint` (20 baseline / 0 new), `pnpm lint:boundaries` (195 files / 10 modules), `pnpm typecheck`, `pnpm test` (112 files / 933 tests passed; 17 files / 129 skipped) on 2026-12-19 |
| Main-change lifecycle promotion | PR #271 (`staging` → `main`) at head `53ce067e095fb8cae948dd65c7cb3043c787a9ca`; founder approval comment `7863510384` on issue #272 at `2026-12-19T07:59:06Z`; recheck run `50462645243` and gate run `50462204580` passed; merged at `2026-12-19T08:00:43Z` with `--match-head-commit 53ce067e095fb8cae948dd65c7cb3043c787a9ca` as `9e8f1704b0ddc320156dcccec858581bccb8613f` |
| Approval issue #272 closure | Closed as completed with comment `7863534909`; live auto-close applies to approval issues created after the fix reached `main` |
| Main-change lifecycle post-merge gates | Protected branch guard run `50462800925` at `9e8f170` passed `verify merged pull request` and `verify main change founder approval`; main CI run `50462800875` passed all jobs including database migrations, secret and dependency scan, tests, visual regression and build; production remained untouched at `143cb3f` (`ready`, configuration `ok`, database `ok`) |
| Staging exit gate `b670959` | `EP-02-070` §5d — 2026-12-20: 12 `PASS` lines, 6/6 lanes submitted, database ok, digest read from `/v1/health/ready`; `artifacts/e2e/exit-gate-digest.json` (`ranAt: 2026-12-20T05:21:55.661Z`, account `e2e-exit-1797743851731@example.test`); six pending review cases, each `SUBMITTED` with one CLEAN evidence record |
| Review-decision `SUBMITTED` fix validation | 2026-12-20: migration `20261220000100_admin_alter_verification_decision_submitted.sql`; `pnpm test:db` PostgreSQL 17 **OK** (84 migrations, direct-`SUBMITTED` approve/tier/reject probes without manual state update); `db:diff --fail-on-change` **no schema change**; `pnpm test` 112 files / 933 passed (129 skipped); `pnpm vitest run tests/verification.test.ts` 3/3; `pnpm lint:migrations` 84 checked; `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm format:check`, `pnpm docs:check` pass |
| Review-decision fix promotion and staging deploy (`00b4383`) | PR #275 (`fix/ep-02-070-review-from-submitted`, commit `dfe0712`) PR CI run <https://github.com/Oludammy2030/Hivorr/actions/runs/50586755740> passed; merged as `00b4383031433e0c0ce782fbe1a69d8c0179d8bd`; staging runs `50587032325` (Protected branch guard), `50587032374` (CI), `50587032349` (Staging deployment gate) and `50587032338` (Staging Fly deployment) all passed; `/v1/health/ready` at `2026-12-20T05:43:30.328Z` reported `releaseSha: 00b4383031433e0c0ce782fbe1a69d8c0179d8bd`, `status: ready`, `configuration: ok`, `database: ok` |
| Staging exit gate `00b4383` | `EP-02-070` §5e — 2026-12-20: 12 `PASS` lines, 6/6 lanes submitted, database ok, digest read from `/v1/health/ready`; `artifacts/e2e/exit-gate-digest.json` (`ranAt: 2026-12-20T05:50:33.090Z`, account `e2e-exit-1797745472945@example.test`); six fresh pending review cases `CASE-04E08AC46`, `CASE-44B8E8B91`, `CASE-84DF3893B`, `CASE-04CB4BF24`, `CASE-B4487BF20`, `CASE-B4A48863F`, each `SUBMITTED` with one CLEAN evidence record |
| Real control-portal review on staging | `EP-02-070` §5e — founder signed in at `control-staging.hivorr.com` as `admin@hivorr.com` (Cloudflare Access + TOTP) and approved all six fresh cases from `2026-12-20T06:02:09.443Z` to `06:07:51.033Z` (reason `satisfy` on each). A first completion confirmation was checked and rejected because nothing had reached staging (all six still pending, zero decisions, no admin audit row, session or API request after `05:50:56Z`); after the retry all six verified: `approved`/`DECIDED` reviews, `APPROVED` submissions and lane cases with `frozen_at`, six `UNDER_REVIEW -> APPROVED` decisions with one evidence ID each, account tier `tier_0 -> tier_1` on the kyc approval, six `verification.approved` audit rows with actor `admin@hivorr.com`, audience `control`, capability `admin.verification.review`, role `founder` |
| Control verification review detail (founder-requested follow-up, not an EP-02 criterion) | PR #279 - implementation `8abc7497adde3ccc433d0c38570796607851c049` merged to `staging` as `46813f78f5ef65de86b6e91c0aa500a5a126ddb6`; PR CI run `50594644640` green; staging runs `50594909966` (guard), `50594910076` (CI), `50594910018` (Fly deployment), `50594910011` (deployment gate) green; `/api/v1/health/ready` at `2026-12-20T07:13:44.245Z` returned `status: ready`, `configuration: ok`, `database: ok`, `releaseSha: 46813f78f5ef65de86b6e91c0aa500a5a126ddb6`; local PostgreSQL 17 suite OK (85 migrations, all probes), `pnpm test` 114 files / 948 passed, schema diff `0 removed / 3 added` then `no schema change`; read-only staging database probe confirmed the migration applied, three `security definer` functions with `search_path=""`, `hivorr_api` execute only (`public`/`hivorr_readonly` false), detail/evidence/clean resolver working, outsider `42501`, zero grant audit rows before any portal read; **not claimed**: live control-portal click-through and 375/768/1280 browser run (requires founder session) - recorded in `execution-records/EP-02-VERIFICATION-DETAIL-IMPACT-NOTE.md` 3-4. Does not change the 22 met / 0 partial / 2 unmet tally |
| Control verification inline-view follow-up (founder-requested fix, not an EP-02 criterion) | Founder reported View appeared not to click and documents should be viewed rather than downloaded. Staging logs showed detail `GET` returned `200` at `07:25:58`, `07:26:05`, `07:26:11` UTC; root cause was the detail panel rendering below the queue off-screen. Fix (PR #283, implementation `80f7a71e66f15dbadcfa67a531314ce9c3a829e4`, merged to `staging` as `65bec6d08a189da133900ea266f091d7326a4776` at `2026-12-20T07:49:09Z`): detail renders above the queue and scrolls into view; applicant registration details and submission sit beside an in-portal **Document preview**; clean evidence reads sign `Content-Disposition: inline; filename="<server-generated>"` with explicit allowlisted media type and 300s expiry, rendered in a sandboxed iframe (`sandbox="allow-scripts"`, `referrerPolicy="no-referrer"`) or `<img>`; download control removed. Founder decision 2026-12-20: inline viewer with recorded SEC-15/AFS-FILE-04 deviation for PDF preview (compensating controls and residual risk in `EP-02-VERIFICATION-DETAIL-IMPACT-NOTE.md` §5). PR CI run `50598068328` green; staging runs `50598362820` (guard), `50598362747` (CI), `50598362725` (Fly deployment), `50598362718` (deployment gate) green; `/api/v1/health/ready` at `2026-12-20T07:53:06.555Z` ready with `releaseSha=65bec6d...`; deployed Pages bundle `/assets/index-DrVWi7fU.js` contains Applicant details/Document preview/View document and no Download document; deployed CSP has `frame-src https://*.r2.cloudflarestorage.com`, R2 in `img-src`, `object-src 'none'`. Local: Playwright harness with synthetic data verified detail in viewport after clicking View (last row of 8), auto preview iframe and one signed read request, no download button; `pnpm test` 114 files/953 passed; targeted 57 tests; local PostgreSQL 17 integration 10/10. **Not claimed:** live founder portal click-through and real browser PDF render through deployed CSP (requires founder session). No criterion or tally change (22 met, 0 partial, 2 unmet) |
| VFD retirement follow-up (founder decision, 2026-12-20) | Founder decision: "we are not using vfd service again" recorded in `EP-02-ENTRY-RECORD.md` §3 row 16 and §4B.5; impact note `execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md`. PR #287 (implementation `e18b4145d357d3bdebc787d886bc8d585f1d6ef9`) merged to `staging` as `9b1c8a7d2ded00f7572cfbc3efbc9d407fad0790` at `2026-12-20T09:24:00Z`; PR CI run `50605535739` green; staging runs `50607224094` (guard), `50607224016` (CI), `50607224050` (Fly deployment), `50607224012` (deployment gate) green; `/api/v1/health/ready` at `2026-12-20T09:27:52.217Z` ready with `releaseSha=9b1c8a7...`; read-only staging database check `active_provider=paystack`, `active_mode=test`; deployed control Pages asset `/assets/index-Dc92VwOP.js` contains `VFD is retired` / `Switch Paystack mode` and no `VFD (paused)` / `Switch provider`. Runtime: API refuses VFD selection (`400`), router fails closed without calling VFD, historical VFD adapter/config retained dormant. Records: `C14` **Not applicable - VFD retired** (not "Met"), tally 22 met / 0 partial / 1 not applicable / 1 unmet (`C24` closure signature); `EP-02-070` marked `COMPLETED`. Local: 5 targeted test files / 44 tests pass, full `pnpm test` 115 files / 954 passed, typecheck/lint/boundaries/format/docs/secret/build/bundles/openapi checks pass. **Not claimed:** live founder portal click-through of Payments page; `C24`/`EP-02-073` G5 closure remains unsigned and is the founder's separate signature act |
| Closure-preparation exit gate on `fd90732` | `EP-02-073` / `EP-02-070` re-gate — 2026-12-20: `pnpm e2e:exit-gate` against deployed staging `fd90732a9ec43e07e6395b77a47dd0efb2595e94` passed 12 `PASS` lines (registration, sign-in, activity, `tier_0` wallet lock, `tier_0` withdrawal refusal, six clean-document lane submissions, 6/6 lanes) with `database: ok`; artifacts `exit-gate-digest.json` (`ranAt: 2026-12-20T09:49:56.894Z`, account `e2e-exit-1797759898699@example.test`). `NOTE`s as recorded under C21; preparation gate only, no criterion/tally change at that point (the later founder G5 signature is recorded in the Closure signature row) |
| Closure record preparation (before signature) | `EP-02-073` — `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md` prepared unsigned 2026-12-20, consolidating the evidence index, review, 24 criteria (22 met, 0 partial, 1 not applicable C14, 1 unmet C24), residual risks, partial scope and EP-03 entry conditions; founder G5 signature and architect recommendation were pending at that point. `execution-records/EP-02-073.md` records the local gates; `C24` remained **UNMET** and EP-02 open until the founder's decision recorded in the Closure signature row |
| Closure signature | `EP-02-073` — founder signed G5 on 2026-12-20 by explicit written instruction ("close") in the implementation session, after accepting the `EP-02-072` residual risks as disclosed, acknowledging `D-072-01` with no second reviewer, confirming the SEC-15/AFS-FILE-04 inline PDF preview deviation as accepted, accepting the `EP-02-044` webhook deviation with the pre-public-launch durable replay/async condition, accepting the partial work-package scope as disclosed with statuses unchanged, keeping `PAYOUT_ACCOUNT_MAX_ACTIVE` `[OPEN]` fail-closed, and confirming retention/KYC-AML/provisional tier caps/unselected verification vendor carried open. Recorded in `EP-02-G5-CLOSURE.md` §6; `C24` **Met**; tally **23 met / 0 partial / 1 not applicable / 0 unmet**; EP-02 **Closed** through G5 on staging evidence. No production or `main` change |
| Refresh-loop code-review follow-up (F-01/F-02, 2026-12-25) | `EP-02-070` §4a.1 — both independent-review findings confirmed and marked **`COMPLETED`**: F-01 (Medium, single-flight microtask race) corrected by checking pending `followUp` before `!inFlight`; F-02 (Low, synchronous loader throw escaping synchronously) corrected with eager `try/catch` normalization to a rejected promise in `src/features/profile/verification/refresh-loop.ts`. Four regression tests added in `tests/verification-refresh-loop.test.ts` (both reaction orders, sync-throw recovery, eager invocation timing). Evidence: targeted `pnpm exec vitest run tests/verification-refresh-loop.test.ts` **10/10 passed** (6 existing + 4 new, Vitest v4.1.12); isolated original-`HEAD` check fails all four new behaviors (F-01 both orders `loads=3, maxActive=2`; F-02 both throw synchronously); `pnpm typecheck` **Pass**; `pnpm lint` **Pass** (20 known baseline, 0 new, 0 stale); second read-only `code-reviewer` static review verdict **PASS** scoped to F-01/F-02, with only a non-blocking pre-existing follow-up-rejection coverage note. No further code changes after this review; EP-02-070 remains `COMPLETED` and the phase tally is unchanged |

## 4. Unmet register

**No criterion is unmet as of 2026-12-20.** `C24` closure was closed on 2026-12-20 when the founder
signed `EP-02-G5-CLOSURE.md` through G5; EP-02 is **closed through G5 on staging evidence**. The
residual risks, accepted deviations, partial work-package scope and open decisions carried beyond
EP-02 remain recorded in `EP-02-G5-CLOSURE.md` §4 and are not unmet closure criteria.

`C14` was removed from this register on 2026-12-20 as **Not applicable - VFD retired**, following
the founder decision recorded in `EP-02-ENTRY-RECORD.md` §4B.5 and the impact note
`execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md`. No VFD certification exists and none is
claimed as "Met"; removing the row records that VFD is no longer an unmet blocker, not that a
sandbox certificate was produced.

`C16` was removed from this register on 2026-12-20: the review-decision defect exposed by the
`b670959` gate was fixed in migration `20261220000100` (PR #275, `dfe0712`, deployed as `00b4383`),
a fresh `00b4383` exit-gate run produced six new cases, and the founder's six real portal approvals
at `control-staging.hivorr.com` as `admin@hivorr.com` were verified on staging (`EP-02-070` §5e).
`EP-02-070` was marked `COMPLETED` on 2026-12-20 after control review was verified and VFD was
retired by the founder decision (the gate's deposit sub-check remains a documented `NOTE` because
the founder-held key is not in CI; the deposit path itself is proven end to end in `EP-02-070` §5b).

`C12` was removed from this register on 2026-12-18: founder decision 7 was ruled on 2026-12-16 and
`EP-02-051` implements the exact normalised token-multiset match, allow/deny audit, stored failure
reason and database-backed idempotent manual-review queue, proven by unit tests and PostgreSQL 17
probes (`execution-records/EP-02-051.md`). `EP-02-052` is also `COMPLETED` with the payer-name gate
integrated; over-cap recovery and the separate privileged manual-resolution action remain recorded
residuals.

`C23` was removed from this register by `EP-02-072`: the review ran, the record exists, and the two
findings it raised are mitigated. The reviewer is not independent (`D-072-01`); that is a limitation
on the review, not a missing review.

`C3` and `C21` were removed from this register on 2026-12-16: the table-driven cross-lane database
probe passed on PostgreSQL 17 (`node scripts/test-db-migrations.mjs` **OK**, 6 lanes × approve/reject
= 12 cases), and `pnpm e2e:exit-gate` passed against the deployed staging digest `f6d133a` with the
digest read from `/v1/health/ready` (12 `PASS` lines, 6/6 lanes, database ok). `EP-02-070` itself
was marked `COMPLETED` on 2026-12-20 after the six real portal approvals and the VFD retirement
decision; removing `C21` did not close `070`.

## 5. What this index deliberately does not claim

Phase plan §13 still holds: no marketplace transaction completes; escrow release, refund and dispute
outcomes are not proven (BD-D03); fees and splits are not computed; multi-currency and FX do not
exist; the platform is not production-ready (production runs `143cb3f` with an inert Paystack
configuration); VFD is retired by the founder's 2026-12-20 decision and no VFD behaviour or
certification is claimed; and KYC/AML applicability remains a counsel question. Verification and
wallet surfaces on staging run against real APIs, but no real money has moved.
