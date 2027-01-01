# FND-002 — Cross-module contracts and contextual launch descriptor

> Prepared from `TASK_TEMPLATE.md` for the Shared Foundations cross-phase workstream (EES v2.2
> §8.1 `FND-<nnn>` exception). **Status: COMPLETED — founder approval recorded 1 January 2027.**
> Review evidence: `../execution-records/FND-002.md`.

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `FND-002` |
| **Task title** | Cross-module contracts and contextual launch descriptor |
| **Parent** | Shared Foundations cross-phase workstream (not an EP phase) |
| **Priority** | High — enables Phase 3 cross-module workflows and FAR-23 contextual entries |
| **GOV-09 class** | `[REVIEW]`: adds shared contract types/schemas in `packages/shared`; no runtime behaviour, routes or data access |
| **Execution order** | 2 of 4 |
| **Governing plan** | `SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md`; authorising gate `SHARED-FOUNDATIONS-ENTRY-RECORD.md` |
| **Risk level** | Standard — contract definitions only; security review covers launch-descriptor validation |
| **Selected specialists** | `code-reviewer` (mandatory); `architecture-reviewer` (contract boundary/versioning); `security-auditor` (launch-descriptor allow-list/no-payload-in-URL); `test-reviewer` (schema/allow-list tests). `ai-systems-reviewer` not required — no AI runtime/provider code; `database-reviewer` not required — no schema/migration. |
| **Selection rationale** | Contracts are the cross-module integration boundary and contextual launch descriptor is an authorisation-adjacent surface; architecture, security, code and test review are relevant. No DB or AI runtime changes. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Full diff, exports, types, tests | n/a — post-implementation mandatory |
| `architecture-reviewer` | Contract ownership/versioning, anti-coupling, launch descriptor shape | Advisory: proposal §3.2/§9, EES review 30 Dec 2026; post-implementation review |
| `security-auditor` | Launch-descriptor allow-list, ID-only URL rule, no payload/token leakage, no open redirect | Post-implementation mandatory |
| `test-reviewer` | Contract/negative/allow-list test adequacy | Post-implementation mandatory |
| `ai-systems-reviewer` | Not selected — no AI capability in this task | n/a |
| `database-reviewer` | Not selected — no schema/migration in this task | n/a |

## 2. Objective

Define typed, versioned cross-module contracts and a contextual launch descriptor in `packages/shared`
so future modules can pass allowed context and launch requests without coupling, trusting
client-supplied payloads, or putting content/PII/tokens in URLs.

## 3. Background and requirements

Founder planning approvals 30 Dec 2026: Lab first, Grow later; contextual Lab entry points (FAR-23);
cross-module integration contracts (FAR-07). Proposal §3.2/§9/§11. Existing deep links use entity IDs
only and server resolution; contextual launch must follow that rule.

| ID | Requirement | Source |
|---|---|---|
| R-01 | Define `ModuleLaunchDescriptor` with `module`, allow-listed `intent`, `sourceModule`, `sourceEntityId` (UUID), `scope` (`owner`/`business`?) | Proposal §3.2; FAR-23; architecture review 30 Dec 2026 |
| R-02 | Shared href builder emits identifiers + allow-listed intent only; never content/PII/tokens; rejects unknown module/intent/source; returns route path under `/lab` or `/grow` | Architecture review 30 Dec 2026; security |
| R-03 | Define `ProductCreativeContext`, `ProfessionalPortfolioContext`, `BrandKit` reference, `CreativeAssetRef`, `asset.published` event payload, `CampaignCreativeRequest` | Proposal §3.2; FAR-07/09 |
| R-04 | Version contract schemas (`version: 1` / `schemaVersion`); strict zod validation; no runtime reads, routes, UI or data access | Task scope; standards |
| R-05 | Export from `@hivorr/shared`; add contract tests including allow-list/negative cases | Repo conventions |
| R-06 | No `[OPEN]` decisions assumed (AI provider, retention, asset storage implementation, Lab/Grow implementation) | EES §5.6 |

## 4. Scope and exclusions

### 4.1 Included

- `packages/shared/src/module-contracts.ts` (or similar) with zod schemas + types + allow-lists:
  - `MODULE_LAUNCH_INTENTS` allow-list (e.g. `product_creative`, `portfolio_creative`, `proposal_draft`, `campaign_creative`) and per-module allowed intents;
  - `ModuleLaunchDescriptor` schema and `buildModuleLaunchHref` helper (pure, no runtime I/O);
  - `ProductCreativeContext`, `ProfessionalPortfolioContext`, `BrandKitRef`, `CreativeAssetRef`, `AssetPublishedEvent`, `CampaignCreativeRequest` (IDs/references and bounded metadata only; no files/binary content);
  - source resolution rules documented in comments (server resolves through public contracts under caller session; ownership/capability/consent enforced by owning module).
- Export from `packages/shared/src/index.ts`; current versioning constant.
- Tests in `tests/module-contracts.test.ts` (valid/invalid/allow-list/URL safety/version).

### 4.2 Excluded

- Any HTTP route, controller, service, DB table/migration, UI, Lab/Grow screens, AI provider calls.
- Implementing cross-module data reads or source contract resolution (Phase 3).
- Asset storage/brand kit persistence implementation (FAR-09/FAR-17).
- Changing existing contracts/activities/capabilities except adding exports; no changes to FND-001 registry beyond using shared `MODULE_IDS`.

## 5. Dependencies

- **Task dependencies:** FND-001 (module IDs/capability names) — satisfied on `feature/fnd-001-module-registry`; FND-002 branches from it.
- **Decisions:** FAR-20/FAR-01 planning approvals; no provider/retention/commercial assumptions.
- **Evidence rule:** linked tests/artifacts required.

## 6. Implementation plan

1. Read this task, proposal §3.2/§9, existing `packages/shared` patterns and deep-link conventions.
2. Add contract schemas/types/allow-lists + `buildModuleLaunchHref` and documented server-resolution rule.
3. Export from shared index; add contract/negative tests.
4. Run typecheck/lint/tests (shared package + contract suites); update execution record; independent reviews; founder approval.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `packages/shared/src/capabilities.ts` (`MODULE_IDS`) | Reuse module IDs; do not redefine |
| `packages/shared/src/activities.ts` / other shared schemas | Follow zod/export conventions |
| Existing deep links (`?id=`/route params) | Follow IDs-only pattern; no new URL payload convention |
| `samples of agent/contract patterns` | No duplication of runtime services |

## 8. Expected affected files

- `packages/shared/src/module-contracts.ts` — contracts, schemas, launch descriptor/helper.
- `packages/shared/src/index.ts` — exports.
- `tests/module-contracts.test.ts` — contract/negative tests.
- Execution record `Shared-Foundations/execution-records/FND-002.md`.

## 9. Acceptance criteria

- All named contracts exist, are exported, versioned and validated by zod.
- Launch descriptor rejects unknown module, unknown intent, malformed/oversized source entity id, extra payload fields; href contains only allow-listed identifiers/intent/source/scope.
- `buildModuleLaunchHref` produces paths for enabled modules/intents only; no content/PII/token parameters.
- No runtime routes/services/DB/UI/AI code; existing tests unchanged; targeted tests/typecheck/lint pass.

## 10. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | Requirements R-01–R06 satisfied with contract/negative tests | Test output |
| DoD-02 | Targeted tests, typecheck, lint pass | Command output |
| DoD-03 | Independent code/architecture/security/test reviews bound to final revision; findings dispositioned; second review after corrections | Review reports |
| DoD-04 | Execution record updated and founder task approval recorded | Links/approval |
| DoD-05 | No EP phase opened/closed; no runtime UI/AI/DB changes | Task record/review |

## 11. Testing and verification requirements

- Schema validation: valid descriptor/href round-trip; unknown module/intent/source rejected; extra fields stripped/rejected; bounds; version mismatch rejected.
- URL safety: serialized href contains no content/PII/token keys; URL length bounded.
- `pnpm typecheck`, `pnpm lint`, targeted vitest suites, `pnpm openapi:check` (no API diff expected).

## 12. Security and regression considerations

- Launch descriptor is IDs-only; server must resolve context under caller session and re-check capability/ownership/consent; URL is never proof of authorisation.
- No open-redirect surface; module/intent/source allow-lists closed.
- Contract schemas exclude secrets/PII payloads; no runtime side effects.

## 13. Independent specialist review requirements

- Mandatory `code-reviewer`; `architecture-reviewer`, `security-auditor`, `test-reviewer` selected; protocol v1.1 remediation/second review/founder approval apply.
