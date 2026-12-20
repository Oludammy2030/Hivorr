# EP-02 — Phase Execution Tracker
## Trust, Identity & Financial Integrity Engine

| Field | Value |
|---|---|
| **Phase** | `EP-02` |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-02 — Trust, Identity & Financial Integrity Engine.md` |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-ENTRY-RECORD.md` |
| **Tracker updated** | 2026-12-20 |
| **Phase status** | `Closed` — G5 signed by the founder on 2026-12-20; `C24` met; `C14` Not applicable - VFD retired; tally 23 met / 0 partial / 1 not applicable / 0 unmet; EP-02 closed on staging evidence (`EP-02-G5-CLOSURE.md`) |
| **Tasks total** | 40 |
| **Completed** | 34 |
| **In progress** | 5 |
| **Requires review** | 0 |
| **Blocked** | 0 |
| **Pending** | 1 |

> **Partial start (historical, 2026-11-15).** `EP-02-002` and the finance foundation (`030`–`036`) were eligible. Verification (`010`–`016`) was initially blocked on the KYC ladder and vendor. VFD adapter and dependent deposit/payout tasks were initially blocked on written VFD confirmation (VFD retired 2026-12-20). `EP-02-050`, `EP-02-043` and `EP-02-053` were founder-authorised for partial increments: binding/encryption/name enquiry, the documented payout adapter, and payout request/eligibility respectively. Current statuses are in the tracker table below.

> **Status rule.** A task moves to `COMPLETED` only when its task-specific DoD is satisfied and validated, and an execution record exists. Existing code is never sufficient on its own. A criterion without an artefact is unmet.

---

## 1. Tracker

| # | Task | Title | Dependencies | Status | Completed | Record |
|---:|---|---|---|---|---|---|
| 1 | `EP-02-001` | Entry gate closure and decision register | EP-01 G5; founder decisions | **COMPLETED** — partial start: EP-01 closed; pooled wallet/escrow model recorded; verification and provider scopes blocked | 2026-11-15 | `execution-records/EP-02-001.md` |
| 2 | `EP-02-002` | Shared contracts, capability inputs and error semantics | EP-02-001; EP-01-003; EP-01-034. | **COMPLETED** — lane/tier/ledger/payout contracts; capability states | 2026-11-15 | `execution-records/EP-02-002.md` |
| 3 | `EP-02-010` | Verification schema, lane registry and constraints | EP-02-002; EP-01-021/022/025. | **COMPLETED** — six lanes, cases, submissions, evidence references, business profile and append-only decisions with forced RLS; control-portal lane aligned | 2026-11-27 | `execution-records/EP-02-010.md` |
| 4 | `EP-02-011` | Lane state machines and submission domain | EP-02-010. | **COMPLETED** — transition table in domain and database, subject submission domain, review freeze, audit | 2026-11-27 | `execution-records/EP-02-011.md` |
| 5 | `EP-02-012` | Evidence storage, scanning and signed access | EP-02-010; EP-01 object-storage interface; R2 provisioning. | **COMPLETED** — storage, scanning and signed access built, deployed and verified on staging; the retention hold was re-scoped to `CP-035`/`CP-038` by `D-P0-4` | 2026-11-29 | `execution-records/EP-02-012.md` |
| 6 | `EP-02-013` | Verification submission and status API | EP-02-011, EP-02-012; EP-01-011/013. | **COMPLETED** — status/start/submit/withdraw plus evidence upload, contracted, rate-limited and idempotent; proven end to end on staging | 2026-11-29 | `execution-records/EP-02-013.md` |
| 7 | `EP-02-014` | KYC tier model and financial gating inputs | EP-02-010, EP-02-013; entry decision #6. | **COMPLETED** — CBN three-tier source, tier-based caps, KYC-upgrade hold, audited verifier assignment; all four named remainders closed with evidence (evidence ladder, verification-to-tier wiring, deposit-posting caller, DB integration tests in CI); the DB gate suite found and closed a self-escalation gap in the account-row grants | 2026-12-02 | `execution-records/EP-02-014.md` |
| 8 | `EP-02-015` | Control review integration and immutable decision record | EP-02-011/012/013/014; CP-016/017/019; `admin.verification` queue. | **COMPLETED** — submission opens a typed case; queue shows lane and evidence; decision moves lane, tier and record atomically | 2026-11-27 | `execution-records/EP-02-015.md` |
| 9 | `EP-02-016` | Verification override and dual control | EP-02-015; CP-020 approvals; CP-012 role administration. | **COMPLETED** — override request on the approvals spine; requester cannot approve; both actors and state recorded | 2026-11-27 | `execution-records/EP-02-016.md` |
| 10 | `EP-02-020` | Taxonomy registry schema and hierarchy domain | EP-02-002; EP-01-021/022/025; G0 ruling on depth. | **COMPLETED** — node/attribute schema, hierarchy triggers, RLS, domain | 2026-11-15 | `execution-records/EP-02-020.md` |
| 11 | `EP-02-021` | Taxonomy administration API, versioning and control UI | EP-02-020; CP-022 configuration; CP-012 roles. | **COMPLETED** — permission-gated API, audit, control screen | 2026-11-15 | `execution-records/EP-02-021.md` |
| 12 | `EP-02-022` | Taxonomy seed data and read contracts | EP-02-020, EP-02-021. | **COMPLETED** — shared read contract, active endpoint, no production seed | 2026-11-15 | `execution-records/EP-02-022.md` |
| 13 | `EP-02-030` | Finance schema, ledger accounts and RLS | EP-02-002; EP-01-021/022/025. | **COMPLETED** — append-only ledger, deferred balance invariant, encryption shape, owner-scoped RLS | 2026-11-18 | `execution-records/EP-02-030.md` |
| 14 | `EP-02-031` | Posting engine, double-entry invariants and property tests | EP-02-030. | **COMPLETED** — pure engine, property tests, transactional write path, in-transaction audit | 2026-11-18 | `execution-records/EP-02-031.md` |
| 15 | `EP-02-032` | Wallet derived views and statement read model | EP-02-031. | **COMPLETED** — security_invoker views, owner-scoped reads, keyset statement | 2026-11-18 | `execution-records/EP-02-032.md` |
| 16 | `EP-02-033` | Escrow account model and state machine | EP-02-031; BD-D03 for transition enablement. | **COMPLETED** — ledger-backed reservations; dispute enabled; release/refund disabled in domain and database | 2026-11-18 | `execution-records/EP-02-033.md` |
| 17 | `EP-02-034` | Money idempotency and provider reference model | EP-02-030, EP-02-031. | **COMPLETED** — claim/replay, account-scoped keys, provider reference replay and linking | 2026-11-18 | `execution-records/EP-02-034.md` |
| 18 | `EP-02-035` | Financial limits, KYC gating and capability enforcement | EP-02-014, EP-02-032, EP-02-034. | **COMPLETED** — configuration-only, founder-authorised; tier_0/unset deny; `014` partial | 2026-11-21 | `execution-records/EP-02-035.md` |
| 19 | `EP-02-036` | Dispute case record and evidence linkage | EP-02-030; CP-016, CP-017. | **COMPLETED** — admin-owned typed dispute, procedural statuses, audited evidence access; signed URL pending EP-02-012 | 2026-11-19 | `execution-records/EP-02-036.md` |
| 20 | `EP-02-040` | PaymentProvider port and adapter contract | EP-02-031, EP-02-034. | **COMPLETED** — provider-neutral port, typed errors, fake adapter, reusable contract suite | 2026-11-19 | `execution-records/EP-02-040.md` |
| 21 | `EP-02-041` | VFD authentication and resilience client | EP-02-040; VFD sandbox credentials. | **COMPLETED** — bounded token client, cache/refresh, retry/redaction, test/live mode guard | 2026-11-21 | `execution-records/EP-02-041.md` |
| 22 | `EP-02-042` | VFD collections adapter | EP-02-041, EP-02-050. | **IN PROGRESS** — Paystack collections adapter, DVA storage and owner endpoint built; VFD collections and sandbox certification deferred | — | `execution-records/EP-02-042.md` |
| 23 | `EP-02-043` | VFD payouts adapter | EP-02-041, EP-02-053. | **IN PROGRESS** — founder-authorised partial: documented transfer/status/recipient/source adapter with SHA-512 signer and `VFD_PAYOUTS` wiring; sandbox certification, amount unit and bank list deferred | — | `execution-records/EP-02-043.md` |
| 24 | `EP-02-044` | VFD webhook intake, raw storage and dedupe | EP-02-042, EP-02-043, EP-02-034; founder approval for the new inbound webhook. | **IN PROGRESS** — signed Paystack webhook, status verification and idempotent posting; raw storage and asynchronous processing deferred (deviation recorded) | — | `execution-records/EP-02-044.md` |
| 25 | `EP-02-045` | VFD sandbox certification and settlement evidence | EP-02-042/043/044. | **PENDING** - VFD retired by founder decision 2026-12-20; not applicable | - | - |
| 26 | `EP-02-050` | Payout account binding, encryption and name enquiry | EP-02-035, EP-02-040, EP-02-043. | **IN PROGRESS** — founder-authorised partial: binding, encryption, name enquiry, disable and audit; payout execution, `043` and `014` deferred; destination count [OPEN] | — | `execution-records/EP-02-050.md` |
| 27 | `EP-02-051` | Payer-name match rule and manual review path | EP-02-042, EP-02-050; G0 payer-name ruling. | **COMPLETED** — decision 7 recorded (2026-12-16): verified legal name only, exact normalised token multiset (order ignored, duplicates counted, no fuzzy); nullable payer name with no email fallback; match/deny audit, constrained `failure_reason`, and idempotent security-definer `finance.queue_deposit_review` case/event/link; unit tests 933 passed and PostgreSQL 17 DB suite OK; `C12` met | 2026-12-18 | `execution-records/EP-02-051.md` |
| 28 | `EP-02-052` | Deposit posting and idempotent ledger flow | EP-02-031, EP-02-034, EP-02-051. | **COMPLETED** — exactly-once posting, CBN cap/hold, audit, payer-name gate and mismatch review path; proven end to end on staging by a real delivered Paystack charge; reconciliation matches (`055`); over-cap recovery and manual resolution remain recorded residuals | 2026-12-18 | `execution-records/EP-02-052.md` |
| 29 | `EP-02-053` | Payout execution workflow and dual control | EP-02-043, EP-02-050, EP-02-035; CP-020 (not required for the user path). | **IN PROGRESS** — self-service withdrawal request/eligibility + automatic execution (reserve, provider call, reversal, idempotency, audit); manual approval out of scope per founder; HTTP endpoint and DB certification deferred | — | `execution-records/EP-02-053.md` |
| 30 | `EP-02-054` | Payout eligibility gate in service and RLS | EP-02-030, EP-02-050, EP-02-053. | **COMPLETED** — RLS refuses disabled, unbound, mismatched, tier_0 and held payouts; service unchanged | 2026-11-27 | `execution-records/EP-02-054.md` |
| 31 | `EP-02-055` | Reconciliation job and exception reporting | EP-02-043/044/052/053; worker. | **COMPLETED** — scheduled provider-versus-ledger run with an idempotent window, pure comparison, `SettlementSource` port and Paystack adapter, exception report API under `admin.report.read`, seeded-mismatch unit coverage and alerting; CI DB suite 7/7 and the schema diff green; the live test-mode leg is non-empty with a non-zero mismatch, then two non-zero matches (`211.0000`, then `261.0000` after a real delivered charge) | 2026-12-13 | `execution-records/EP-02-055.md` |
| 32 | `EP-02-056` | Financial audit coverage and traceability | EP-02-015/016/031/052/053/055; EP-01-036; CP-005. | **COMPLETED** - 31-action declared audit catalogue with pre-insert shape enforcement, prior-state reads for verification decisions, correlation trace (`finance.trace_correlation`, `GET /v1/control/finance/trace/{correlationId}`) and the audit-log truncate guard; 24 new unit tests, full suite 893 passing; CI run `47999347572` green including the 6 database tests and `no schema change` | 2026-12-09 | `execution-records/EP-02-056.md` |
| 33 | `EP-02-060` | Verification centre UI | EP-02-013/015; design system; EP-01-052. | **COMPLETED** — six lanes with state, per-tier evidence requirements before and during an attempt, scan progress and actions, browser-driven at three widths and against staging by the exit gate; submit uses the generated client after the contract declared the header it required (approved breaking change, gate proven live on `ff497f8`); verification and denial screens in the zero-threshold baseline | 2026-12-14 | `execution-records/EP-02-060.md` |
| 34 | `EP-02-061` | Wallet and payout account UI | EP-02-032/035/050; design system. | **COMPLETED** — connected wallet screen in the slice (balances, deposit account, payout accounts, withdrawal, activity) with keyset-paginated statement (optional query params in the contract, generator sends them, two-page walk browser-proven at three widths); withdrawal sends the required `Idempotency-Key` through the generated client (proven live on staging `ff497f8`); dedicated `tier_0` state tested; withdrawal and binding refusals browser-proven | 2026-12-15 | `execution-records/EP-02-061.md` |
| 35 | `EP-02-062` | Financial action dialogs and deny-state UX | EP-02-013/050/053; prototype `FinancialActionDialog`. | **COMPLETED** — every refusal has copy (16 codes, test-enforced, unknown codes never echoed); the dialog is wired to verification submit, withdrawal and payout binding; browser-proven focus in, visible keyboard ring, Tab containment, Escape and focus return; no client calculation | 2026-12-15 | `execution-records/EP-02-062.md` |
| 36 | `EP-02-063` | Visual regression and responsive verification | EP-02-060/061/062; EP-01-050. | **COMPLETED** — deterministic slice baseline committed and gated in CI at zero threshold (a 1 px change fails, proven in `test:gates`); fonts vendored after the CDN's per-request A/B proved to be the noise source; sign-in pixel parity CI-enforced; re-verified bit-identical on 2026-12-15; the prototype's statement dialog is not ported and is not a baseline item | 2026-12-15 | `execution-records/EP-02-063.md` |
| 37 | `EP-02-070` | EP-02 E2E suite and staging verification | EP-02-015/016/045/052/053/054/055/060/061; staging deployment. | **COMPLETED** - exit gate green on the deployed staging digest `00b4383` (2026-12-20: 12 `PASS` lines, 6/6 lane submissions, database ok, digest read from `/v1/health/ready`), after green runs on `f6d133a`, `e9df5b3` and `b670959`. Earlier lane-card failures were fixed by serialising refreshes (`refresh-loop.ts`); the gate forced fixes for the CSP block, the dropped `docKind`, the ClamAV OOM at 2 GB, the worker-before-engine ordering and the retry backoff (`20261205000100`). The `b670959` run exposed a blocking `SUBMITTED`/`UNDER_REVIEW` review-decision mismatch, fixed in migration `20261220000100` (PR #275, `dfe0712`, direct-`SUBMITTED` PostgreSQL 17 probes, accurate `409` mapping) and deployed as `00b4383`; a fresh `00b4383` gate run produced six new cases, and the founder approved all six in the real portal at `control-staging.hivorr.com` as `admin@hivorr.com` (Cloudflare Access + TOTP), verified on staging: six `approved`/`DECIDED` reviews, `APPROVED` submissions and lane cases with `frozen_at`, six `UNDER_REVIEW -> APPROVED` decisions with one evidence ID each, tier `tier_0 -> tier_1` on kyc, six `verification.approved` audit rows. `C16` met; the deposit leg is proven end to end (real Paystack delivery posted and reconciled at `261.0000` / `261.0000`). VFD was retired by the founder decision of 2026-12-20, so the VFD certification leg is not applicable; the gate's deposit sub-check remains a documented `NOTE` because the founder-held `PAYSTACK_SECRET_KEY_TEST` is not in CI, while the deposit path itself is proven end to end | 2026-12-20 | `execution-records/EP-02-070.md` |
| 38 | `EP-02-071` | Phase evidence pack and traceability index | Every EP-02 item. | **COMPLETED** - one index links all 40 work packages and the 24 phase criteria to artefacts; current tally **23 met, 0 partial, 1 not applicable (`C14` - VFD retired), 0 unmet**; `C24` met on founder G5 signature 2026-12-20; EP-02 closed on staging evidence | 2026-12-15 | `execution-records/EP-02-071.md` |
| 39 | `EP-02-072` | Phase security and quality review | EP-02-071; OWASP and standards checklists. | **COMPLETED** — review record with method, OWASP checklist, findings and residual risks; found and mitigated a high concurrent-overdraw defect in the payout reserve path (per-account advisory lock, race proof, regression test) and a medium missing rate limit on provider-calling wallet writes (per-user limiter, four tests); C23 met, no unmitigated critical/high; reviewer non-independence recorded as `D-072-01` and acknowledged at G5 | 2026-12-15 | `execution-records/EP-02-072.md` |
| 40 | `EP-02-073` | G5 phase closure record | EP-02-071, EP-02-072. | **COMPLETED** — closure record `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md` signed by the founder on 2026-12-20 by explicit written instruction; `C24` **Met**; `C14` Not applicable — VFD retired; tally **23 met / 0 partial / 1 not applicable / 0 unmet**; EP-02 **Closed** on staging evidence; residual risks, deviations and partial scope accepted/carried as recorded in §4; fresh exit gate on staging `fd90732` passed (12 `PASS`, 6/6 lanes, database ok) | 2026-12-20 | `execution-records/EP-02-073.md` |

---

## 2. Next eligible task

**EP-02 is closed through G5 as of 2026-12-20. No EP-02 task remains to be completed or signed.**
`EP-02-073` is `COMPLETED`: the founder signed
`documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md` on 2026-12-20
by explicit written instruction, recording `C24` **Met**, `C14` **Not applicable - VFD retired**,
tally **23 met / 0 partial / 1 not applicable / 0 unmet**, and EP-02 **Closed** on staging evidence.
The closure record states the founder's G5 dispositions: residual risks from `EP-02-072` accepted as
disclosed; `D-072-01` acknowledged (no second reviewer; review is not a second opinion);
SEC-15/AFS-FILE-04 inline PDF preview confirmed accepted; `EP-02-044` webhook deviation accepted
with a pre-public-launch durable replay/async condition; partial work-package scope accepted as
disclosed with task statuses unchanged; `PAYOUT_ACCOUNT_MAX_ACTIVE` kept `[OPEN]` and fail-closed;
and retention, KYC/AML applicability, provisional tier caps and the unselected verification vendor
confirmed carried open beyond EP-02. A fresh `pnpm e2e:exit-gate` run on staging `fd90732` on
2026-12-20 passed (12 `PASS` lines, 6/6 lanes, database ok; `execution-records/EP-02-073.md`).

**The review is not independent.** No second reviewer exists; that is the founder's standing
position, not an unappointed role. The `072` review was performed by the implementing agent and
records the limitation as `D-072-01`. It is not presented as a second opinion; the founder's G5
signature is the closure authority. Production releases continue to carry the `D-P0-1B`
founder-signed exception in `PRODUCTION-RELEASES.md` §3.

**`070` is `COMPLETED` (2026-12-20):** the runnable exit gate passed on the deployed staging digest
`00b4383` (12 `PASS` lines, 6/6 lanes, database ok), the six-lane control review and six real portal
approvals were verified (`C16` met), the deposit path is proven end to end in `070` §5b (the gate's
deposit sub-check remains a documented `NOTE` because the founder-held `PAYSTACK_SECRET_KEY_TEST` is
not in CI), and the VFD certification leg is not applicable after the founder retired VFD. A fresh
re-gate on current staging `fd90732` also passed on 2026-12-20.

**VFD is retired** (founder decision, 20 December 2026: "we are not using vfd service again").
Paystack is the sole active payment provider; no VFD service call, credential use, sandbox
certification or further VFD adapter work is required. `042`-`045` and the VFD halves of `050`/`053`
stay as historical partial increments already recorded; the control-portal Payments page offers
Paystack only and the API refuses a VFD selection. Dormant VFD adapter/config cleanup is a separate
reviewed change; nothing is waiting on VFD correspondence.

Carry-overs after G5 (accepted/carried as recorded in `EP-02-G5-CLOSURE.md` §4; not unmet closure
criteria):

1. **Partial work packages accepted as disclosed** — `042`, `043`, `044`, `050` and `053` remain
   `IN PROGRESS`; deferred scope includes webhook raw-payload storage/asynchronous processing
   (accepted deviation with the pre-public-launch condition), the approved active payout destination
   count `[OPEN]` and fail-closed, and no live/sandbox payout certification claimed. VFD-specific
   scope is retired (`045` not applicable).
2. **Manual resolution of a payer-name review** — `EP-02-051` queues failed references in the admin
   spine and credits nothing; no separate privileged resolution action exists, and none is implied
   by the queue. Any resolution must be separately audited.
3. **Reviewer independence acknowledged** — no second reviewer exists (founder, standing). The `072`
   review is recorded as non-independent (`D-072-01`); production releases carry the `D-P0-1B`
   founder-signed exception, which is a risk acceptance rather than compliance.
4. **Retention and KYC/AML counsel items carried open** — retention periods remain `[OPEN]`
   (retain-and-hold; no deletion/purge path, mechanism assigned to `CP-035`/`CP-038`); KYC/AML
   applicability remains `[OPEN]` with counsel; the naira tier caps remain provisional; no reporting
   path is built.
5. **Pre-production and later-phase items** — shared rate-limit store before multi-instance (`M-02`)
   and webhook rate limit before public launch (`M-03`) accepted as pre-production conditions;
   `EP-02-044` durable replay/async condition before public launch; verification vendor not selected;
   CP-022 approval workflow unchanged; production Pages/DNS do not exist yet (`hivorr.com` has no
   records); EP-03 and G4 remain subject to their own gates (closure record §5).

## 3. Status history

| Date | Task | From | To | Record |
|---|---|---|---|---|
| 2026-11-15 | `EP-02-001` | `PENDING` | `BLOCKED` | `execution-records/EP-02-001.md` |
| 2026-11-15 | `EP-02-001` | `BLOCKED` | `COMPLETED` — partial start | `execution-records/EP-02-001.md` |
| 2026-11-15 | `EP-02-002` | `PENDING` | `COMPLETED` | `execution-records/EP-02-002.md` |
| 2026-11-15 | `EP-02-020` | `PENDING` | `COMPLETED` | `execution-records/EP-02-020.md` |
| 2026-11-15 | `EP-02-021` | `PENDING` | `COMPLETED` | `execution-records/EP-02-021.md` |
| 2026-11-15 | `EP-02-022` | `PENDING` | `COMPLETED` | `execution-records/EP-02-022.md` |
| 2026-11-18 | `EP-02-030` | `PENDING` | `COMPLETED` | `execution-records/EP-02-030.md` |
| 2026-11-18 | `EP-02-031` | `PENDING` | `COMPLETED` | `execution-records/EP-02-031.md` |
| 2026-11-18 | `EP-02-032` | `PENDING` | `COMPLETED` | `execution-records/EP-02-032.md` |
| 2026-11-18 | `EP-02-033` | `PENDING` | `COMPLETED` | `execution-records/EP-02-033.md` |
| 2026-11-18 | `EP-02-034` | `PENDING` | `COMPLETED` | `execution-records/EP-02-034.md` |
| 2026-11-19 | `EP-02-036` | `PENDING` | `COMPLETED` — evidence signing partial | `execution-records/EP-02-036.md` |
| 2026-11-19 | `EP-02-040` | `PENDING` | `COMPLETED` | `execution-records/EP-02-040.md` |
| 2026-11-21 | `EP-02-035` | `PENDING` | `COMPLETED` — configuration-only, `014` partial | `execution-records/EP-02-035.md` |
| 2026-11-21 | `EP-02-041` | `PENDING` | `COMPLETED` | `execution-records/EP-02-041.md` |
| 2026-11-23 | `EP-02-050` | `PENDING` | `IN PROGRESS` — partial increment: binding/encryption/name enquiry | `execution-records/EP-02-050.md` |
| 2026-11-23 | `EP-02-043` | `PENDING` | `IN PROGRESS` — partial increment: documented payout/status/recipient adapter | `execution-records/EP-02-043.md` |
| 2026-11-23 | `EP-02-053` | `PENDING` | `IN PROGRESS` — first increment: payout request and eligibility | `execution-records/EP-02-053.md` |
| 2026-11-23 | `EP-02-014` | `PENDING` | `IN PROGRESS` — minimal tier source and capability input | `execution-records/EP-02-014.md` |
| 2026-11-26 | `EP-02-042` | `PENDING` | `IN PROGRESS` — Paystack collections under the provider directive | `execution-records/EP-02-042.md` |
| 2026-11-26 | `EP-02-044` | `PENDING` | `IN PROGRESS` — signed webhook, synchronous posting; raw storage deferred | `execution-records/EP-02-044.md` |
| 2026-11-26 | `EP-02-052` | `PENDING` | `IN PROGRESS` — exactly-once deposit posting and cap/hold | `execution-records/EP-02-052.md` |
| 2026-11-26 | `EP-02-061` | `PENDING` | `IN PROGRESS` — connected wallet screen in the slice | `execution-records/EP-02-061.md` |
| 2026-11-27 | `EP-02-010` | `PENDING` | `IN PROGRESS` — verification schema and lane registry; decisions append-only | `execution-records/EP-02-010.md` |
| 2026-11-27 | `EP-02-010` | `IN PROGRESS` | `COMPLETED` — business profile added; control-portal lane aligned | `execution-records/EP-02-010.md` |
| 2026-11-27 | `EP-02-011` | `PENDING` | `COMPLETED` — transitions, submission domain and review freeze | `execution-records/EP-02-011.md` |
| 2026-11-27 | `EP-02-012` | `PENDING` | `IN PROGRESS` — scan state machine; clean-only submission | `execution-records/EP-02-012.md` |
| 2026-11-29 | `EP-02-012` | `IN PROGRESS` | `IN PROGRESS` — R2 storage, signed upload/read, claim/lease queue and the ClamAV worker loop built and merged | `execution-records/EP-02-012.md` |
| 2026-11-29 | `EP-02-012` | `IN PROGRESS` | `COMPLETED` — storage, scanning and signed access verified end to end; the retention hold re-scoped to `CP-035`/`CP-038` on the founder's instruction | `execution-records/EP-02-012.md` |
| 2026-11-27 | `EP-02-013` | `PENDING` | `IN PROGRESS` — four subject endpoints; upload blocked on `012` | `execution-records/EP-02-013.md` |
| 2026-11-30 | `EP-02-042`–`045` | VFD | **PARKED** — founder decision; Paystack remains the only active rail, the partial increments stand | `execution-records/EP-02-042.md` |
| 2026-11-29 | `EP-02-013` | `IN PROGRESS` | `COMPLETED` — the upload `012` delivered closed the last gap; a real document was uploaded, scanned and submitted on staging | `execution-records/EP-02-013.md` |
| 2026-11-27 | `EP-02-015` | `PENDING` | `COMPLETED` — review integration and atomic decision | `execution-records/EP-02-015.md` |
| 2026-11-27 | `EP-02-016` | `PENDING` | `COMPLETED` — dual-control verification override | `execution-records/EP-02-016.md` |
| 2026-11-27 | `EP-02-054` | `PENDING` | `COMPLETED` — payout eligibility enforced in RLS | `execution-records/EP-02-054.md` |

| 2026-12-05 | `EP-02-070` | `PENDING` | `IN PROGRESS` — exit gate green on staging `9e820097`; scanner sized at 4 GB, engine-first startup, scan retry backoff (migration `20261205000100`); the control-review, deposit and VFD legs recorded as blockers | `execution-records/EP-02-070.md` |
| 2026-12-06 | `EP-02-070` | `IN PROGRESS` | `IN PROGRESS` — gate green twice on `e9df5b3` after two intermittent lane-card failures were traced to overlapping six-lane refreshes; the first guard attempt froze the screen and was replaced by a single-flight loop with coalescing and 6 unit tests | `execution-records/EP-02-070.md` |
| 2026-12-07 | `EP-02-055` | `PENDING` | `IN PROGRESS` — scheduled run, idempotent write path (`20261207000100`), exception report endpoint; 29 new unit tests, full suite 869 passing; CI database job then passed all 7 DB tests and the schema diff after one fixture bug was fixed | `execution-records/EP-02-055.md` |
| 2026-12-09 | `EP-02-056` | `IN PROGRESS` | `COMPLETED` — CI run `47999347572` at `054d2ec` green on every job: 6/6 audit-trace database tests, `db:diff: no schema change`, openapi diff, typecheck, unit/contract/policy, visual regression | `execution-records/EP-02-056.md` |
| 2026-12-13 | `EP-02-055` | `IN PROGRESS` | `COMPLETED` — the live test-mode leg landed: `01a26f0c-…` recorded a non-zero `mismatch` (211.0000 provider vs 100.0000 ledger) naming the undelivered charge, `01a26f0e-…` matched 211.0000/211.0000, and after a real Paystack delivery `01a26f33-…` matched 261.0000/261.0000 with no replay | `execution-records/EP-02-055.md` |
| 2026-12-13 | `EP-02-052` | `IN PROGRESS` | `IN PROGRESS` — the deposit leg is proven end to end by a real delivered charge; reconciliation no longer outstanding (`055`); payer-name matching (`051`) still deferred | `execution-records/EP-02-052.md` |
| 2026-12-13 | `EP-02-070` | `IN PROGRESS` | `IN PROGRESS` — the deposit delivery/reconciliation leg is closed; a real Paystack `200` at 11:37:10Z posted without replay. Control review (needs a real MFA-enrolled sign-in) and VFD certification (parked) remain the only unmet legs | `execution-records/EP-02-070.md` |
| 2026-12-14 | `EP-02-060` | `IN PROGRESS` | `COMPLETED` — a lane that has not been started now names the documents its tier requires (and the KYC card names the tier), asserted in the slice harness alongside "no attach control there"; the verification and denial baselines were regenerated and a second capture is bit-identical at threshold 0 | `execution-records/EP-02-060.md` |
| 2026-12-14 | `EP-02-061` | `IN PROGRESS` | `IN PROGRESS` — withdrawal sends the required `Idempotency-Key` through the generated client, closing a latent `VALIDATION_FAILED` on every confirmed withdrawal; the same staging probe proves the gate is enforced and passable on `ff497f8` | `execution-records/EP-02-061.md` |
| 2026-12-15 | `EP-02-061` | `IN PROGRESS` | `COMPLETED` — the "no dedicated `tier_0` state" note was stale (banner plus disabled controls, tested); the real gap was UI deny proof, now covered by the slice driving a refused withdrawal (`INSUFFICIENT_FUNDS`) and a refused payout binding (`PROVIDER_ERROR`) to their explanations with the confirm removed | `execution-records/EP-02-061.md` |
| 2026-12-15 | `EP-02-062` | `IN PROGRESS` | `COMPLETED` — the only unmet clause was "keyboard focus is visible", which had no artefact: the dialog now takes focus, contains Tab, closes on Escape unless busy, moves focus to the refusal, returns it on close, and a base `:focus-visible` rule gives a 2 px brand ring. Proven in Chromium at three widths with no baseline movement | `execution-records/EP-02-062.md` |
| 2026-12-15 | `EP-02-063` | `IN PROGRESS` | `COMPLETED` — every EP-02 screen (verification, wallet, denial state) is baselined at 375/768/1280 and gated at zero threshold; re-verified today: two captures bit-identical and both match the committed baseline, so the `062` focus ring moved no pixel. The unported statement-dialog variant is recorded as a product decision, not a coverage gap | `execution-records/EP-02-063.md` |
| 2026-12-15 | `EP-02-071` | `PENDING` | `COMPLETED` — the evidence index maps all 40 work packages and the 24 phase criteria to artefacts: 17 met, 3 partial and 4 unmet (payer match, VFD certification, review, closure), each unmet row with the condition that would close it. The phase stays open; the index is not a closure | `execution-records/EP-02-071.md` |
| 2026-12-15 | `EP-02-072` | `PENDING` | `COMPLETED` — the phase review found a high concurrent-overdraw defect in the payout reserve path (two READ COMMITTED reserves read the same balance and both posted; reproduced at `-100.0000`, then serialised to `0.0000` by a per-account advisory lock) and a medium missing rate limit on the provider-calling wallet writes. Both are mitigated with tests and a reproducible race proof; no unmitigated critical/high remains. C23 met; the reviewer is not independent (`D-072-01`) | `execution-records/EP-02-072.md` |
| 2026-12-16 | `EP-02-070` | `IN PROGRESS` | `IN PROGRESS` — staging promoted from `main` (`25effa9`) to `f6d133a` in #251 (deploy run `49806098948`); exit gate re-run on the deployed digest: 12 `PASS` lines, 6/6 lanes, database ok, digest read from `/v1/health/ready`. `C21` met; a table-driven DB probe for `C3` passed on PostgreSQL 17 (6 lanes × approve/reject) and `C3` met in the evidence index. Control review and VFD certification remain recorded blockers | `execution-records/EP-02-070.md` |
| 2026-12-18 | `EP-02-051` | `PENDING` | `COMPLETED` — decision 7 recorded (2026-12-16); exact normalised token-multiset matcher, nullable payer-name extraction with no email fallback, in-transaction legal-name read, constrained `failure_reason`, allow/deny audit and idempotent `finance.queue_deposit_review`; PostgreSQL 17 DB suite OK, schema diff `0/7` then `no schema change`; `C12` met | `execution-records/EP-02-051.md` |
| 2026-12-18 | `EP-02-052` | `IN PROGRESS` | `COMPLETED` — payer-name gate and mismatch review path integrated, closing the last named blocker from `051`; full unit suite 933 passed and DB suite OK; over-cap recovery and manual resolution remain recorded residuals | `execution-records/EP-02-052.md` |
| 2026-12-20 | `EP-02-070` | `IN PROGRESS` | `IN PROGRESS` — staging `b670959` gate green (12 `PASS` lines, 6/6 lanes) but fresh review cases exposed a blocking `SUBMITTED`/`UNDER_REVIEW` mismatch; fixed in migration `20261220000100` with direct-`SUBMITTED` DB probes and accurate `409` mapping. Staging audit confirmed `admin@hivorr.com` already has two confirmed TOTP factors, founder role and review permissions; control review awaits founder Cloudflare Access sign-in and six portal decisions, so `C16` stays partial | `execution-records/EP-02-070.md` |
| 2026-12-20 | `EP-02-070` | `IN PROGRESS` | `IN PROGRESS` - PR #275 merged as `00b4383`; staging deploy and runs `50587032325`/`50587032374`/`50587032349`/`50587032338` passed; `/v1/health/ready` ready with `database: ok`; fresh gate run on `00b4383` passed (12 `PASS` lines, 6/6 lanes, six new cases). Founder approved all six cases at `control-staging.hivorr.com` as `admin@hivorr.com` (Cloudflare Access + TOTP); staging verification confirmed six `approved`/`DECIDED` reviews, six `APPROVED` submissions and lane cases with `frozen_at`, six `UNDER_REVIEW -> APPROVED` decisions with one evidence ID each, tier `tier_0 -> tier_1` on kyc and six `verification.approved` audit rows. `C16` met; status stays open only for the parked VFD certification and the gate's founder-held deposit sub-check | `execution-records/EP-02-070.md` |
| 2026-12-20 | Control verification detail (founder-requested follow-up) | Not a phase task | Delivered to staging - capability-gated review detail read, audited clean-evidence signed read (`verification.review_evidence_read_granted`), safe attachment response headers and control-portal queue detail panel; PR #279 merged as `46813f7`; staging runs `50594909966`/`50594910076`/`50594910018`/`50594910011` green, `/api/v1/health/ready` ready at `2026-12-20T07:13:44.245Z` (`releaseSha=46813f7...`); local PostgreSQL 17 suite OK, `pnpm test` 114 files/948 passed; read-only staging DB probe confirmed migration, functions, grants, clean resolver and outsider `42501`; live portal click-through and 375/768/1280 browser run not claimed (needs founder session); no criterion or tally change (22 met, 0 partial, 2 unmet) | `execution-records/EP-02-VERIFICATION-DETAIL-IMPACT-NOTE.md` |
| 2026-12-20 | Control verification inline-view follow-up (founder-requested fix) | Not a phase task | Delivered to staging - fixed View button visibility defect (detail now renders above the queue and scrolls into view; logs showed earlier clicks returned `200`), placed applicant registration details beside an in-portal document preview, removed download control and signed clean evidence reads inline with explicit media type (founder-approved recorded SEC-15 deviation for PDF preview, compensating controls in impact note §5). PR #283 merged as `65bec6d`; staging runs `50598362820`/`50598362747`/`50598362725`/`50598362718` green; `/api/v1/health/ready` ready at `2026-12-20T07:53:06.555Z` (`releaseSha=65bec6d...`); deployed Pages bundle `/assets/index-DrVWi7fU.js` has Applicant details/Document preview/View document and no Download document; deployed CSP allows only private R2 origin for `frame-src`/`img-src` previews with `object-src 'none'`; local tests 114 files/953 passed, Playwright synthetic harness verified click-to-visible detail and auto preview; live founder portal click-through not claimed; no criterion or tally change | `execution-records/EP-02-VERIFICATION-DETAIL-IMPACT-NOTE.md` |
| 2026-12-20 | VFD retirement (founder decision) | Not a phase task | Founder decided "we are not using vfd service again" (recorded in `EP-02-ENTRY-RECORD.md` §4B.5; impact note `execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md`). VFD is retired; Paystack is the sole active provider; `C14` is **Not applicable - VFD retired**, not "Met". Control-portal Payments page offers Paystack only, API refuses VFD selection (`400`), router fails closed without calling VFD if a historical setting names it. `EP-02-070` marked `COMPLETED` (control review verified, deposit path proven §5b, VFD leg retired; gate deposit sub-check remains a documented NOTE); tally 22 met, 0 partial, 1 not applicable (C14), 1 unmet (`C24` closure signature); `EP-02-073` remains the founder's separate G5 act | `execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md` |
| 2026-12-20 | VFD retirement staging verification | Not a phase task | PR #287 CI `50605535739` green; merged to staging as `9b1c8a7` at `2026-12-20T09:24:00Z`; staging runs `50607224094`/`50607224016`/`50607224050`/`50607224012` green; `/api/v1/health/ready` ready at `2026-12-20T09:27:52.217Z` (`releaseSha=9b1c8a7...`); read-only staging DB check `active_provider=paystack`, `active_mode=test`; deployed control Pages asset `/assets/index-Dc92VwOP.js` has `VFD is retired` / `Switch Paystack mode` and no `VFD (paused)` / `Switch provider`; local targeted 44 tests and full 954 tests passed; live portal click-through not claimed; C24/073 remains unsigned | `execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md` |
| 2026-12-20 | `EP-02-073` | `PENDING` | `REQUIRES_REVIEW` — closure record `EP-02-G5-CLOSURE.md` prepared unsigned for founder G5 signature; fresh `pnpm e2e:exit-gate` on staging `fd90732` passed (12 `PASS` lines, 6/6 lanes, database ok; `ranAt: 2026-12-20T09:49:56.894Z`); `C24` remains unmet and EP-02 is not closed | `execution-records/EP-02-073.md` |
| 2026-12-20 | `EP-02-073` | `REQUIRES_REVIEW` | `COMPLETED` — founder signed `EP-02-G5-CLOSURE.md` G5 on 2026-12-20 by explicit written instruction ("close") after the recorded decisions; `C24` **Met**; `C14` Not applicable — VFD retired; tally **23 met / 0 partial / 1 not applicable / 0 unmet**; EP-02 **Closed** through G5 on staging evidence | `execution-records/EP-02-073.md` |

---

**Tracker status:** current to 2026-12-20. Every later status change requires a task document, an execution record and this table.
