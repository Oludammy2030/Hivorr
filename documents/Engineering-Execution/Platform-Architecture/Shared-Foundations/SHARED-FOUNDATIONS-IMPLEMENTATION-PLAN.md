# Shared Foundations Workstream — Implementation Plan

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/Platform-Architecture/Shared-Foundations/SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md` |
| **Status** | APPROVED FOR PLANNING — 30 December 2026 (EES v2.1 `FND` workstream); task packages await individual G0 approval |
| **Identifier form** | `FND-<nnn>`, allocated sequentially and never reused |
| **Authorising gate** | `SHARED-FOUNDATIONS-ENTRY-RECORD.md` (founder-approved workstream entry record) |
| **Governing structure** | `ENGINEERING_EXECUTION_STRUCTURE.md` v2.1 §8.1; `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 |
| **Planning source** | `Phase-1-Foundations-Work-Package.md` (maps T1–T4 to FND-001–FND-004) |
| **Related** | `Ecosystem-Architecture-Proposal.md`, `Strategic-Development-Register.md` (FAR-03, 05, 06, 07, 13, 20, 22, 23) |

> This plan is **not** an EP phase plan. It does not add to `documents/Engineering-Execution/Engineering-Phase-Plan/`
> or `documents/Task-Implementation/`, and does not change the EP-00–EP-08 sequence. Each `FND`
> task requires its own task document, execution record, specialist reviews and founder approval
> before `COMPLETED`.

## 1. Scope

The Shared Foundations workstream delivers only the narrow shared seams required by the approved
Lab-first, module-capability and bounded-AI direction:

- module capability namespace and `platform` module registry;
- typed cross-module contracts and contextual launch descriptor;
- fail-closed shared AI foundation minimum slice;
- consent/retention/data-classification and safety design record.

**Out of scope:** Lab/Grow routes, UI or product features; live AI provider calls; Hub module cards;
social integrations; ÌMỌ̀ runtime; ỌGBỌ́N/ÒYE/ORACLE changes; any change to the six activities or
existing shells; any new dependent package without approved justification.

## 2. Task register

| ID | Title | Objective | Depends on | Owning gate | Status |
|---|---|---|---|---|---|
| `FND-001` | Module capability namespace and `platform` module registry | Server-side module access capability model and registry with caller-specific availability; no UI | Entry record; founder/architect amendment for capability names/module list if required | Workstream entry record | Proposed |
| `FND-002` | Cross-module contracts and contextual launch descriptor | Typed versioned contracts in `packages/shared`; no runtime reads/UI | `FND-001` capability names fixed or agreed | Workstream entry record | Proposed |
| `FND-003` | Shared AI foundation fail-closed seam | Provider-neutral fail-closed interface, config keys, audit/cost/approval/tool-policy seams; no SDK/network/credentials/AI UI | `FND-001` boundary decision (`ai` module vs platform-hosted); design consultation | Workstream entry record (not EP-06) | Proposed |
| `FND-004` | Consent, retention, classification and safety design record | Approved design/governance record for AI/creative data before any production storage or provider egress | Entry record; founder + counsel input | Workstream entry record | Proposed |

Execution order: `FND-004` may start as a design task; `FND-001` is the first implementation task;
`FND-002` follows once capability names are fixed; `FND-003` follows the module-boundary decision.
One task `In build` at a time.

## 3. Required G0 content per task

Each task document must follow `TASK_TEMPLATE.md` and EES §8.2 and record, at minimum:

- identifier `FND-<nnn>`, owning gate (this workstream entry record), objective, GOV-09 class, risk
  level and specialist selection against protocol §17 (including `ai-systems-reviewer`,
  `architecture-reviewer`, `security-auditor`, `test-reviewer`, `database-reviewer` where relevant);
- scope in/out, reuse check, dependencies, test plan including deny branches, evidence, audit
  readiness impact, rollback and approver;
- explicit statement that the task does not open/close/alter any EP phase and does not open EP-06;
- no reliance on `[OPEN]` decisions (provider selection, data-processing/residency/retention, cost
  model).

## 4. Gate and review discipline

- Implementation occurs in isolated worktrees from `origin/staging`, one authorised task at a time.
- Every task follows protocol v1.1: independent specialist review, remediation, second review where
  required, final verification and recorded founder task-completion approval before `COMPLETED`.
- Evidence must be bound to the final revision; confirmed defect corrections require
  fail-before/pass-after regression evidence.
- No `FND` task result may be represented as EP phase exit evidence or phase closure.

## 5. Exit criteria for the workstream

The workstream is complete only when a founder-approved **Shared Foundations exit-evidence record**
exists stating:

1. `FND-001`–`FND-004` are completed with review evidence and founder task approval (or explicitly
   deferred with recorded founder decision);
2. the platform module registry and capability model are operational server-side with deny-path
   tests;
3. contracts and launch descriptor are versioned and tested;
4. the fail-closed shared AI seam exists with no provider credential/network call and HSI tests
   preserved;
5. the consent/retention/classification design record is approved (or its open items explicitly
   recorded);
6. the record explicitly states it is **not** an EP phase G5 closure and opens no EP phase.

## 6. Next step before implementation

Allocate G0 task documents for `FND-001` (and `FND-004` if started in parallel) using
`TASK_TEMPLATE.md`, confirm the module-registry boundary and capability naming with the architect,
and record founder approval to begin **one** task. Amendment B (EES v2.2 adding EP-09 Hivorr Lab and
EP-10 Hivorr Grow) is not required for `FND` task execution but is required before any Lab
implementation.
