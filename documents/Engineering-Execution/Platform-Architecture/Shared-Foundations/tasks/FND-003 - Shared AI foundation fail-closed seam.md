# FND-003 — Shared AI foundation fail-closed seam

> Prepared from `TASK_TEMPLATE.md` for the Shared Foundations cross-phase workstream (EES v2.2
> §8.1 `FND-<nnn>` exception). **Status: COMPLETED — founder approval recorded 1 January 2027.**
> Decision recorded for this task: shared AI foundation services are hosted in the existing
> `platform` module (`server/src/modules/platform` + `platform.*` tables), avoiding a new module
> boundary pending a future architecture decision. Review evidence:
> `../execution-records/FND-003.md`.

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `FND-003` |
| **Task title** | Shared AI foundation fail-closed seam |
| **Parent** | Shared Foundations cross-phase workstream (not an EP phase) |
| **Priority** | Critical dependency for Lab/ÌMỌ̀ future AI; **does not open EP-06** |
| **GOV-09 class** | `[REVIEW]`: new platform tables/migration + provider-neutral interface; no live provider/credential/network/AI UI |
| **Execution order** | 3 of 4 |
| **Governing plan** | `SHARED-FOUNDATIONS-IMPLEMENTATION-PLAN.md`; authorising gate `SHARED-FOUNDATIONS-ENTRY-RECORD.md` |
| **Risk level** | High — future AI trust boundary; explicit security/AI review required |
| **Selected specialists** | `code-reviewer` (mandatory); `architecture-reviewer` (platform hosting/reuse vs HSI seam); `security-auditor` (fail-closed/provider boundary/RLS); `test-reviewer` (deny/fail-closed tests); `ai-systems-reviewer` (AI architecture/governance); `database-reviewer` (migration/RLS/grants). |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Full diff, HSI seam preservation, tests | Post-implementation mandatory |
| `architecture-reviewer` | Platform hosting decision, reuse of HSI seam, module boundary | EES governance review 30 Dec 2026; post-implementation review |
| `security-auditor` | Fail-closed, tool policy deny-by-default, no provider SDK/network/credentials, RLS/grants, audit | Post-implementation mandatory |
| `test-reviewer` | Fail-closed/deny/policy/cost/quota tests | Post-implementation mandatory |
| `ai-systems-reviewer` | AI foundation interface, orchestration boundary, EP-06 reserved boundary | Post-implementation review |
| `database-reviewer` | Migration, RLS, append-only/approval tables | Post-implementation mandatory |

## 2. Objective

Establish a provider-neutral, fail-closed shared AI foundation minimum slice in `platform`
(interfaces, tool policy, quota/cost/approval seams, append-only usage/audit records) reusable by
future Lab/ÌMỌ̀ without enabling any AI provider, credential, network call, prompt runtime or
user-facing AI, and without opening EP-06.

## 3. Background and requirements

EES v2.2 §8.1: fail-closed shared AI seam is owned by FND and does not open EP-06. Founder
planning approvals 30 Dec 2026: first bounded AI surface is Lab text/image generation, but provider
selection/data-processing/residency/retention remain `[OPEN]`; live provider calls require EP-06
entry gate or founder-approved re-scope. HSI Phase 4 seam at `server/src/integrations/ai/index.ts`
must be preserved (fail-closed tests unchanged).

| ID | Requirement | Source |
|---|---|---|
| R-01 | Provider-neutral modality interface for `text.generate`, `image.generate`, `image.edit`; default unconfigured provider fails closed | Task plan; architecture review |
| R-02 | Preserve existing HSI `AiProvider`/`UnconfiguredAiProvider` exports and semantics | HSI-004; architecture review |
| R-03 | Deny-by-default tool allowlist (`AI_TOOL_POLICY` empty by default) and approval policy (side-effecting/external actions require human approval) | Security/AI governance; AGENTS Rule 1/4 |
| R-04 | Usage/cost metering pure functions (integer micro-units, no floats) + quota evaluation | Proposal §14; FAR-14 |
| R-05 | Append-only AI usage events + approval request records in `platform.*` with RLS/account scoping and least-privilege grants; no provider content/secret storage | Database rules; FAR-13/22 |
| R-06 | No provider SDK, network call, credential, model routing, prompt execution, user-facing assistant or Lab generation; no `[OPEN]` decision assumed | Task scope; EES §5.6 |
| R-07 | Tests cover interface fail-closed, tool deny, approval requirement, cost/quota, HSI seam regression; DB probes for new tables | DoD |

## 4. Scope and exclusions

### 4.1 Included

- `server/src/integrations/ai/foundation.ts` — provider-neutral interfaces, `UnconfiguredAiFoundationProvider`,
  strict modality/tool types, `AI_TOOL_POLICY` empty allowlist and assertion; re-exported from
  `server/src/integrations/ai/index.ts` without altering existing HSI `AiProvider`.
- `server/src/domain/ai-foundation.ts` — pure validation/types for usage events, approval policy,
  cost calculation (integer micros), quota evaluation, allowed agent identities, fail-closed status.
- Migration `platform.ai_usage_events` (append-only; account-scoped RLS; select/insert to
  `hivorr_api`) and `platform.ai_approval_requests` (account-scoped RLS; status pending/approved/rejected;
  no provider payload storage).
- `server/src/modules/platform/ai-foundation.service.ts` — service seams to record usage/approval
  requests within identity-scoped transactions; reports unconfigured provider status; throws
  `AiFoundationUnavailableError` if execution attempted (no live call).
- Tests `tests/ai-foundation.test.ts` + DB probes in `scripts/test-db-migrations.mjs`; schema
  baseline regenerated.
- No HTTP route/controller (internal seam only).

### 4.2 Excluded

- Any live AI provider adapter/API key, network call, model routing, prompt template/runtime,
  conversation UI, Lab/Grow generation, ÌMỌ̀ runtime, HSI ỌGBỌ́N/ÒYE changes.
- Opening EP-06 or modifying EP-06 reserved status.
- Storing provider credentials or prompt/response content in DB; provider/data-processing retention
  decisions (FAR-13/22 remain `[OPEN]`).

## 5. Dependencies

- **Task dependencies:** FND-001/FND-002 completed.
- **Decisions:** platform-hosted shared AI services accepted for this task; provider selection,
  data-processing/residency/retention and commercial model remain `[OPEN]` and are **not** assumed.
- **Evidence rule:** linked tests/DB probes/reviews required.

## 6. Implementation plan

1. Read existing HSI AI seam/tests, platform audit/migration patterns, database rules.
2. Add foundation interfaces/tool policy + pure domain logic with tests.
3. Add migration + service seam; DB probes; regenerate schema baseline.
4. Run typecheck/tests/lint/migrations/DB tests; execution record; independent specialist reviews; founder approval.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/integrations/ai/index.ts` | Preserve existing HSI exports; extend with foundation exports |
| `server/src/domain/capabilities.ts` patterns | Pure deterministic functions |
| `platform` schema/RLS/grants + `platform.uuidv7()` | Reuse migration/role conventions |
| Identity-scoped transactions (`loadAccessContext`, `withTransaction`) | Service methods accept client/identity like FND-001 |
| Existing HSI tests | Keep passing unchanged |

## 8. Expected affected files

- `server/src/integrations/ai/foundation.ts` (new), `server/src/integrations/ai/index.ts`
- `server/src/domain/ai-foundation.ts` (new)
- `server/src/modules/platform/ai-foundation.service.ts` (new), `server/src/modules/platform/index.ts`
- `supabase/migrations/20270101000200_platform_add_ai_foundation.sql`
- `tests/ai-foundation.test.ts`; `scripts/test-db-migrations.mjs`; `supabase/schema-baseline.txt`
- Execution record `Shared-Foundations/execution-records/FND-003.md`

## 9. Acceptance criteria

- Provider status is `unconfigured`, `configured=false`, execution unavailable; any generation call fails closed.
- Tool policy empty/deny-by-default; side-effecting actions require approval; usage/cost integers bounded; quota evaluation denies over-budget/unconfigured.
- Existing HSI AI tests and Phase 4 behavior unchanged.
- Migration applies with RLS/grants; DB probes pass; no provider/network/credential/AI code; no EP-06 opened.

## 10. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01–R07 satisfied with tests/DB probes | Test output |
| DoD-02 | Typecheck, lint, migrations lint, openapi check (no API diff expected), targeted tests, DB migration test pass | Output |
| DoD-03 | Specialist reviews bound to final revision; findings dispositioned; second review after corrections | Reports |
| DoD-04 | Execution record and founder approval recorded | Links |
| DoD-05 | No EP phase opened/closed; no live provider/AI UI; HSI seam preserved | Record/review |

## 11. Testing and verification requirements

- Foundation fail-closed status/error; tool allow/deny; approval requirement; cost/quota edge cases; HSI seam regression.
- DB migration probes for tables/RLS/grants/constraints; `pnpm test:db`; schema baseline regeneration.
- `pnpm typecheck`, `pnpm lint`, `pnpm lint:migrations`, targeted vitest, `pnpm config:check`.

## 12. Security and regression considerations

- No provider credential/network/SDK; unconfigured default; provider outage independence.
- Tool allowlist deny-by-default; human approval required for side effects; no direct DB/provider access.
- RLS account scope on new tables; append-only usage events; no prompt/response content stored.
- No changes to existing capabilities/activities/HSI endpoints.

## 13. Independent specialist review requirements

- Mandatory `code-reviewer`; `architecture-reviewer`, `security-auditor`, `test-reviewer`, `ai-systems-reviewer`, `database-reviewer` as selected under protocol v1.1 §17; second review after corrections; founder approval before `COMPLETED`.
