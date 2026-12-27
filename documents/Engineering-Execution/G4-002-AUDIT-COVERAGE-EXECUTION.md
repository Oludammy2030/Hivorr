# G4-002 — Audit Catalogue and Coverage Remediation Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-002` — Audit catalogue and coverage remediation for EP-04 namespaces (`market.*`, `errands.*`, `logistics.*`) |
| **Register item** | `G4-002` / `C18` / `M-01` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-27 |
| **Executed by** | AI implementation agent under founder written instruction `Scope G4-002 first` (2026-12-27, scoping) and `execute G4-002` (2026-12-27, execution) |
| **Current status** | `REQUIRES_REVIEW` — implementation, tests and CI verification complete; independent specialist reviews and explicit founder completion approval pending; `G4-002` remains `EVIDENCE PENDING` and `C18` remains **Partial**; no production/G4 approval; no EP-05 opening |
| **Implementation revision** | `4c17bb4a59c32c830e34888ad1768f68b831ba24` (5 files: `server/src/modules/platform/audit-actions.ts`, `audit.ts`, `server/src/modules/market/products.service.ts`, `tests/audit-coverage.test.ts`, `tests/audit-enforcement.test.ts`) |
| **CI** | Run `52370522787` on `4c17bb4…`: **all jobs passed** (install, database migrations, seeded-failure gate proofs, lint/format, OpenAPI diff, secret/dependency scan, typecheck, unit/contract/policy tests, visual regression, build, ci-complete) |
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

Diff vs base `9113eb0039a8e8a75b70c64dfdc51f151b03ae7d`: 5 files, +767 / -10.

## 3. Verification evidence

- **Targeted audit tests (local):** `pnpm exec vitest run tests/audit-coverage.test.ts tests/audit-enforcement.test.ts tests/audit-reason.test.ts tests/audit-trace-integration.test.ts` → 3 files passed, 30 tests passed (DB-backed `audit-trace-integration.test.ts` skipped locally without a database; exercised in CI).
- **Relevant module unit tests (local):** 60 non-integration test files under `tests/` matching market/errands/logistics/finance/audit → **60 files / 427 tests passed**.
- **Static checks (local):** `pnpm typecheck` passed; `pnpm lint` passed (0 baseline violations, 0 new); `pnpm lint:boundaries` passed; `pnpm format:check` passed.
- **Full local `pnpm test`:** ran on 2026-12-27 with 8 failures (including a 5000ms timeout in `tests/worker-role-check.test.ts` under machine load); not hidden. CI run `52370522787` unit/contract/policy tests passed on the same revision, and the targeted relevant suites above passed. No failure was traced to the G4-002 diff.
- **CI run `52370522787` on `4c17bb4a59c32c830e34888ad1768f68b831ba24`:** all jobs passed, including **database migrations** (migration/probe suite plus EP-04/worker/identity/governance integration suites), unit/contract/policy tests, typecheck, lint/format, secret/dependency scan, build and visual regression.

### 3.1 Seeded fail-before/pass-after regression evidence (local, temporary seeds reverted)

1. **Undeclared EP-04 action:** temporarily added quoted literal `market.order_seeded_gap` in `server/src/modules/market/orders.service.ts` → `tests/audit-coverage.test.ts` failed with `AssertionError: expected [ 'market.order_seeded_gap' ] to deeply equal []` (1 failed / 7 passed). Reverted.
2. **Stale EP-04 declaration:** temporarily added declaration `market.order_seeded_stale` with no emit site → `tests/audit-coverage.test.ts` failed with `AssertionError: expected [ 'market.order_seeded_stale' ] to deeply equal []` (1 failed / 7 passed). Reverted.
3. **Pre-fix single-capability enforcement:** temporarily re-injected the old exact-capability check in `assertDeclared` → `tests/audit-enforcement.test.ts` failed the two new EP-04 tests `accepts either declared capability for a buyer or seller cancellation` and `accepts an obligation continuation without a capability…` (2 failed / 15 passed). Reverted; restored tests pass 30/30.

No seeded changes remain in the working tree.

## 4. Limitations / open items

- Independent specialist review (`code-reviewer`, `security-auditor`, `test-reviewer`, `architecture-reviewer`) not yet completed; verdicts to be recorded here and in `G4-002-AUDIT-COVERAGE-TASK.md` §14.
- Explicit founder completion approval not yet recorded; `G4-002` remains `EVIDENCE PENDING` and `C18` remains **Partial** until then.
- No claim that missing EP-04 audit events previously failed a test; the confirmed defect was the catalogue/coverage/shape contract gap (`M-01`). This task closes that contract gap for the declared EP-04 audit events; it does not add new audit emissions or change existing audit rows beyond the product-update capability value.
- No production/G4 approval; no EP-05 opening; recorded `G4-001` follow-ups and `C18`/other G4 items remain unchanged.
