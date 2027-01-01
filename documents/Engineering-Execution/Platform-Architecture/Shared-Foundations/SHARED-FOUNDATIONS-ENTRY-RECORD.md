# Shared Foundations Workstream — Entry Record

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/Platform-Architecture/Shared-Foundations/SHARED-FOUNDATIONS-ENTRY-RECORD.md` |
| **Status** | **APPROVED — 30 December 2026** (Amendment A, EES v2.1) |
| **Owner** | Founder (AfriNova) |
| **Governing structure** | `ENGINEERING_EXECUTION_STRUCTURE.md` v2.1 §8.1 (`FND-<nnn>` cross-phase workstream exception) |
| **Workstream plan** | `SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md` |
| **Planning basis** | `documents/Engineering-Execution/Platform-Architecture/Ecosystem-Architecture-Proposal.md`, `Strategic-Development-Register.md`, `Phase-1-Foundations-Work-Package.md` |
| **Implementation status** | Entry approved; individual `FND` task packages are **not** yet authorised for build until their G0 records are approved |

## 1. Purpose and authorising gate

This entry record is the **authorising gate** for the Shared Foundations cross-phase workstream
(`FND-001` onwards). It exists because no EP phase entry gate is currently available: EP-01–EP-04 are
closed through G5, EP-05 is not opened and its entry gate is unmet, EP-06 is `Reserved`, and EP-07 /
EP-08 are `Conditional`.

The workstream prepares shared foundations for Hivorr's approved module and AI direction without
opening, closing or altering any EP phase, and without building in advance for EP-06.

## 2. Approved planning decisions this workstream serves

Recorded 30 December 2026:

- **Module access model (FAR-20):** Lab/Grow are top-level module capabilities (`lab.*`, `grow.*`)
  separate from the six activities, on `hivorr.com` routes; no new subdomain.
- **Lab MVP scope (FAR-01):** flyers/graphics + PDF/documents + product-to-creative; promo
  video/audio deferred; Lab first, Grow later.
- **First bounded AI surface:** Lab text/image generation — live provider use still requires separate
  founder approval (provider, data-processing, residency, retention remain `[OPEN]`).
- **Shared AI foundation (FAR-05/FAR-06):** minimum fail-closed slice only; provider-neutral
  architecture; no provider SDK, credential, network call, prompt runtime or user-facing AI.

## 3. Authorised scope (FND workstream)

Described in detail in `SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md`; summary:

| ID | Working title | Status |
|---|---|---|
| `FND-001` | Module capability namespace and `platform` module registry | Proposed — G0 record required |
| `FND-002` | Cross-module contracts and contextual launch descriptor | Proposed — G0 record required |
| `FND-003` | Shared AI foundation fail-closed seam | Proposed — G0 record required |
| `FND-004` | Consent, retention, classification and safety design record | Proposed — G0 record required |

## 4. Constraints and boundaries

1. **No EP phase changes.** `FND` tasks never open, close or substitute for an EP phase and never
   count toward any phase's exit evidence. At most one `FND` task is `In build` at a time, and not
   concurrently with an EP phase `In build` without a recorded founder/architect non-conflict
   decision.
2. **EP-06 remains `Reserved`.** `FND-003` is the fail-closed seam only and does not open EP-06 or
   create EP-06 exit evidence. Any live AI provider call or user-facing AI requires EP-06's entry
   gate or a separate founder-approved re-scope.
3. **No live provider or credentials.** No AI provider SDK, network call, credential, model routing,
   prompt execution, user-facing assistant, Lab/Grow UI or route is built by this workstream.
4. **No new visual identity.** Any future Hub module cards require a separate approved task and
   founder-approved tokens; Option A (no Lab/Grow cards in Hub now) stands.
5. **Open decisions remain open.** Provider selection, data-processing/residency/retention, AI
   commercial model and retention periods must not be resolved by any `FND` task.
6. **Other governance still applies.** `ARCHITECTURE.md`, permission matrix, database rules,
   standards, OWASP baseline and sequential protocol v1.1 (four-specialist review, remediation,
   second review, founder task approval) apply to every `FND` task. Any new module/schema or
   capability/matrix change requires the corresponding founder/architect amendment before
   implementation.
7. **No phase closure.** The workstream closes through a founder-approved workstream exit-evidence
   record that explicitly states it is not an EP phase G5 closure.

## 5. Approval record

| Field | Value |
|---|---|
| Approved by | Founder (AfriNova) |
| Date | 30 December 2026 |
| Basis | Founder approval of Amendment A (EES v2.1) and the architecture reviewer recommendation of 30 December 2026 |
| Conditions | Each `FND` task requires its own G0 record, risk-based specialist selection and founder task-completion approval; Amendment B (EP-09/EP-10) remains required before any Lab/Grow implementation |
