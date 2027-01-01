# FND-004 — Consent, retention, classification and safety design record

> Prepared from `TASK_TEMPLATE.md` for the Shared Foundations cross-phase workstream (EES v2.2
> §8.1 `FND-<nnn>` exception). **Status: COMPLETED — design record prepared and founder approval
> recorded 1 January 2027; open legal/retention/residency/provider items remain founder/counsel
> decisions. Documentation-only task (no production code).**

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `FND-004` |
| **Task title** | Consent, retention, classification and safety design record |
| **Parent** | Shared Foundations cross-phase workstream (not an EP phase) |
| **Priority** | High — governance prerequisite before any production AI/creative/social data storage or provider egress |
| **GOV-09 class** | `[FOUNDER]`/`[REVIEW]`: governance design record; no code or schema |
| **Execution order** | 4 of 4 |
| **Governing plan** | `SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md`; authorising gate `SHARED-FOUNDATIONS-ENTRY-RECORD.md` |
| **Risk level** | High governance/compliance; outputs are proposals with `[OPEN]` legal items, not legal advice |
| **Selected specialists** | `security-auditor` (privacy/safety/egress controls), `ai-systems-reviewer` (AI data/approval boundaries), `architecture-reviewer` (data ownership/module contract fit). `code-reviewer` not applicable (no code). |

## 2. Objective

Produce a written governance/design record for consent, data classification, provider egress,
retention/residency, moderation/output validation and evidence boundaries so no production
AI/creative/social data is stored or transmitted before the corresponding founder/counsel decisions
are recorded.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Consent records model (purpose, scope, grant/revocation, audit) and user notice requirements | FAR-13; proposal §11 |
| R-02 | Data classification for AI prompts/context, creative assets, brand kits, social tokens, conversations/memory | FAR-13/22 |
| R-03 | Provider egress rules: per-provider allowed data classes, minimisation, no secrets/sensitive/KYC/security data to product AI, no direct DB/internal access | FAR-06/13; AGENTS Rule 4 |
| R-04 | Retention/residency proposals explicitly `[OPEN]` where decisions are not made; no invented legal periods | Standards §19; ARCHITECTURE §16.4 #7/#16 |
| R-05 | Moderation/output validation, prompt-injection and human-approval policy; evidence boundary (Lab outputs never accepted as KYC/verification/dispute/financial evidence) | FAR-18; specialist reports 30 Dec 2026 |
| R-06 | Audit/provenance requirements and open decisions register for founder/counsel | Standards §19 |

## 4. Scope

**Included:** design record `FND-004-CONSENT-RETENTION-CLASSIFICATION-SAFETY-DESIGN.md`; `[OPEN]`
decision list; controls proposed for Phase 1–3 tasks.

**Excluded:** implementing consent UI/store, retention jobs, provider contracts, legal advice or
policy sign-off (founder/counsel own legal classification).

## 5. Outputs

- `../FND-004-CONSENT-RETENTION-CLASSIFICATION-SAFETY-DESIGN.md` — the design record.
- `../execution-records/FND-004.md` — execution record.
- No code, schema, migration, configuration or approved-context document change.

## 6. Acceptance criteria

- All R-01..R06 covered with explicit owner/status; legal/retention/residency items marked `[OPEN]`
  with owner founder/counsel; no unsupported legal claims; evidence boundary recorded; controls
  traceable to future tasks (FND-005/Phase 3/EP-09/EP-10).
