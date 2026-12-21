# EP-03-060 — EP-03 E2E suite and staging verification

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-060` |
| **Task title** | EP-03 E2E suite and staging verification |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — staging verification and evidence; no production release |
| **Execution order** | 23 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage G |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Run the full two-party professional-services cycle and every deny branch against deployed staging — proving the deployed system, not a local build, satisfies the phase exit gate.

## 3. Scope

### 3.1 Included

- A runnable E2E suite against deployed staging (Paystack test mode, synthetic identities/data) that records the staging digest from `/v1/health/ready` and runs:
  - Full cycle: trade-approved professional publishes a service → requester discovers → contract/engagement → milestone → escrow funding → release → review.
  - Deny paths: unverified professional cannot publish/apply/accept; `tier_0` cannot receive/withdraw; a non-party cannot read contract/messages/milestone/dispute; client cannot supply rank/fee/eligibility; no client financial calculation exists.
- Reconciliation statement showing escrow in, release out and platform fee from staging evidence.
- Evidence artefacts: run log with PASS lines, digest, timestamp, environment, database readiness; stored under the phase evidence root.
- Failure diagnosis and fixes within EP-03 scope; no production deployment or real money.

### 3.2 Excluded

- Production deployment/G4, real money, Paystack live mode.
- Phase evidence index/review/closure (EP-03-061/062/063).
- New features outside EP-03 scope; staging infrastructure redesign.
- VFD or any retired provider.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | The full cycle and every deny path run against the deployed staging digest with the sandbox provider, not a local build. | EP-03 plan TG-19, §1 exit gate, §10 EP-03-060 |
| R-02 | The run records the staging digest from `/v1/health/ready`, environment, timestamp and database readiness. | EP-03 plan §1 evidence; EP-02-070 pattern |
| R-03 | Deny paths prove: unverified professional cannot publish/apply/accept; `tier_0` cannot receive/withdraw; non-party cannot read contract/messages; client cannot supply rank/fee/eligibility; no client financial calculation exists. | EP-03 plan §1 exit gate, §10 EP-03-060 |
| R-04 | Reconciliation shows escrow in, release out and platform fee from staging postings. | EP-03 plan §1 evidence |
| R-05 | Evidence is inspectable and linked from the execution record; failures are diagnosed and recorded. | EES §7.2; standards §19.8 |
| R-06 | Staging uses synthetic identities/data and Paystack test mode; no real money and no production change. | EP-03 plan §9.2; EP-02 closure §3.3 |

## 5. Dependencies

- **Task dependencies:** EP-03-011/012/013/020/021/022/030/031/032/033/040/041/050/051/052; staging deployment.
- **Decisions:** entry record signed; BD-D03 release rules; BD-D02 fee configuration; staging environment ready.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-060, the EP-02 exit-gate script and staging evidence conventions.
2. Inspect `scripts/e2e-exit-gate.mjs`, `scripts/smoke-staging.mjs`, staging workflow/config and the health endpoint.
3. Implement the EP-03 E2E script covering the full cycle and deny paths, with synthetic accounts and clean evidence where required.
4. Deploy the candidate digest to staging through the approved pipeline; confirm `/v1/health/ready` reports the digest and database ok.
5. Run the suite against staging; capture PASS lines, digest, timestamp, reconciliation statement and deny-path evidence.
6. Diagnose and fix failures within EP-03 scope; re-run until green; record evidence and update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `scripts/e2e-exit-gate.mjs`, `scripts/e2e-slice.mjs`, `scripts/smoke-staging.mjs` | Existing staging E2E/smoke patterns |
| `/v1/health/ready` | Staging digest and readiness |
| `scripts/release-manifest.mjs`, staging deployment workflow | Promotion to staging |
| `server/src/modules/finance/reconciliation*` | Reconciliation statement data |
| `tests/*` service/DB tests | Supporting evidence for deny paths |

Reuse check: EP-02 already built a staging exit-gate harness and evidence convention; extend it for EP-03 rather than creating a separate runner.

## 8. Files and systems affected

- `scripts/e2e-ep03*.mjs` or extension of `scripts/e2e-exit-gate.mjs` (new/extended)
- `package.json` script entry if a new command is added
- Staging deployment (existing pipeline)
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/evidence/` (new evidence)
- `tests/*e2e*` if additional harness tests are added

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | The full cycle runs on deployed staging with the recorded digest and sandbox provider. | Run log with digest, timestamp, PASS lines |
| DoD-02 | Every deny path in the objective is proven by a test and the staging run. | Deny test names and run evidence |
| DoD-03 | Reconciliation shows escrow in, release out and platform fee from staging postings. | Reconciliation statement |
| DoD-04 | No client financial calculation exists; contract tests confirm. | Test evidence |
| DoD-05 | Evidence is stored and linked; failures fixed or recorded. | Evidence paths and execution record |
| DoD-06 | No production change or real money movement. | Environment evidence |
| DoD-07 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- The full two-party cycle completes on the deployed staging digest with Paystack test mode.
- Each deny path fails as expected in the deployed system and is recorded.
- The reconciliation statement shows escrow in, release out and platform fee.
- Evidence names the digest, environment, timestamp and result; no production or real money involved.

## 11. Testing and validation

- Run the E2E suite against staging; record 12+ PASS lines / required assertions, digest, `database: ok`, timestamps.
- Run supporting unit/contract/DB deny tests and record results.
- Verify staging digest via `/v1/health/ready`; confirm test mode; verify no production change.
- `pnpm docs:check`.

## 12. Risks and considerations

- Staging must run the exact candidate digest; a local or stale build is not evidence.
- Paystack test-mode behaviour is not production proof; record as test-mode evidence only.
- `PAYOUT_ACCOUNT_MAX_ACTIVE` fail-closed and BD-D03 release rules may block parts of the cycle; coordinate with decisions before running.
- Carry-over conditions (`M-02`, `M-03`, `EP-02-044`) remain; do not claim them fixed.
- No secret or production personal data may appear in logs or evidence.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-03-060.md` |
| **Blocked by** | — |
| **Notes** | Deployed staging digest `b39a40705fdbf0a46c196b2702b2a7ee45f7e855` (PR #307; Staging Fly deployment `50699459046`, Staging deployment gate `50699459173`) ran `scripts/e2e-ep03.mjs` with synthetic accounts: 80 PASS lines, 0 FAIL, Paystack test mode, `/v1/health/ready` ready/database ok. Full cycle (publish listing → discover → job → apply → accept → engagement → fund escrow → deliverable → approve → release → complete → earnings → double-blind reviews → messaging) and every deny path (unverified publish/apply/deliver, `tier_0` release/withdraw, non-party contract/milestone/messages/dispute reads, client-supplied rank/fee/eligibility/amount fields) proven on staging. Reconciliation from staging postings: escrow in `1000.0000`, released `1000.0000`, platform fee `100.0000`, held/refunded `0.0000` NGN; earnings gross `1000.0000` / fee `100.0000` / net `900.0000`. Fixed during verification: explicit service-layer participant filters for contract/milestone/engagement-dispute reads (staging DB role bypasses RLS), native select relayout after webfont load for deterministic capture, restored `platform.schema_migrations` in schema baseline. Evidence: `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/evidence/EP-03-060-staging-run.md`. No production change or real money movement. Next: `EP-03-061` evidence pack |
