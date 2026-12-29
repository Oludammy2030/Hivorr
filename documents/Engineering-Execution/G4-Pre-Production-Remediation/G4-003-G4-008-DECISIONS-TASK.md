# G4-003 and G4-008 — Decision Brief and Scoping Task

| Field | Value |
|---|---|
| **Task** | `G4-003` (M-02 partial-refund earnings) and `G4-008` (low residuals L-01, L-02, L-04–L-08) |
| **Register items** | `G4-003`, `G4-008` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Status** | **SCOPING / DECISION BRIEF** — prepared 2026-12-29; no implementation authorised; `G4-003`/`G4-008` remain `OPEN`/carried pending founder decision per item |
| **Governing references** | `EP-04-062-REVIEW.md` §3 (`M-02`, `L-01`, `L-02`, `L-04`–`L-08`); `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md`; `G4-REMEDIATION-EXECUTION-BRIEF.md` §5; `EP-04-G5-CLOSURE.md` §4 |
| **Specialists (if fixes authorised)** | `code-reviewer`, `test-reviewer`, `architecture-reviewer` as needed; `financial-systems-reviewer` for G4-003 / L-08; `database-reviewer` for L-05; `ui-ux-product-experience-specialist` for L-01 |

---

## 1. G4-003 — `M-02` partial-refund earnings reporting

### Confirmed current behavior (read-only inspection)

- `finance/cancellation-refund.service.ts` partial-refund outcome updates `finance.split_settlements` to `status = 'partially_refunded'`, sets `released_at`, `seller_payout`, `rider_payout`, `platform_fee`, and sets `seller_commission_bps = null`, `rider_share_bps = null`, `seller_commission = 0` (payouts are posted to seller/rider wallets via the release entry; no money loss).
- `finance/earnings.service.ts` earnings rows, `readSellerAnalyticsSummaryInTransaction` (merchant analytics) and `readRiderPerformanceEarningsInTransaction` (rider performance) all filter `ss.status = 'released'` (lines ~733, ~800, ~866), so `partially_refunded` settlements released via dual-control outcome are omitted from earnings/analytics/reports. This is the recorded `M-02` understatement (no money loss).

### Decision needed (product/architect)

Choose one:
- **Option A — Remediate reporting (recommended):** include `partially_refunded` settlements in realized earnings/analytics representation. Define explicitly: gross sales basis for a partially refunded settlement (e.g. original `item_subtotal` vs net-of-refund), fee basis (`seller_commission = 0`, `seller_commission_bps = null` must not fail row validation), seller net payout (`seller_payout` matching release-entry wallet ledger postings), rider earnings (`rider_payout`), and which date window (`released_at`). Update the shared schemas/contracts if new fields/labels are needed, update `earnings.service.ts` queries + row validation (`seller_commission_bps === null` accepted only for `partially_refunded`), add tests (unit + real PostgreSQL/integration) proving partial-refund payouts appear and reconcile to ledger postings, and re-run regression gates. No money movement change.
- **Option B — Explicit founder residual acceptance:** keep omission and record founder acceptance with rationale/owner/condition (reports understate partial-refund payouts; no money loss). Register row moves to `ACCEPTED RESIDUAL` only on explicit written founder instruction.

### Scope if Option A authorised

- Finance queries/validation and contracts in `server/src/modules/finance/earnings.service.ts`, `server/src/modules/finance/cancellation-refund.service.ts` (read-only unless a data-shape field is missing), merchant analytics/rider performance read paths, shared schemas/types (only if contract changes), unit/integration tests and docs/register.
- No ledger/posting/money-change logic; no schema migration unless evidence proves a missing immutable snapshot field (then separately approved).
- No production/staging change required for tests; staging verification if deploy/evidence requested.

---

## 2. G4-008 — low residuals (item-by-item recommendation)

| ID | Residual | Recommended action | Notes / scope |
|---|---|---|---|
| **L-01** | Rider earnings page summary lacks page-scoped label (seller UI labels it) | **Fix** (low) | Align rider UI copy with seller page-summary wording in the earnings page; visual check at 375/768/1280; no API contract change. |
| **L-02** | `getRiderRatingStats` trusts caller-supplied `riderAccountId` (only internal caller passes own id; no route) | **Fix** (low) | In market/errands ratings services assert `riderAccountId === input.accountId` (or derive from `input.accountId`); add unit regression tests; no route change. |
| **L-04** | `pnpm test:gates` wording claims "every blocking gate" though seeded proofs cover subset | **Fix** (low, docs/script wording) | Narrow claim/comment/README wording to list proven gates or state scope honestly; re-run `test:gates`; no gate behaviour weakening. |
| **L-05** | POD confirmation-code table API update grants on `failed_attempts`/`locked_until`/`used_at`/`invalidated_at`; trigger shape checks but no monotonic/terminal guards | **Fix or explicit accept** (medium DB hardening) | Preferred fix: forward-only migration moving transitions to definer functions or adding monotonic/terminal guards + direct SQL reset/direct-use deny probes and service updates; requires `database-reviewer`/`security-auditor`/`test-reviewer` review. If founder prefers, record explicit residual acceptance with owner/condition before production/G4. |
| **L-06** | Bidirectional finance↔admin schema coupling in definer functions | **Fix (documentation)** (low) | Document dependency/ordering contract in `ARCHITECTURE.md`/Database rules notes and link from register; no redesign. |
| **L-07** | Worker bootstrap placeholder DI (`{} as unknown as ...`) for auto-release services | **Fix** (low/medium code typing) | Replace placeholder casts with narrow release-only interfaces or optional typed dependencies in `server/src/worker.ts` and affected auto-release services; keep runtime behavior unchanged; add type/unit coverage. |
| **L-08** | `auto_release_last_reason` repeated denial audits/outbox noise with backoff | **Accept/monitor** (informational) | No money effect. Recommend recorded residual acceptance/monitoring (condition: revisit if noise affects operations); no code change unless founder wants dedupe/rate-limit hardening. |

### Decisions requested

1. **G4-003:** Option A (remediate representation; recommended) or Option B (explicit residual acceptance)?
2. **G4-008:** confirm **fix** for L-01, L-02, L-04, L-06, L-07; choose **fix vs accept** for L-05; confirm **accept/monitor** for L-08. Any item may be explicitly accepted as residual instead of fixed.
3. **Execution authorisation:** after decisions, authorise scoped implementation (or separate tasks) with specialist review and founder completion approval per protocol.

### Status

`G4-003` and `G4-008` remain `OPEN`/carried; no code, schema, test, contract or deployment change made by this brief. EP-04 tally unchanged 24 Met / 0 Partial / 0 N/A / 0 Unmet; no production/G4 approval; EP-05 not opened.
