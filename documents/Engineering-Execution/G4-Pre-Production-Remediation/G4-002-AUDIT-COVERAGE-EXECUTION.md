# G4-002 — Audit Catalogue and Coverage Remediation Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-002` — Audit catalogue and coverage remediation for EP-04 namespaces (`market.*`, `errands.*`, `logistics.*`) |
| **Register item** | `G4-002` / `C18` / `M-01` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-27 |
| **Executed by** | AI implementation agent under founder written instruction `Scope G4-002 first` (2026-12-27, scoping) and `execute G4-002` (2026-12-27, execution) |
| **Current status** | `COMPLETED` — implementation, tests, CI verification and independent specialist reviews complete; **founder written instruction `approved` (2026-12-28) records `G4-002` closed and `C18` Met**, accepting M1/M2 as documented residual limitations; EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**; EP-04 remains Closed through G5; no production/G4 approval; no EP-05 opening |
| **Founder approval** | Explicit written founder instruction **`approved`** recorded 2026-12-28 in response to the `G4-002` completion request: closes `G4-002` (`CLOSED — VERIFIED`), updates `C18` to **Met**, accepts M1/M2 as documented residual limitations (tracked for any later hardening; not production/G4 approval). See §6. |
| **Implementation revision** | Final `aa9fb4224b2633bf73065240eaa553e5f19a24c1` (commit `aa9fb42` on top of `4c17bb4a59c32c830e34888ad1768f68b831ba24`; docs `1ee385f406b5caf3e68786ecc2db321c8618b079`). Logic in `4c17bb4`; `aa9fb42` adds tests/comments/docstrings only (no declaration/runtime logic change). Files: `server/src/modules/platform/audit-actions.ts`, `audit.ts`, `server/src/modules/market/products.service.ts`, `tests/audit-coverage.test.ts`, `tests/audit-enforcement.test.ts` |
| **CI** | Final run `52376629466` on `aa9fb42…`: **all jobs passed** (install, database migrations, seeded-failure gate proofs, lint/format, OpenAPI diff, secret/dependency scan, typecheck, unit/contract/policy tests, visual regression, build, ci-complete). Earlier run `52370522787` on `4c17bb4…` also all jobs passed. |
| **Production impact** | **None** — no deployment, staging/production secret, role, schema/migration or production resource change |

---

## 1. Summary

1. **Inventory and classification.** Read-only inventory over `server/src` found every quoted `market.*`/`errands.*`/`logistics.*` string and every `appendAudit`/audit-helper call site across market, errands, logistics, finance settlement/earnings/escrow, worker and messaging modules. Genuine EP-04 audit actions were separated from authority identifiers and non-action strings:
   - **56 genuine audit actions declared** — 27 `market.*`, 12 `errands.*`, 17 `logistics.*`.
   - Excluded programmatically: `CAPABILITY_IDS` and `ACTIVITY_IDS` from `@hivorr/shared` (capability keys and activity ids such as `market.buy`, `market.sell`, `errands.request`, `logistics.provide`).
   - Excluded explicitly with comments in `NON_ACTION_STRINGS`: outbox/notification-only event names `market.order_paid`, `logistics.dispatch_timeout_scheduled`, `logistics.delivery.stop_complete`; idempotency scopes `market.order.fund`, `errands.request.fund`; SQL function identifiers `logistics.record_evidence_scan`, `logistics.release_evidence_scan` (plus the pre-existing EP-02 exclusions).
2. **Catalogue declarations.** Added one entry per genuine EP-04 action in `server/src/modules/platform/audit-actions.ts` with `targetType`, `authority` (`capability`, `self_service`, or `system`), `reason` and `beforeSummary` posture derived from actual call sites and authorising checks:
   - Capability actions use the real capability key(s) (e.g. `market.cart.manage`, `market.order.place`, `market.order.cancel`/`market.order.fulfil`, `market.product.draft`/`market.product.publish`, `market.invoice.issue`, `market.inventory.manage`, `errands.request.create`/`cancel`/`track`, `logistics.assignment.accept`, `logistics.delivery.progress`/`complete`, `logistics.pool.browse`).
   - Self-service actions with no capability: `logistics.dispatch_offered`, `logistics.delivery_confirmation_code_viewed`, `logistics.tracking_stream_opened`, `logistics.proof_of_delivery_read_granted`.
   - System actions with no capability: `market.order_auto_released`, `errands.request_auto_released`, `logistics.assignment_expired`, `logistics.dispatch_reassignment_hint`.
3. **Audit contract extension (additive, strict).** `AuditAuthority` capability variant now accepts optional:
   - `alternatives?: readonly string[]` — other platform capabilities that legitimately authorise the same action (e.g. buyer `market.order.cancel` vs seller `market.order.fulfil`; `market.product.draft` vs `market.product.publish`; funding denial capabilities).
   - `continuation?: string` — explained exception where no capability is recorded (governed obligation continuation after activity deactivation; system/approval-driven denials). Existing EP-02 declarations have neither field and their enforcement is unchanged.
   - `assertDeclared` in `audit.ts` now checks the recorded capability is in the declared set, requires a capability unless `continuation` is declared, and still rejects capability claims on self-service/system actions. `reason`, `targetType`, `afterSummary` and required `beforeSummary` checks remain strict.
4. **Call-site correction.** `server/src/modules/market/products.service.ts` product update now records the capability actually used (`market.product.draft` for draft edits, `market.product.publish` for published/paused edits) instead of always defaulting to `market.product.draft`.
5. **Coverage enforcement.** `tests/audit-coverage.test.ts` now scans `market.`, `errands.` and `logistics.` prefixes in both directions (emitted without declaration fails; declaration without emit site fails), excludes authority ids programmatically and non-action strings explicitly with comments, validates alternatives are real capabilities and continuation notes are substantive, and asserts EP-04 namespaces are covered.
6. **Regression tests.** `tests/audit-enforcement.test.ts` adds EP-04 tests for alternate capabilities, wrong capability rejection, obligation continuation with/without capability, required capability, target mismatch, required prior state, required reason, and system/self-service no-capability acceptance with capability-claim rejection.
7. **No schema/migration/CI workflow/secret change.** `audit_log` and `appendAudit` shape remain unchanged; no migration; no deployment.

## 2. Changes

- `server/src/modules/platform/audit-actions.ts` — additive `AuditAuthority` capability fields (`alternatives`, `continuation`) and 56 EP-04 declarations.
- `server/src/modules/platform/audit.ts` — `assertDeclared` enforces declared capability set / continuation rules.
- `server/src/modules/market/products.service.ts` — product update records actual capability used.
- `tests/audit-coverage.test.ts` — EP-04 bidirectional coverage, programmatic authority-id exclusions, explicit non-action exclusions, declaration contract checks.
- `tests/audit-enforcement.test.ts` — EP-04 shape/reason/prior-state/capability/continuation regression tests.

Diff vs base `9113eb0039a8e8a75b70c64dfdc51f151b03ae7d`: 5 files, +819 / -26 across `4c17bb4` + `aa9fb42`.

**Delta `aa9fb42` (post-review test/comment remediation, no runtime logic change):** corrected exclusion comments (`logistics.dispatch_timeout_scheduled` worker/outbox timeout signal -> expiry audit actions `logistics.assignment_expired`/`logistics.dispatch_reassignment_hint`; `logistics.delivery.stop_complete` idempotency scope; `market.order_paid` outbox event), added the exclusion-disjointness guard test, added the EP-04 missing-`afterSummary` negative test, and updated catalogue docstrings/comments (platform-wide catalogue wording, `market.cart_item_added` upsert note). Working tree clean; final CI run `52376629466` all green.

## 3. Verification evidence

- **Targeted audit tests (local, final revision):** `node node_modules/vitest/vitest.mjs run tests/audit-coverage.test.ts tests/audit-enforcement.test.ts tests/audit-reason.test.ts` → 3 files passed, **31 tests passed** (includes the delta's exclusion-disjointness test; DB-backed `audit-trace-integration.test.ts` skipped locally without a database; exercised in CI).
- **Relevant module unit tests (local):** 60 non-integration test files under `tests/` matching market/errands/logistics/finance/audit → **60 files / 427 tests passed**.
- **Static checks (local, final revision):** `pnpm typecheck` passed; `pnpm lint` passed (0 baseline violations, 0 new); `pnpm format:check` passed; `pnpm docs:check` and `pnpm security:secrets` passed on docs.
- **Full local `pnpm test`:** ran on 2026-12-27 during implementation with 8 failures (including a 5000ms timeout in `tests/worker-role-check.test.ts` under machine load); not hidden. CI run `52370522787` on `4c17bb4` and `52376629466` on `aa9fb42` unit/contract/policy tests passed, and the targeted relevant suites above passed. No failure was traced to the G4-002 diff.
- **CI run `52376629466` on final `aa9fb4224b2633bf73065240eaa553e5f19a24c1`:** all jobs passed, including **database migrations** (migration/probe suite plus EP-04/worker/identity/governance integration suites), unit/contract/policy tests, typecheck, lint/format, secret/dependency scan, build and visual regression. Earlier run `52370522787` on `4c17bb4` also all jobs passed.

### 3.1 Seeded fail-before/pass-after regression evidence (local, temporary seeds reverted)

1. **Undeclared EP-04 action:** temporarily added quoted literal `market.order_seeded_gap` in `server/src/modules/market/orders.service.ts` → `tests/audit-coverage.test.ts` failed with `AssertionError: expected [ 'market.order_seeded_gap' ] to deeply equal []` (1 failed / 7 passed). Reverted.
2. **Stale EP-04 declaration:** temporarily added declaration `market.order_seeded_stale` with no emit site → `tests/audit-coverage.test.ts` failed with `AssertionError: expected [ 'market.order_seeded_stale' ] to deeply equal []` (1 failed / 7 passed). Reverted.
3. **Pre-fix single-capability enforcement:** temporarily re-injected the old exact-capability check in `assertDeclared` → `tests/audit-enforcement.test.ts` failed the two new EP-04 tests `accepts either declared capability for a buyer or seller cancellation` and `accepts an obligation continuation without a capability…` (2 failed / 15 passed). Reverted; restored tests pass (31/31 at final revision).

No seeded changes remain in the working tree.

## 4. Limitations / open items

- **Independent specialist reviews completed on final revision `aa9fb42…` (see §5):** `code-reviewer` **PASS**; `security-auditor` **PASS**; `test-reviewer` **PASS WITH CONDITIONS** (MEDIUM M1/M2); `architecture-reviewer` **PASS WITH CONDITIONS** (same M1/M2 founder disposition + doc binding; resolved in this record). No `BLOCKING`/`CRITICAL`/`HIGH` finding.
- **Founder-accepted residual limitations (written instruction `approved` 2026-12-28; not production/G4 approval; tracked for any later hardening):**
  - **M1 (test-reviewer MEDIUM, accepted):** coverage "emit site" detection is literal-string presence anywhere in `server/src` (pre-existing EP-02 mechanism extended to EP-04), not `appendAudit`-call-aware; a deleted audit call could still pass if the action literal remains in a constant/outbox/notification map. The disjointness guard prevents exclusions from shadowing declared actions or direct `action: "..."` literals; indirect constant/authority exclusion edge remains informational. Accepted with rationale: no access-control or audit-row bypass; all 56 declarations were call-site verified and regression-tested, and a separately scoped AST/call-aware extraction may harden this later.
  - **M2 (test-reviewer MEDIUM; security-auditor/architecture-reviewer LOW/MEDIUM, accepted):** `continuation` makes capability optional unconditionally at `audit.ts:98-110` for **19 of 56** EP-04 actions: `market.invoice_issued`, `market.order_cancelled`, `market.order_accepted`, `market.order_ready_for_dispatch`, `market.order_delivered`, `market.order_release_denied`, `errands.request_cancelled`, `errands.request_funded`, `errands.request_completed`, `errands.request_progressed`, `errands.request_delivered`, `errands.request_funding_denied`, `errands.request_release_denied`, `logistics.assignment_started`, `logistics.assignment_completed`, `logistics.delivery_progressed`, `logistics.delivery_stop_completed`, `logistics.delivery_completed`, `logistics.proof_of_delivery_upload_granted`. Every continuation maps to a verified `ACTIVITY_INACTIVE`/system/approval path, no access-control decision is made by `assertDeclared`, and security-auditor/architecture-reviewer verified the call-site grounding; accepted as a documented residual risk with authority-basis hardening tracked for any later change.
- **Founder completion confirmation recorded 2026-12-28** (written instruction `approved`): `G4-002` closed / `C18` **Met**; see §6.
- No claim that missing EP-04 audit events previously failed a test; the confirmed defect was the catalogue/coverage/shape contract gap (`M-01`). This task closes that contract gap for the declared EP-04 audit events; it does not add new audit emissions or change existing audit rows beyond the product-update capability value.
- No production/G4 approval; no EP-05 opening; recorded `G4-001` follow-ups and other G4 items remain unchanged; EP-04 remains Closed through G5.

## 5. Specialist review verdicts (bound to final revision `aa9fb42…` / docs refreshed)

| Specialist | Verdict | Findings / conditions and disposition |
|---|---|---|
| `code-reviewer` | **PASS** | No blocking/critical/high/medium. Call sites, declarations, exclusions, enforcement, tests and docs verified; delta `aa9fb42` confirmed comment/test-only, PASS remains valid. Informational: continuation runtime-indistinguishability (documented), literal emit-site scan (pre-existing), dispatch self-service classification (pre-existing). |
| `security-auditor` | **PASS** | No blocking/critical/high/medium. No privilege/RLS/audit-write bypass; alternatives/continuation call-site-grounded and never grant access; product-update capability correction accurate; no PII/secrets; docs truthful. LOW: continuation optional-capability surface (M2), literal emit-site scan (M1), exclusion staleness/indirect edge (partially mitigated by disjointness guard); delta confirmed. |
| `test-reviewer` | **PASS WITH CONDITIONS** | No blocking/critical/high. L1/L2 comments fixed, L3 EP-04 outcome-summary test added, L4 disjointness guard added and verified in delta. **MEDIUM M1** (literal-presence emit-site scan) and **MEDIUM M2** (19-action continuation optional-capability surface) remain unresolved pending founder disposition/acceptance (or separately scoped hardening). L5: three errands funding/denial action names not directly asserted in unit tests (covered indirectly by split/CI integration; optional hardening). |
| `architecture-reviewer` | **PASS WITH CONDITIONS** | No blocking/critical/high. Architecture additive/strict, ownership correct, no schema/migration/dependency/config change, docs status truthful. MEDIUM M-01/M-02 same as M2/M1 requiring founder disposition; M-03 uncommitted-evidence issue resolved by committing `aa9fb42`, clean tree and green CI `52376629466`; L-01/L-02 comments/docstrings corrected. |

**Unresolved blocking/high or unaccepted medium:** none; M1/M2 were accepted as documented residual limitations by founder written instruction `approved` on 2026-12-28. `G4-002` is `COMPLETED` / `CLOSED — VERIFIED`; `C18` is **Met**; EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**.

## 6. Founder completion confirmation (recorded 2026-12-28)

| Field | Value |
|---|---|
| **Authority** | `[FOUNDER]` — founder-only; agent recorded the instruction and did not self-approve |
| **Founder written instruction** | **`approved`** — given 2026-12-28 in response to the `G4-002` completion request presenting the final revision `aa9fb42…`, CI evidence, specialist verdicts and M1/M2 conditions |
| **Scope recorded** | (1) `G4-002` **closed** / register row `CLOSED — VERIFIED`; (2) `C18` updated to **Met**; EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet** (EP-04 remains Closed through G5); (3) M1 (literal-presence emit-site scan) and M2 (19-action continuation optional-capability surface) accepted as documented residual limitations, tracked for any later hardening; (4) PR #411 merged to staging through the normal PR path and deployed by the staging workflow |
| **Not authorised / unchanged** | No production/G4 approval; no production change; no EP-05 opening; no secure/compliant/certified/independent-assurance claim; recorded `G4-001` follow-ups and other G4 items (`G4-003`–`G4-015`) remain open/carried |
| **Recorded in** | `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` (G4-002 row `CLOSED — VERIFIED`, baseline tally, change log v0.11); `G4-002-AUDIT-COVERAGE-TASK.md` §14; `EP-04-G5-CLOSURE.md` §10 / amendment 1.3; `EP-04-EVIDENCE-INDEX.md` post-closure addendum; `G4-REMEDIATION-EXECUTION-BRIEF.md` |

**Effect:** `G4-002` is complete/closed; `C18` is Met; EP-04 remains Closed through G5 with current tally 24 Met / 0 Partial / 0 Not applicable / 0 Unmet. The G4 register remains an open register for the remaining items; this instruction is not a G4 production-release approval.
