# EP-02 — Entry Record

| Field | Value |
|---|---|
| **Record ID** | `EP-02-001` |
| **Record type** | Phase entry gate record and decision register |
| **Phase** | `EP-02` — Trust, Identity & Financial Integrity Engine |
| **Task** | `EP-02-001` — Entry gate closure and decision register |
| **Record status** | **`BLOCKED`** — entry gate not met; phase not opened |
| **Phase status** | `Not started` |
| **Date** | 2026-11-15 |
| **Author** | AI implementation agent (drafting role) |
| **Approvers** | None — no approval was sought because the gate is not met |
| **Signature state** | `UNSIGNED` |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-02 — Trust, Identity & Financial Integrity Engine.md` |
| **Authority** | `ENGINEERING_EXECUTION_STRUCTURE.md` §6.5, §7, §8, §9 |

> **What this record is.** It verifies the EP-02 entry gate against the repository and the approved documents, records every decision EP-02 depends on, and records why the phase cannot open. It approves nothing, decides nothing, signs nothing and creates no runtime asset.

---

## 1. Entry-gate verification

EP-02 §1 defines the entry gate as:

> EP-01 G5 signed; funds-custody register updated to record BD-D01 partner-held custody; VFD written licence-scope confirmation obtained per BD-D11 conditions; KYC tier ladder decided (`ARCHITECTURE.md` §16.4 #6); verification vendor decided (#15); reviewer capacity / second reviewer recorded.

| # | Entry-gate condition | State | Evidence inspected | Owner |
|---|---|---|---|---|
| 1 | EP-01 G5 signed | **MET** | `EP-01-G5-CLOSURE.md` signed 2026-11-15; EP-01 closed through G5 | Founder |
| 2 | Funds-custody model recorded | **MET** — founder decision 2026-11-15: pooled collection/settlement account, internal wallets and internal escrow; legal/regulatory confirmation remains open | `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md`; `ARCHITECTURE.md` §16.4 #2 | Founder / counsel |
| 3 | VFD written licence-scope confirmation | **UNMET — founder directs proceeding (2026-11-21)** | BD-D11 conditions 1–6; onboarding is complete; the written scope and settlement terms are still absent and are an accepted risk | Founder / counsel |
| 4 | KYC tier ladder and limits decided | **MET — ladder decided 2026-11-26; thresholds provisional** | `ARCHITECTURE.md` §16.4 #6 and §16.6: the three-tier ladder is settled; the naira caps are configuration pending counsel confirmation | Founder / counsel |
| 5 | Verification vendor decided | **UNMET** | `ARCHITECTURE.md` §16.4 #15; matrix §18 #12 | Founder |
| 6 | Reviewer capacity / second reviewer recorded | **UNMET** | `DEV-003` remains in force; EES §11.2 #2 records the one-person-plus-agents problem | Founder / architect |

**Result:** 2 of 6 entry conditions met. EP-01 is closed and the custody model is recorded; the founder
has since given directions for VFD (proceed on onboarding) and KYC (CBN model), but neither is a
completed entry condition. Verification and reviewer capacity remain unmet.

---

## 2. EP-01 position

EP-01 is **closed through G5** on 2026-11-15. The closure record is
`Engineering-Phase-Records/EP-01/EP-01-G5-CLOSURE.md`.

- `F-49` — closed; staging reports the candidate release and the session/activity routes return `401`.
- `F-50` — closed; the four bundles are deployed and slice E2E passes 5/5.
- `F-28` / `C4` — closed; `supabase/schema-baseline.txt` is committed and `db diff --fail-on-change` passes.
- `C12` — met; smoke 13/13 (including CSP/HSTS) and E2E 5/5 against staging.
- Review queue — 39/39 tasks `COMPLETED`; no critical/high finding remains.
- Partial criteria C5, C11 and C14 and residuals R-1–R-9 are accepted in the closure record.

EP-01 closure does not open EP-02. The remaining EP-02 blockers are its own decisions, not EP-01.

---

## 3. Decision register

No row is decided by this record. `ARCHITECTURE.md` §16.4 remains the single consolidated register.

| # | Decision | Register | State | Effect on EP-02 | Owner |
|---|---|---|---|---|---|
| 1 | Funds custody — pooled collection/settlement account, internal wallets and internal escrow | `ARCHITECTURE.md` §16.4 #2; `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md` | **DECIDED 2026-11-15** — product/custody model approved; legal/regulatory confirmation open | Unblocks ledger, wallet and internal escrow design; provider tasks still need VFD confirmation | Founder / counsel |
| 2 | VFD written licence scope — marketplace escrow, nationwide operation, third-party release, licence category and limits | BD-D11 conditions 1–6 | **NOT OBTAINED — founder directs proceeding (2026-11-21)** on the basis of completed onboarding; accepted risk | Does not block adapter build; blocks production money movement and any claim of vendor confirmation | Founder / counsel |
| 3 | KYC tier ladder and per-tier limits | `ARCHITECTURE.md` §16.4 #6 and §16.6; BD-D05 | **DECIDED 2026-11-26** — full CBN 3-tier model: `tier_1`/`tier_2`/`tier_3` are CBN Levels 1/2/3. Daily withdrawal caps ₦30,000/₦100,000/₦1,000,000; single-deposit caps ₦20,000/₦50,000/unlimited, all **provisional** pending counsel. An over-cap deposit sets a `kyc_upgrade_required` hold and blocks all fund transactions until a verifier upgrades the tier. Higher-tier evidence requirements remain open | Shapes tier configuration and financial gating | Founder / counsel |
| 4 | Verification vendor — review queue only, or identity provider | `ARCHITECTURE.md` §16.4 #15 | **OPEN** | Blocks identity/KYC lane implementation | Founder |
| 5 | Second reviewer / reviewer capacity | EES §11.2 #2; `DEV-003` | **OPEN** | Blocks G2 on verification and finance changes | Founder / architect |
| 6 | Taxonomy depth — two levels or five-level model | `VISION.md` §10 Q10; EP-02 plan §5.3 | **OPEN** | Shapes the registry and seed data | Founder / architect |
| 7 | Payer-name matching policy — verified legal name, normalisation, mismatch handling | `AGENTS.md` Rule 3; matrix §7.5; EP-02 plan §5.3 | **DECIDED 2026-12-16** — only the verified legal name in `identity.accounts.legal_name` is read, through `IdentityService`; NFKC, trim, collapse whitespace and uppercase, then compare whitespace tokens as a sorted multiset (order ignored, duplicates counted, punctuation/titles preserved); no fuzzy, initial or partial match; reason precedence `payer_name_missing` → `legal_name_missing` → exact compare; a missing name or mismatch credits nothing, preserves the provider reference, records raw and normalised names, queues one idempotent manual-review case and audits both allow and deny; any resolution is a separate audited privileged action | Closes the policy gap; implemented by `EP-02-051` (`C12` met) | Founder / architect |
| 8 | Escrow release timing, dispute outcomes and refund rules | BD-D03; `ARCHITECTURE.md` §16.4 #11 | **PARTIALLY DECIDED 2026-11-21** — daily, weekly, monthly, milestone and completion arrangements, with client review of before-and-after evidence; dispute outcomes and refunds remain open | Release policy is recorded; transitions stay disabled until the release workflow exists | Founder |
| 9 | Fee and take-rate numbers | BD-D02 | **OPEN** | Out of EP-02 scope; no fee computation | Founder |
| 10 | Currency model | `ARCHITECTURE.md` §16.4 #8; BD-D07 | **OPEN** | Ledger carries a currency dimension; no conversion | Founder |
| 11 | Retention periods | `ARCHITECTURE.md` §16.4 #7 | **OPEN** | Retain-and-hold; no purge | Founder / counsel |
| 12 | KYC/AML applicability | Standards §16 #25 | **OPEN** | No reporting path is built | Founder / counsel |
| 13 | VFD webhook authentication gap | Standards API-24; VFD webhook documentation | **OPEN** | Requires compensating controls and a recorded deviation | Architect |
| 14 | Payout approval model — user withdrawals are self-service; no staff approval | Matrix §9.3 `wallet.withdraw`; founder direction 2026-11-23 | **DECIDED 2026-11-23** — a user withdraws their own funds after KYC, a bound verified destination and limits; staff approval is not part of the user path | Removes the manual maker-checker from `EP-02-053`; the task covers the automatic path only | Founder |
| 15 | Payment provider - Paystack active for fast integration; VFD paused | `ARCHITECTURE.md` §3.1 #10; founder direction 2026-11-26 | **DECIDED 2026-11-26** - Paystack is the active provider; VFD remains behind the provider port but paused. The control panel switches provider and mode; test/live secrets remain in the deployment secret store and are never entered or returned by the portal | Requires an architecture revision; provider adapters stay behind `PaymentProvider`; custody model remains VFD/BD-D01 | Founder |
| 16 | Payment provider - VFD retired; Paystack sole active provider | Founder instruction in the implementation session, 2026-12-20: "we are not using vfd service again" | **DECIDED 2026-12-20** - VFD is retired and will not be used again. Paystack remains the sole active payment provider; no VFD service call, credential use, sandbox certification or further VFD adapter work is required. Historical partial VFD code and records stay as recorded history; the control-portal Payments page offers Paystack only and the API refuses a VFD selection (`400 VALIDATION_FAILED`). `C14` is **Not applicable - VFD retired**, not "Met"; `EP-02-073` closure remains the founder's separate G5 signature | Removes VFD as an unmet criterion and blocker for EP-02; closure record must record VFD-specific remaining scope as retired; dormant VFD adapter/config cleanup is a separate reviewed change | Founder |

---

## 4. G0 scope readings

The approved plan §5.3 records readings that need confirmation before implementation. This record does not resolve them.

| # | Reading | Status |
|---|---|---|
| 1 | Taxonomy depth | **Open** — the phase scope names five levels; `VISION.md` §10 Q10 still records two vs five as open. The registry will support the confirmed depth; no production reference data is seeded. |
| 2 | Six verification lanes | **Proposed** — KYC is a review lane and an account-level tier; it is not an activity lane. |
| 3 | Payer name | **Ruled 2026-12-16** — exact normalised match against the verified legal name, token order ignored, duplicates counted, no fuzzy/initial/partial matching; any missing name or mismatch is rejected from automatic posting and queued for manual review (`EP-02-051`). |
| 4 | Control portal reuse | **Proposed** — CP-016/017/019/020 own the case, evidence, review and approval surfaces; EP-02 owns lane submission, decision effect and immutable record. |
| 5 | Escrow policy | **Proposed** — build the account and state model; disable release and refund until BD-D03. |
| 6 | Limits | **Proposed** — configuration with effective dates; unset configuration denies. |

---

## 4A. Partial-start decision — 2026-11-15

The founder approved the pooled wallet and internal escrow model and instructed that non-provider
EP-02 work may start while the remaining entry decisions are recorded.

| Scope | State |
|---|---|
| Shared contracts (`EP-02-002`) | **Eligible** |
| Finance schema, ledger, wallet views, escrow, idempotency, limits, disputes (`EP-02-030`–`036`) | **Eligible** |
| Verification lanes (`EP-02-010`–`016`) | **Blocked** on KYC ladder (#6) and verification vendor (#15) |
| VFD adapter (`EP-02-040`–`045` and deposit/payout tasks that call it) | **Blocked** on VFD written API/account confirmation |
| Frontend (`EP-02-060`–`063`) | **Blocked** until its API dependencies are built |
| Exit and G5 (`EP-02-070`–`073`) | **Blocked** until the phase capability is complete |

This is a recorded partial start, not a declaration that the full entry gate is met.

---

## 4B. Founder clarification and direction — 2026-11-21

The founder restated the payment model and gave three directions. They are recorded here because they
change which tasks are buildable; they are not a claim that the entry gate is met.

### 4B.1 Payment model

| Layer | Holds | Decision |
|---|---|---|
| **VFD pool account** | the actual collected funds | All incoming money settles into the central collection/settlement account. An individual virtual account is a **collection identifier**, not a separately held balance. |
| **Hivorr internal wallet and ledger** | each user’s beneficial balance and every posting | Hivorr records and derives individual balances internally; the pool is not divided into separate bank accounts per user. |
| **Hivorr internal escrow** | the commitment of wallet value to a job, period, milestone or completion | Hivorr operates escrow in its own ledger. VFD does not provide escrow, approve work or decide releases. |
| Release | from the job escrow to the professional’s wallet | Arrangements: **daily, weekly, monthly, milestone and completion**, chosen when the job is set up. Physical work uses before-and-after evidence and client approval for the period or milestone being paid. |
| Withdrawal | from the professional’s wallet, paid from the pool | The ledger deducts the wallet and records the payout; VFD executes the bank transfer. |

### 4B.2 Directions recorded

1. **VFD:** onboarding is complete and the founder directs the integration to proceed. Written
   confirmation of the pooled account structure and escrow use case, and counsel’s licensing
   confirmation, remain **open accepted risks**. One credential pair may serve both the test and live
   endpoints; `VFD_MODE` selects the URL, not a second secret.
2. **KYC:** follow the **CBN-approved tier model**. The exact tier requirements and naira limits still
   need to be confirmed before `EP-02-014` and the tier values in `EP-02-035` are complete.
3. **Provider mode:** support **test and live** with a toggle in the control portal. The current server
   reads `VFD_MODE` at startup. A runtime control toggle still needs its guardrails recorded:
   production-only live, `admin.configuration.write`, dual control, reason and audit.

### 4B.3 Effect on eligibility

| Scope | State after 2026-11-21 |
|---|---|
| `EP-02-041` token client | **Complete**; live mode refused outside production. |
| `EP-02-042`–`045` VFD product adapters | Buildable against the documented API and the `EP-02-040` contract, with sandbox credentials. Sandbox/live evidence still required for `045`. |
| `EP-02-050`–`054` binding, deposits, payouts, reconciliation | Enter through `050`’s binding/encryption/name-enquiry portion, then `042`/`043`/`053`; the plan’s dependency cluster is recorded in the tracker. |
| `EP-02-033` escrow release | Release **policy** is recorded; the transition remains disabled until the job/evidence/approval workflow exists, because enabling metadata release without that workflow would be a half-control. Dispute outcomes and refunds remain open. |
| Verification lanes (`010`–`016`) | Still need the CBN tier table and a verification vendor. |
| Fees, currency model, retention | Unchanged and open. |

### 4B.4 Resolution of decision 7 — 2026-12-16

The founder ruled the payer-name matching policy (register decision 7). This is recorded here without
altering the historical entry-gate table or claiming that every entry condition is met.

- **Legal-name source:** only the verified legal name in `identity.accounts.legal_name`, read through
  `IdentityService`. No display name, email, trading name or business name may substitute. A null or
  blank legal name means no automatic posting and manual review with reason `legal_name_missing`.
- **Normalisation:** NFKC, trim, collapse internal whitespace, uppercase; split on whitespace and
  compare token multisets so order is ignored and duplicate tokens are counted. Punctuation and
  titles are preserved. Null or empty never matches. No fuzzy, initial or partial matching.
- **Mismatch handling:** never credit the wallet automatically. Preserve the provider reference and
  event identity, record the raw and normalised payer names, and queue one idempotent manual-review
  item with reason `payer_name_mismatch`, `legal_name_missing` or `payer_name_missing`. Audit both
  allow and deny decisions with the reason. Any resolution is a separate audited privileged action.
- **Precedence:** `payer_name_missing` → `legal_name_missing` → exact compare. The canonical form is
  the sorted normalised tokens joined by a single space.
- **Provider extraction:** Paystack's normaliser reads only `authorization.sender_name`; a missing
  sender name yields no payer name (no email or placeholder fallback).

`EP-02-051` implements this rule and closes criterion `C12`; the implementation record is
`documents/Task-Implementation/EP-02/execution-records/EP-02-051.md`.

### 4B.5 Resolution of decision 16 - VFD retired, 2026-12-20

The founder instructed in the implementation session on 2026-12-20: **"we are not using vfd service again."**
This settles the provider question as a retirement, not a pause.

- **Effect on payment routing:** Paystack is the sole active provider. VFD is not used again: no
  VFD service call, VFD credential use, sandbox certification or further VFD adapter work is
  required. The control-portal Payments page offers Paystack only and the API refuses a VFD
  selection before writing the setting; if a historical setting row ever names VFD, the router
  fails closed without calling VFD (collection and deposit paths already fail closed on a
  non-Paystack provider).
- **Effect on records:** historical VFD partial increments (`EP-02-042`-`045`, the VFD halves of
  `050`/`053` and the VFD adapter code/config) stay recorded and are not deleted in this decision.
  The entry-gate VFD licence-scope question and the VFD webhook-authentication gap are moot for
  Hivorr's operations because VFD is retired; no R2 requirement is asserted.
- **Effect on the phase gate:** criterion `C14` ("VFD certified") is **Not applicable - VFD
  retired**. No VFD certification exists and none is claimed as "Met". The unmet register now holds
  only `C24` (closure signature); `EP-02-073` remains a separate founder act and is not signed by
  this record. The evidence index, tracker and `EP-02-070` record carry the corresponding status
  note. The pre-implementation impact note and threat analysis are in
  `documents/Task-Implementation/EP-02/execution-records/EP-02-VFD-RETIREMENT-IMPACT-NOTE.md`.

---

## 5. Repository observations

- The repository already contains CP P0/P1 governance work: admin authorisation, cases, evidence, approvals, staff, partners and an `admin.verification` queue.
- Those artefacts are reusable foundations and cross-phase `CP` packages. They are **not** EP-02 evidence and this record does not ratify them.
- `server/src/modules/finance` is a boundary only; no ledger exists.
- `server/src/modules/profile` contains activity activation only; no verification lane exists.
- `pnpm docs:check` initially rejected the approved EP-02 stage-block IDs because the checker defaulted new phases to contiguous. **Resolved 2026-11-15** by adding EP-02 to the stage-block scheme; no identifier was renumbered. The gate now passes with 3 phase plans and 93 allocated identifiers.

---

## 6. Blockers and owners

| # | Blocker | Owner | Closure evidence |
|---|---|---|---|
| B-01 | EP-01 G5 not signed; `F-49` and `F-50` remain high | Founder / architect | **CLOSED 2026-11-15** — G5 signed; staging current; slice deployed |
| B-02 | Funds-custody register still open | Founder / architect | `ARCHITECTURE.md` §16.4 #2 updated to record BD-D01 |
| B-03 | VFD written licence scope missing | Founder / counsel | Written confirmation from VFD MFB covering escrow, nationwide operation, third-party release, licence category and limits |
| B-04 | KYC naira thresholds unconfirmed | Founder / counsel | Written confirmation of the tier caps; the ladder itself is recorded in `ARCHITECTURE.md` §16.4 #6 |
| B-05 | Verification vendor undecided | Founder | Recorded decision, including a review-queue-only option |
| B-06 | Second reviewer not appointed | Founder / architect | Appointment record or a `DEV-003` deviation with compensating controls |

---

## 7. What this record does not do

- It does not open EP-02.
- It does not mark any EP-02 task `Ready` or `COMPLETED`.
- It does not decide an `[OPEN]` item.
- It does not edit `ARCHITECTURE.md`, `VISION.md`, the matrix or the database rules.
- It does not create a second decision register.
- It does not claim that CP P0/P1 work is EP-02 evidence.

---

## 8. Next action

1. ~~Founder/architect closes B-01~~ — **closed 2026-11-15**; EP-01 G5 signed.
2. Founder records B-02, B-04 and B-05 in the owning registers.
3. Founder/counsel obtains B-03.
4. Founder/architect records B-06.
5. Re-execute `EP-02-001`; only then may EP-02 become `Ready`.

**Signature:** none. The phase is blocked.

---

**Record status:** `BLOCKED`. No phase was opened and no implementation was authorised.
