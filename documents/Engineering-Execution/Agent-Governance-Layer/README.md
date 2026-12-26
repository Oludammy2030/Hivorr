# Hivorr — Agent Governance Layer (Founder-Approved Baseline)

| Field | Value |
|---|---|
| **Document set** | Agent Governance Layer (AGL) Founder-approved baseline |
| **Version** | 1.0 — Founder-approved baseline (adopted 2026-12-26); `EP-04-071` revision pending founder approval |
| **Date** | 2026-12-26 |
| **Status** | **FOUNDER-APPROVED BASELINE — adopted by founder approval `FOUNDER-EP-04-070-2026-12-26` (2026-12-26); `EP-04-071` `AGL-D07` static validation/status update pending founder approval** |
| **Tasks** | `EP-04-070` — Agent Governance Layer layout and draft baseline (`COMPLETED`); `EP-04-071` — Agent Governance Layer static validation tooling and CI (`REQUIRES_REVIEW` / pending founder approval) |
| **Approval authority** | Founder (AfriNova) |
| **Scope** | Governance/coordination documentation and static read-only validation over the ten existing registered read-only specialist subagents; not a runtime, autonomous orchestrator, new agent or product AI capability |
| **Governing baseline** | Approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026), `AGENTS.md`, approved `documents/Context/` documents, the ten existing `.opencode/agents/*.md` files, recorded founder approvals `FOUNDER-EP-04-064` … `FOUNDER-EP-04-069-2026-12-25`, and AGL baseline adoption `FOUNDER-EP-04-070-2026-12-26` |

> **Founder-approved baseline notice.** The Agent Governance Layer (AGL) baseline was adopted as governance/coordination documentation by founder approval `FOUNDER-EP-04-070-2026-12-26` (2026-12-26) over the ten existing registered read-only specialist subagents. `AGL-D01`–`AGL-D04`, `AGL-D06` and `AGL-D08` are approved; `AGL-D05` (agent-file normalisation) and `AGL-D09` (normative amendments) remain deferred/unchanged; `AGL-D07` static validation tooling/CI is implemented under `EP-04-071`, and this `EP-04-071` revision remains subject to independent review and explicit founder approval. Where this document conflicts with Protocol v1.1, `AGENTS.md`, an approved `documents/Context/` document or an existing agent instruction file, the approved source wins. No existing agent, Protocol v1.1, `AGENTS.md`, engineering/OWASP standard, governance template, application source, dependency, infrastructure, database or production configuration was modified by `EP-04-070` or `EP-04-071`.

## Purpose

This document set defines the Founder-approved **Agent Governance Layer (AGL)** over Hivorr's existing specialist subagents. The AGL is a governance and coordination layer — not a new subagent, not an autonomous runtime, not a product AI capability and not a second review workflow. It provides a structured way to:

- index the ten existing specialist agents and their approvals;
- route new tasks to the mandatory four and, where relevant, the six additional §17 reviewers;
- describe overlaps, primary-owner rules and referrals;
- make review orchestration, permissions, evidence, approvals, change control and conformance expectations explicit;
- preserve founder authority and the existing mandatory four-reviewer structure;
- validate registry, permission, approval/evidence and baseline metadata statically without mutating files.

## Document index

| Document | Purpose |
|---|---|
| `README.md` | This index, baseline status, tooling summary and scope summary |
| `AGENT_GOVERNANCE_LAYER.md` | Main AGL layout/charter: principles, seven-component architecture, authority matrix, current limitations, staged adoption, founder decisions and validation-tool integration |
| `SPECIALIST_REGISTRY.md` | Founder-approved ten-agent registry baseline: class, approval basis, remit/boundary summaries, peer-reference observations, permissions and file hashes |
| `SPECIALIST_ROUTING_AND_OVERLAP.md` | Protocol §17 mandatory baseline retained; advisory routing triggers for the six additional reviewers; overlap, primary-owner and referral guidance |
| `EVIDENCE_AND_APPROVAL_MODEL.md` | Review-case, report/finding, remediation/condition, evidence-preservation and founder-approval record model aligned with Protocol v1.1 and existing task/execution records |

## Current baseline snapshot

- **Ten registered read-only specialist subagents** exist in `.opencode/agents/`:
  - **Mandatory four:** `code-reviewer`, `security-auditor`, `architecture-reviewer`, `test-reviewer` (Protocol v1.1 §4).
  - **Additional six under §17:** `financial-systems-reviewer`, `database-reviewer`, `devops-platform-engineer`, `ai-systems-reviewer`, `ui-ux-product-experience-specialist`, `business-domain-reviewer` (founder-approved availability via `FOUNDER-EP-04-064` … `FOUNDER-EP-04-069-2026-12-25`).
- Effective permissions verified for all ten via `opencode debug agents` at the baseline snapshot: `mode: subagent`, `steps: 30`, `hidden: false`, `edit: *` deny, `shell: *` ask, `browser: *` deny, `skill browser` deny.
- Existing agent files remain unchanged by `EP-04-070` and `EP-04-071`; hashes and frontmatter/effective-permission observations are recorded in `SPECIALIST_REGISTRY.md`.
- **Static validation tooling (`AGL-D07`, implemented under `EP-04-071`, pending founder approval):** `pnpm agents:check` (`scripts/check-agent-governance.mjs`) is a read-only static validator for the ten expected agent files, registry paths/classes/approval references, SHA-256/length alignment, frontmatter permission baseline, approval/evidence artefacts and Founder-approved AGL baseline metadata. It rejects duplicate/unknown frontmatter keys, duplicate `permissions:` blocks, symlinked targets and permission widening; it checks the Status row marker and reports drift only, never writes files, never runs shell/agents/network calls and never approves tasks. CI runs it in the lint job, `pnpm verify` includes it, and `pnpm test:gates` proves positive and seeded-failure cases.
- Known limitations preserved for separate decisions: one-way peer references, frontmatter/report-format alignment differences (`AGL-D05` deferred), additional six not formally in Protocol/AGENTS mandatory matrix (`AGL-D09` unchanged), and `[OPEN]` retention/AI/business-policy decisions. Ten agent files were untracked at the `EP-04-070` baseline; under founder direction for `EP-04-071`, the required baseline/governance/evidence inputs were staged in Git (no commit/push) for the next commit so the CI gate inputs are tracked; contents/hashes are unchanged.
- Existing task/execution/tracker/overview records and preserved evidence remain authoritative; the validator is report-only and cannot replace independent review, founder approval or policy decisions.

## What this baseline does not do

- It does not modify Protocol v1.1, `AGENTS.md`, engineering standards, OWASP standards, governance templates or approved context documents.
- It does not modify any existing `.opencode/agents/*.md` file; agent-file permission/report/peer-reference normalisation remains deferred (`AGL-D05`) and requires separate explicit founder approval.
- It does not create a new specialist agent, AGL runtime, autonomous workflow, orchestrator, LLM/AI capability, Control/Staff portal feature or product AI capability. The only tooling implemented is the read-only static validator described above.
- It does not establish or change business policy, fees, thresholds, SLAs, launch-city/expansion rules, legal/regulatory positions, retention periods or AI scope.
- It does not claim `EP-04-071` is founder-approved or mark `EP-04-071` complete; task completion and the baseline status/tooling revision remain subject to explicit founder approval.

## Validation

- Run `pnpm agents:check` locally (or in CI lint job) to verify the AGL baseline against `.opencode/agents/` and the registry/evidence artifacts.
- `pnpm test:gates` includes seeded fail-before/pass-after proofs for hash drift, missing/unregistered specialist files, permission widening and missing baseline approval metadata, plus a clean baseline pass.
- `pnpm docs:check` remains the separate work-package identifier gate only; it does not validate agent permissions, registry hashes, frontmatter or evidence fields.

## Next governance step

`EP-04-071` awaits independent specialist review, remediation and explicit founder approval. Any further work — including `AGL-D05` agent-file normalisation, `AGL-D09` normative amendments, additional agents, runtime implementation or operational rollout — requires separate explicit founder authorisation and must not begin automatically.
