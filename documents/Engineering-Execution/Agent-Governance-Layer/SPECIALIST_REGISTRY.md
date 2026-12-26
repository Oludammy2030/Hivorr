# Hivorr Specialist Registry — Founder-Approved Baseline

| Field | Value |
|---|---|
| **Document** | Specialist Registry & Capability Catalogue (Founder-approved baseline) |
| **Version** | 1.0 — Founder-approved baseline (adopted 2026-12-26); `EP-04-071` revision pending founder approval |
| **Date** | 2026-12-26 |
| **Status** | **FOUNDER-APPROVED BASELINE — adopted by founder approval `FOUNDER-EP-04-070-2026-12-26` (2026-12-26); `EP-04-071` `AGL-D07` static validation/status update pending founder approval** |
| **Approval authority** | Founder (AfriNova) |
| **Purpose** | Canonical Founder-approved index of the ten existing registered read-only specialist subagents, referencing their instruction files and recorded approvals without replacing or modifying them |

> **Founder-approved baseline notice.** This registry is the Founder-approved baseline index/snapshot adopted by `FOUNDER-EP-04-070-2026-12-26` (2026-12-26) and updated under `EP-04-071` with static validation alignment (pending founder approval of `EP-04-071`). Individual `.opencode/agents/*.md` files, Protocol v1.1, approved `documents/Context/` documents and recorded founder approvals remain authoritative. This registry does not grant, change or widen any agent permission or policy authority.

## 1. Registry summary

| Agent ID | Path | Class | Approval/authority basis | Status |
|---|---|---|---|---|
| `code-reviewer` | `.opencode/agents/code-reviewer.md` | Mandatory (Protocol v1.1 §4) | Mandatory registered team integrated by Protocol v1.1 approval `FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25` | Active read-only specialist |
| `security-auditor` | `.opencode/agents/security-auditor.md` | Mandatory (Protocol v1.1 §4) | Mandatory registered team integrated by Protocol v1.1 approval `FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25` | Active read-only specialist |
| `architecture-reviewer` | `.opencode/agents/architecture-reviewer.md` | Mandatory (Protocol v1.1 §4) | Mandatory registered team integrated by Protocol v1.1 approval `FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25` | Active read-only specialist |
| `test-reviewer` | `.opencode/agents/test-reviewer.md` | Mandatory (Protocol v1.1 §4) | Mandatory registered team integrated by Protocol v1.1 approval `FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25` | Active read-only specialist |
| `financial-systems-reviewer` | `.opencode/agents/financial-systems-reviewer.md` | Additional §17 reviewer | Founder approval `FOUNDER-EP-04-064-2026-12-25` (availability as additional §17 reviewer; formal normative incorporation not approved) | Active read-only specialist |
| `database-reviewer` | `.opencode/agents/database-reviewer.md` | Additional §17 reviewer | Founder approval `FOUNDER-EP-04-065-2026-12-25` (availability as additional §17 reviewer; formal normative incorporation not approved) | Active read-only specialist |
| `devops-platform-engineer` | `.opencode/agents/devops-platform-engineer.md` | Additional §17 reviewer | Founder approval `FOUNDER-EP-04-066-2026-12-25` (availability as additional §17 reviewer; decisions 1–4 approved, decision 5 normative changes not approved) | Active read-only specialist |
| `ai-systems-reviewer` | `.opencode/agents/ai-systems-reviewer.md` | Additional §17 reviewer | Founder approval `FOUNDER-EP-04-067-2026-12-25` (availability as additional §17 reviewer; formal normative incorporation considered separately) | Active read-only specialist |
| `ui-ux-product-experience-specialist` | `.opencode/agents/ui-ux-product-experience-specialist.md` | Additional §17 reviewer | Founder approval `FOUNDER-EP-04-068-2026-12-25` (availability as additional §17 reviewer; formal normative incorporation considered separately); upgraded UI/UX & Product Experience Specialist remit approved by founder 2026-12-26 with read-only permissions unchanged | Active read-only specialist |
| `business-domain-reviewer` | `.opencode/agents/business-domain-reviewer.md` | Additional §17 reviewer | Founder approval `FOUNDER-EP-04-069-2026-12-25` (availability as additional §17 reviewer; formal normative incorporation considered separately) | Active read-only specialist |

**Approval evidence locations:** task documents and execution records under `documents/Task-Implementation/EP-04/tasks/` and `documents/Task-Implementation/EP-04/execution-records/EP-04-064.md` … `EP-04-069.md`; phase tracker §6.1/history and phase overview status records.

## 2. Remits, boundaries and peer-reference observations

| Agent ID | Description / primary remit summary | Boundary/overlap anchors in current agent file | Peer-agent references observed in current instruction file (2026-12-25 snapshot) |
|---|---|---|---|
| `code-reviewer` | Independent code, architecture and security reviewer: implementation correctness, quality/maintainability, defect/regression detection, unsafe patterns, code-level security, standards/architecture consistency, second review | Implementation correctness and code-level quality; independent review evidence not founder approval; founder-only task completion | No peer-specialist names observed; boundaries reference main developer, founder and human assessors only |
| `security-auditor` | Independent cybersecurity research, threat intelligence, vulnerability/attack-surface assessment and defence specialist | Safe-testing/read-only boundaries; ongoing research/threat-intelligence governance under Protocol §19; no destructive/unauthorised active testing | References `architecture-reviewer`, `code-reviewer`, `test-reviewer`; no newer-specialist names |
| `architecture-reviewer` | Independent software architecture reviewer: system/application architecture, boundaries, module/API/integration/data architecture, trade-offs, migration risks | Recommends simplest adequate architecture; implementation recommendations consistent with approved architecture; no peer-to-peer assumption | References `code-reviewer`, `security-auditor`, `test-reviewer`; no newer-specialist names |
| `test-reviewer` | Independent software test and quality assurance reviewer: strategy, coverage quality, acceptance criteria, regression, boundary/failure, concurrency, security/financial tests, evidence honesty | Distinguishes static inspection from executed tests; test adequacy and verification evidence | References `architecture-reviewer`, `code-reviewer`, `security-auditor`; no newer-specialist names |
| `financial-systems-reviewer` | Independent financial systems engineering/review: financial integrity, ledger, wallet, escrow, payment, settlement, reconciliation, financial arithmetic and financial controls | No financial correctness/control authority outside financial systems remit; dual-control/high-impact approval boundaries; read-only/no financial operations | References `security-auditor`, `database-reviewer`, `architecture-reviewer`, `test-reviewer`, `code-reviewer`; does not name later specialists such as `ui-ux-product-experience-specialist`, `ai-systems-reviewer`, `devops-platform-engineer` or `business-domain-reviewer` |
| `database-reviewer` | Independent database engineering/review: schema design, constraints, indexes/queries, migrations, transactions/concurrency/isolation/locking, integrity, retention/archival, RLS/grants, backup/restoration, DB availability/DR, observability | Database design/integrity/performance/security/retention/backup semantics retained; no DB/migration authority; no schema/RLS/backup authority for non-database specialists | References `architecture-reviewer`, `security-auditor`, `financial-systems-reviewer`, `code-reviewer`, `test-reviewer`; no later-specialist names |
| `devops-platform-engineer` | Independent DevOps/platform engineering, infrastructure, Cloudflare/DNS, environments, CI/CD, deployment, observability and reliability specialist | Operational infrastructure/backup/DR/monitoring vs database-reviewer data integrity/schema/DB-recovery semantics; no production/deployment authority; read-only | References `security-auditor`, `architecture-reviewer`, `code-reviewer`, `test-reviewer`, `database-reviewer`, `financial-systems-reviewer`; no `ui-ux-product-experience-specialist`, `ai-systems-reviewer` or `business-domain-reviewer` |
| `ai-systems-reviewer` | Independent AI systems architecture, safety, security, privacy, governance, model/agent/tool/evaluation risk reviewer | AI scope `[OPEN]`, deterministic-core boundary, human-approval/high-impact safeguards, no AI runtime/tool authority; AI systems governance retained; boundary anchors: AI retrieval/data-flow/provider/tool/rollout controls vs database-reviewer data-layer integrity/RLS/retention/backup, financial-systems-reviewer financial correctness/dual-control design, and devops-platform-engineer platform/CI-CD/egress/secrets/infrastructure monitoring | References `security-auditor`, `architecture-reviewer`, `code-reviewer`, `test-reviewer`, `database-reviewer`, `financial-systems-reviewer`, `devops-platform-engineer`; no `ui-ux-product-experience-specialist` or `business-domain-reviewer` |
| `ui-ux-product-experience-specialist` | Independent UI/UX and product experience specialist: interface design, usability and journeys, responsive/adaptive design, accessibility evaluation (WCAG 2.2 AA framework), design-system governance, research/benchmarking, quality assessment, implementation-ready recommendations and pre/post-implementation review across the Hivorr ecosystem | Interface/user-journey/usability ownership; accessibility/design-system-fidelity boundaries; no UX/design implementation authority; browser/external research only where separately authorised and available | References `code-reviewer`, `security-auditor`, `architecture-reviewer`, `test-reviewer`, `financial-systems-reviewer`, `ai-systems-reviewer`, `database-reviewer`, `devops-platform-engineer`; no `business-domain-reviewer` |
| `business-domain-reviewer` | Independent business-domain architecture, business rules, entities/lifecycles, operational workflows, roles/accountability, dispute/continuity/extensibility and service-delivery reviewer | Business-policy/founder authority limits; financial boundary (no financial-correctness/control assurance); database/AI/UX/architecture/security/code/test/devops boundaries; no policy invention | References all nine peer specialists: `ui-ux-product-experience-specialist`, `architecture-reviewer`, `security-auditor`, `financial-systems-reviewer`, `database-reviewer`, `devops-platform-engineer`, `ai-systems-reviewer`, `code-reviewer`, `test-reviewer` |

**Observation limits:** these are text-search observations from the current instruction files, not a judgment that any role is deficient. Newer agents could not reference specialists created later, and existing agent files were not modified. Reciprocity/normalisation remains deferred (`AGL-D05`).

## 3. Permission and file baseline (snapshot 2026-12-25; statically validated under `EP-04-071`)

All ten agents were verified with `opencode debug agents` as `mode: subagent`, `steps: 30`, `hidden: false`, effective permissions include `edit: * deny`, `shell: * ask`, `browser: * deny`, `skill browser: deny` (inherited/global rules unchanged; `*:* allow` and `.env` read rules remain inherited defaults; no permission widening). Static validation under `EP-04-071` (`pnpm agents:check`) verifies the declared frontmatter/permission baseline without modifying files; runtime effective-permission introspection remains via `opencode debug agents` and independent review.

| Agent file | SHA-256 (snapshot) | Length | Modified (local recorded) | Frontmatter permission declarations observed | Effective read-only outcome |
|---|---|---|---:|---|---|
| `.opencode/agents/code-reviewer.md` | `0C22D8100BD9D3078202F4BA4638446DB90AE74778D1632D13F0FCCC39078994` | 6287 | 2026-12-25 12:59:30 | edit deny; shell ask (no explicit browser/skill entries) | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/security-auditor.md` | `E021C06F214FD115CCCB66CF2751495803C91CA66D626171F44270B45B96723A` | 17954 | 2026-12-25 13:51:23 | edit deny; shell ask (no explicit browser/skill entries) | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/architecture-reviewer.md` | `C76A69811478A095D4FC039720220C61DE1081BE45F37C4930FDF3250D6D9F5A` | 6936 | 2026-12-25 13:17:05 | edit deny; shell ask (no explicit browser/skill entries) | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/test-reviewer.md` | `4D17F99910BCC609E71670A5288BF4E1EE5B48D98165D8F11C3C847E65068920` | 6182 | 2026-12-25 13:25:35 | edit deny; shell ask (no explicit browser/skill entries) | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/financial-systems-reviewer.md` | `E658EFF826884CE615B89768927099A80DC0E40C24A9AE4BF1FE7474CBE01252` | 16571 | 2026-12-25 14:41:32 | edit deny; shell ask (no explicit browser/skill entries) | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/database-reviewer.md` | `21CF5D85BE9DA0AD712DFA33C7C262803D031CD2A6EAA0472ADF5A3835B0D848` | 16879 | 2026-12-25 15:31:45 | edit deny; shell ask; browser deny; skill browser deny | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/devops-platform-engineer.md` | `779F420B09BAF6DDFF314AFF3CEEC6F13C260BCB93420C63D8E16B7C8038E160` | 17428 | 2026-12-25 17:06:09 | edit deny; shell ask; browser deny; skill browser deny | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/ai-systems-reviewer.md` | `5BDDFDFA828F1374F899B7171EE77CFAB371F4D85089C98C921EB9FEEB98B991` | 33023 | 2026-12-25 18:20:29 | edit deny; shell ask; browser deny; skill browser deny | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/ui-ux-product-experience-specialist.md` | `C90FD8A0779B26558FBF0A5298BC984B00E4CBE055F651A27CE047A2286F680A` | 55024 | 2026-12-26 17:09:48 | edit deny; shell ask; browser deny; skill browser deny | edit deny, shell ask, browser deny, skill browser deny |
| `.opencode/agents/business-domain-reviewer.md` | `DEEAB166A8DD7A14AB92218C43B2B1E25ACAD998D7B4049093BB48EB0591643F` | 47760 | 2026-12-26 17:09:48 | edit deny; shell ask; browser deny; skill browser deny | edit deny, shell ask, browser deny, skill browser deny |

> **Declaration note:** `financial-systems-reviewer` frontmatter also does not include explicit browser/skill deny entries (like the original four); effective outcomes still show browser/skill deny via inherited rules. The registry records both declared and effective outcomes; no frontmatter was changed. Exact `opencode debug agents` outputs include duplicate inherited/declared deny lines for agents with explicit entries.

**Baseline status:** Founder-approved baseline adopted by `FOUNDER-EP-04-070-2026-12-26` (2026-12-26); registry hashes/lengths statically validated under `EP-04-071` (pending founder approval of `EP-04-071`). Hashes/timestamps must be revalidated before any authorised agent change; existing agent files remain unchanged. Ten agent files were untracked at the `EP-04-070` baseline; under founder direction for `EP-04-071` the required baseline/governance/evidence inputs were staged in Git index for the next commit without commit/push; contents/hashes are unchanged. Static validation is not a founder approval or certification.

## 4. Registry record schema (Founder-approved baseline)

| Field | Meaning |
|---|---|
| `agent_id` | Canonical agent identifier (file basename without `.md`) |
| `path` | Repository path `.opencode/agents/<agent_id>.md` |
| `class` | `mandatory` (Protocol §4) or `additional_s17` (approved additional §17 reviewer) |
| `approval_ref` / `approval_date` | Recorded founder/Protocol authority and date; formal normative matrix status separately noted |
| `remit_summary` | Short scope summary referencing the agent file; not a substitute for full instructions |
| `boundary_anchors` | Key scope-boundary/referral notes referencing the agent file |
| `file_sha256` / `length` | Approved revision metadata; refreshed only through authorised change |
| `declared_permissions` / `effective_permissions` | Frontmatter declarations and verified `opencode debug agents` outcome |
| `peer_reference_status` | Observed peer-reference coverage; one-way gaps recorded, not silently fixed |
| `evidence_links` | Task/execution-record/smoke/final-check approval evidence references |
| `status` | `active`, `proposed`, `deprecated` or `retirement_pending` |

## 5. Registry update and drift rules (Founder-approved baseline)

- Registry changes occur only through an authorised task/founder-approved change; no agent file, permission or approval reference is edited silently.
- New agents require explicit founder authorisation, independent review under Protocol v1.1, recorded approval reference and registry entry before selection.
- Changes to remit/permissions/report format/peer references require a separate approved task; original/previous approval evidence preserved.
- Static drift checks implemented under `EP-04-071` (`pnpm agents:check`) compare registry hashes/classes/approval references, actual agent presence, declared frontmatter permission baseline and approval/evidence/baseline metadata; findings are reported to the main agent/founder, never auto-fixed. Runtime effective-permission introspection remains via `opencode debug agents`/independent review.
- Deprecated/retired agents remain in the registry with status/history; removal from active selection requires founder decision.
- No retention period is invented; existing `[OPEN]` retention position with interim retain-and-hold remains.

## 6. Known limitations

- Ten agent files were untracked in Git at the `EP-04-070` baseline; required baseline/governance/evidence inputs were staged for the next commit under founder direction for `EP-04-071` (no commit/push). Registry hashes are date-bound snapshot evidence statically validated by `pnpm agents:check` under `EP-04-071`.
- Additional six remain additional §17 reviewers; Protocol/AGENTS/standards/templates still enumerate the mandatory four only (`AGL-D03` approved preservation; `AGL-D09` unchanged pending separate founder decision).
- Existing peer-reference and frontmatter/report-format differences are recorded in §§2–3 and preserved for separate normalisation decision (`AGL-D05` deferred); the validator checks allowed declared baseline without changing files.
- Human assurance: registry, AGL baseline and static validator are governance metadata/checks, not founder approval or certification of any agent/system; report-only validation does not replace independent review.
