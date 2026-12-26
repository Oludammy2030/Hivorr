# EP-02-070 — EP-02 E2E suite and staging verification

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-02-070` |
| **Task title** | EP-02 E2E suite and staging verification |
| **Parent phase** | `EP-02` — Trust, Identity & Financial Integrity Engine |
| **Priority** | Critical |
| **GOV-09 class** | [REVIEW] (provisional; confirm at G0) |
| **Execution order** | 37 of 40 |
| **Governing plan** | EP-02 phase plan §10, Stage H |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-ENTRY-RECORD.md` |

## 2. Objective

Run the full exit-gate flow on staging: registration → six lane submissions → control review → approve/reject → audit → sandbox deposit match/mismatch → payout refusal for unbound/unverified → VFD certification.

## 3. Scope

### 3.1 Included

- Run the full exit-gate flow on staging: registration → six lane submissions → control review → approve/reject → audit → sandbox deposit match/mismatch → payout refusal for unbound/unverified → VFD certification.
- Full exit-gate E2E flow on staging.
- Six lane submissions, control review, deposit match/mismatch and payout refusal.
- Recorded staging digest and every deny branch.

### 3.2 Excluded

- Any Buy, Hire, Errand, Sell, Offer-services or Logistics transaction flow.
- Escrow release timing, dispute outcomes, refunds or cancellation policy while BD-D03 is open.
- Fee computation, take-rate application, commission or promoted placement.
- Multi-currency conversion or FX.
- Production deployment or G4.
- Any edit to `src/app/App.tsx`, `VISUAL-IDENTITY.md`, the permission matrix, the database rules or `ARCHITECTURE.md`.
- Any new phase scope.
- A closure signed without evidence.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | The task objective and scope in §2–§3 are implemented exactly. | Task document; EP-02 plan §10 |
| R-02 | Approved architecture, security and database rules are respected. | `AGENTS.md`; `ARCHITECTURE.md`; standards; database rules |
| R-03 | Existing modules, services and utilities are inspected and reused; no parallel implementation is introduced. | `AGENTS.md` §3; EES §8.4 |
| R-04 | The service layer remains authoritative and RLS remains defence in depth. | `ARCHITECTURE.md` §10.2; database rules §6.2 |
| R-05 | Relevant tests, including every deny path, are implemented and pass. | Standards §10; EP-02 plan §4 |
| R-06 | No marketplace transaction flow, production deployment or out-of-scope feature is added. | EP-02 plan §5.2 |
| R-07 | The expected outcome is: The E2E suite passes against the deployed digest; every deny branch is asserted; the staging digest is recorded; failures block closure. | EP-02-070 |

## 5. Dependencies

- **Task dependencies:** EP-02-015/016/045/052/053/054/055/060/061; staging deployment.
- **Phase prerequisite:** `EP-02-001` must record EP-01 G5 and every entry decision before this task is eligible.
- **Global prerequisites:** EP-01 G5; funds-custody register; VFD written scope; KYC ladder; verification vendor; second reviewer.
- **Evidence rule:** a dependency is satisfied only by a linked artefact, not by a status sentence.

## 6. Implementation plan

1. Read this task document, the approved phase plan, the EP-02 entry record and the relevant approved documents.
2. Inspect every task record and the phase completion criteria.
3. Run the E2E suite against the deployed staging digest.
4. Assemble the evidence pack with stable identifiers.
5. Conduct the security and quality review.
6. Record residual risks and unmet criteria.
7. Present the closure record for signature.
8. Produce the evidence, update this document, update the tracker and write the execution record.

## 7. Existing components and reusability

Inspect before creating. Reuse or extend the following; do not create a parallel implementation:

- EP-01 evidence-pack and review templates.
- EP-01 staging smoke and E2E harness.
- Existing CI artifacts and release manifest.
- The phase plan §12 completion criteria.

The task DoD must record what was inspected and why nothing existing served the need.

## 8. Files and systems affected

Anticipated paths; update this section if implementation reveals more.

- `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-EVIDENCE-PACK.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-REVIEW.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-CLOSURE.md`
- `tests/e2e/**`

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | The expected outcome is achieved: The E2E suite passes against the deployed digest; every deny branch is asserted; the staging digest is recorded; failures block closure. | Linked artefact in the execution record |
| DoD-02 | Every dependency is satisfied or explicitly recorded as a blocker | Dependency table |
| DoD-03 | `pnpm typecheck`, `pnpm lint`, `pnpm test` and the relevant database/contract gates pass | Command output |
| DoD-04 | Every new allow path has a deny test where the task touches verification, finance, evidence or admin authority | Test names and results |
| DoD-05 | The audit-readiness impact note is recorded where the task touches identity, money, personal data or a trust boundary | Impact note |
| DoD-06 | No parallel implementation, duplicate vocabulary or unapproved dependency is introduced | Reuse check |
| DoD-07 | Task document, tracker and execution record are current | Links |
| DoD-08 | No production code or feature outside EP-02 scope is added | Diff review |

## 10. Acceptance criteria

- The behaviour described in the objective is observable on staging or in an automated test.
- A reviewer who did not write the change can inspect the evidence and reach the same conclusion.
- The deny path is proven, not asserted.
- No marketplace transaction flow is added.
- The change remains inside the approved phase scope.

## 11. Testing and validation

Planned tests; no run is claimed until the execution record records the result.

- Full E2E exit-gate flow on staging.
- Evidence-index completeness check.
- Seeded gate failures prove the gates block.
- No unmitigated critical or high finding.

## 12. Risks and considerations

- Evidence is asserted rather than produced.
- The phase closes with an unmet criterion.
- The staging digest is not the tested digest.
- The phase entry gate may remain blocked; no implementation may start while `EP-02-001` is blocked.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` (control-review leg complete 2026-12-20; VFD certification leg retired by founder decision 2026-12-20; `C16` met) |
| **Execution date** | 2026-12-05, re-run 2026-12-16, re-run and control review 2026-12-20; refresh-loop code-review follow-up 2026-12-25 |
| **Execution record** | `documents/Task-Implementation/EP-02/execution-records/EP-02-070.md` |
| **Blocked by** | None. The control-review leg is complete: `admin@hivorr.com` signed in through Cloudflare Access + TOTP and approved six fresh cases from the real portal on 2026-12-20 (§5e). VFD was retired by the founder decision of 2026-12-20, so the VFD certification leg is not applicable. The exit gate's deposit sub-check remains a documented `NOTE` because the founder-held `PAYSTACK_SECRET_KEY_TEST` is not in CI; the deposit path itself was proven end to end in the record §5b. |
| **Notes** | The runnable exit gate passes on the deployed staging digest `00b4383` (2026-12-20: 12 `PASS` lines, 6/6 lanes submitted, database ok, digest read from `/v1/health/ready`); the earlier run on `e9df5b3` passed twice. The gate found and forced fixes for the CSP block (#198), the dropped `docKind` (#199), the ClamAV OOM at 2 GB, the worker-before-engine startup ordering and the retry backoff (migration `20261205000100`). The `b670959` run exposed a blocking `SUBMITTED`/`UNDER_REVIEW` review-decision defect, fixed in `20261220000100`; the `00b4383` gate then produced six fresh cases and the founder's six portal approvals were verified (six `approved`/`DECIDED` reviews, six `UNDER_REVIEW -> APPROVED` decisions, submissions and lane cases `APPROVED`, tier `tier_1`, six `verification.approved` audit rows). The deposit path is proven end to end (§5b). VFD was retired by the founder decision of 2026-12-20 (recorded in `EP-02-ENTRY-RECORD.md` §4B.5 and `EP-02-VFD-RETIREMENT-IMPACT-NOTE.md`); no VFD certification exists or is required. Follow-up code review 2026-12-25: F-01 (Medium, single-flight microtask race) and F-02 (Low, synchronous loader throw) are **`COMPLETED`** after correction in `refresh-loop.ts`, four new regression tests, test/typecheck/lint evidence, and an independent read-only `code-reviewer` verdict of **PASS** (execution record §4a.1). |

### 13.1 Follow-up code-review findings — 2026-12-25

| Finding | Severity | Status | Record |
|---|---|---|---|
| F-01 — single-flight microtask race can bypass serialization | Medium | **`COMPLETED`** | `execution-records/EP-02-070.md` §4a.1 |
| F-02 — synchronous loader throw escapes as a synchronous exception | Low | **`COMPLETED`** | `execution-records/EP-02-070.md` §4a.1 |

The follow-up modified only `src/features/profile/verification/refresh-loop.ts` and
`tests/verification-refresh-loop.test.ts`; the implementation and reviewer reports, including the
10/10 targeted test result, original-implementation failure check, typecheck/lint results, and the
reviewer's scoped **PASS**, are preserved in `execution-records/EP-02-070.md` §4a.1.

