# Hivorr Specialist Selection, Routing and Overlap Guidance (Founder-Approved Baseline)

| Field | Value |
|---|---|
| **Document** | Specialist selection, routing and overlap guidance (Founder-approved baseline) |
| **Version** | 1.0 — Founder-approved baseline (adopted 2026-12-26); `EP-04-071` revision pending founder approval |
| **Date** | 2026-12-26 |
| **Status** | **FOUNDER-APPROVED BASELINE — adopted by founder approval `FOUNDER-EP-04-070-2026-12-26` (2026-12-26); `EP-04-071` `AGL-D07` static validation/status update pending founder approval** |
| **Approval authority** | Founder (AfriNova) |
| **Binding baseline** | `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 §4, §17, §20 (unchanged) |

> **Founder-approved baseline notice.** Protocol v1.1 §17 remains the binding minimum specialist-selection framework. This document is Founder-approved advisory routing/overlap guidance (`AGL-D04`) for the six additional §17 reviewers; it does not amend Protocol v1.1, `AGENTS.md`, standards or templates, does not make any additional trigger mandatory, does not change any agent remit and does not authorise omitting any required specialist. `AGL-D05` agent-file normalisation and `AGL-D09` normative amendments remain deferred/unchanged; `EP-04-071` adds read-only static validation tooling/CI pending founder approval. Where this guidance differs from Protocol or an existing agent file, the approved source wins.

## 1. Binding baseline (unchanged)

Protocol v1.1 §4/§17 require independent specialist review for every implementation task:
- `code-reviewer` participates in every task.
- The §17 risk-based matrix determines mandatory participation of `architecture-reviewer`, `security-auditor` and `test-reviewer`.
- The main agent may add reviewers where actual risk warrants and must not remove a necessary reviewer merely to save time.
- Any omission of a matrix-required specialist requires prior explicit founder approval with documented risk assessment recorded in task document/execution record/tracker.
- All four mandatory reviewers remain read-only and independent; no specialist replaces another; verdicts are scoped review evidence only, not founder approval.

For convenience, the binding Protocol §17 matrix is:

| Task category | Required specialist participation |
|---|---|
| Small UI or component change | `code-reviewer` |
| New module or major feature | `architecture-reviewer`, `code-reviewer` |
| Authentication and authorisation | `security-auditor`, `code-reviewer`, `test-reviewer` |
| RBAC and administrative privileges | `security-auditor`, `architecture-reviewer`, `code-reviewer`, `test-reviewer` |
| KYC and identity verification | `security-auditor`, `code-reviewer`, `test-reviewer`; `architecture-reviewer` where schema, integration or architecture changes are involved |
| Personal, sensitive or financial data handling | `security-auditor`, `code-reviewer`, `test-reviewer`; `architecture-reviewer` where data architecture or schema changes are involved |
| Wallet, ledger, payments and escrow | All four |
| Database schema or migrations | `architecture-reviewer`, `security-auditor`, `code-reviewer`; all four where data integrity is affected |
| External APIs and webhooks | `architecture-reviewer`, `security-auditor`, `code-reviewer`, `test-reviewer` |
| Errands and logistics workflows | `architecture-reviewer`, `code-reviewer`, `test-reviewer`; `security-auditor` where trust or sensitive data is involved |
| AI features and agent integrations | `security-auditor`, `architecture-reviewer`, `code-reviewer`, `test-reviewer` |
| Infrastructure, Cloudflare and deployment | `architecture-reviewer`, `security-auditor`; `code-reviewer` where implementation changes are involved; `test-reviewer` where CI, build, test gates or deployment verification changes are involved |
| Security remediation | `security-auditor`, `code-reviewer`, `test-reviewer`; `architecture-reviewer` where structural changes are involved |
| Prelaunch security readiness | All four |

If any difference exists between the reproduced matrix and Protocol §17, Protocol §17 controls.

## 2. Additional-reviewer routing triggers (advisory; Founder-approved under AGL-D04)

These triggers are **Founder-approved advisory guidance for main-agent risk assessment**; selecting an additional reviewer never replaces mandatory four participation. Unless and until the founder approves a normative change making a trigger mandatory (`AGL-D09` unchanged), the main agent records its additional-reviewer selection rationale in the task document/execution record and may add or decline an additional reviewer where risk warrants, explaining the decision.

| Task/change characteristic (trigger) | Proposed additional reviewer | Boundary note |
|---|---|---|
| Financial correctness, ledger/wallet/escrow/payment/payout/refund/settlement/reconciliation/financial-control design or financial high-impact approval controls | `financial-systems-reviewer` | Financial correctness/controls remain FSR remit; mandatory four still apply per §17 (all four for wallet/ledger/payments/escrow) |
| Database schema/migrations/constraints/RLS/grants/transactions/concurrency/isolation/locking/data integrity/retention mechanics/DB queries/performance/DB backup-restoration/DB availability/DR/observability | `database-reviewer` | Database design/integrity/retention/backup semantics remain database-reviewer remit; mandatory four per §17 |
| Infrastructure, Cloudflare/DNS/TLS/Zero Trust hostnames, Cloudflare/edge config, environments, CI/CD pipelines, deployment/release process, monitoring/observability resources, platform availability, operational backup/DR, secrets infrastructure | `devops-platform-engineer` | Operational/platform infrastructure and reliability; data-level integrity/DB backup semantics belong to database-reviewer; mandatory four per §17 |
| AI features, agents, prompts, models/providers, tool/function calling, RAG/embeddings/vector stores, evaluations/benchmarks, AI safety/security/privacy/responsible-use governance | `ai-systems-reviewer` | AI scope `[OPEN]`; deterministic engines retain ranking/routing/pricing/financial decisions; mandatory four per §17 AI row still apply |
| User journeys, interface usability, accessibility, responsive design, visual consistency, design-system/component experience, financial/trust interaction comprehension | `ui-ux-product-experience-specialist` | Interface/usability/user-facing trust; no UX/design authority or implementation; mandatory four per §17 |
| Business-domain architecture/boundaries, entities/relationships/ownership/lifecycles, business rules/invariants/exceptions, roles/eligibility/accountability, buyer/seller/professional/errand/logistics workflows, disputes/refunds/cancellation/escalation, business fraud/abuse/policy gaps, reporting/auditability, geography/extensibility | `business-domain-reviewer` | Business implications/rules/workflows only; financial correctness → FSR, AI architecture/safety → AI reviewer, DB design/integrity → database-reviewer, UX/interface → product-ux; mandatory four per §17 |

**Selection workflow:**
1. Main agent identifies task category/risk and any applicable Protocol §17 and additional triggers.
2. Main agent selects mandatory four as required by §17 plus additional reviewers whose remit is materially implicated; records selected specialists, class (mandatory/additional §17), rationale, assignments and reviewed revision in task document/execution record.
3. If an additional reviewer is considered but not selected for a material trigger, record the rationale where relevant; never omit a matrix-required specialist without prior documented founder approval.
4. Planning consultations (if any) remain distinct advisory assignments; they do not substitute for post-implementation independent review.
5. Review depth remains proportional to risk; specialists retain independent judgement and may refer cross-domain concerns back through the main agent.

## 3. Overlap, primary-owner and referral guidance

Existing agent files contain detailed role boundaries; this table summarises the intended primary-owner orientation for common overlaps. **Primary owner** identifies who owns the final finding/verdict in that concern; other specialists may still review adjacent impacts and refer issues. The main agent coordinates and records primary ownership where overlaps arise; no specialist overrides another; unresolved disagreements go to the founder.

| Overlapping area | Primary owner for the stated concern | Refer/coordinate with | Guardrail |
|---|---|---|---|
| Business rules/domain models/operational workflows vs technical architecture | `business-domain-reviewer` for business rules/domain/workflow/accountability; `architecture-reviewer` for technical architecture/design | Each other | Architecture correctness remains architecture-reviewer; business implications are not technical architecture verdicts |
| Business rules/roles/obligations vs interface/usability/journeys | `business-domain-reviewer` for business obligations/roles; `ui-ux-product-experience-specialist` for UX/journeys/usability/accessibility/visual | Each other | Business reviewer must not claim UX/design authority; product UX must not decide business policy |
| Business implications/financial transparency vs financial correctness/controls | `business-domain-reviewer` for business-rule existence/ownership/eligibility/transparency/consequences; `financial-systems-reviewer` for financial correctness/ledger/arithmetic/invariants/reconciliation/provider/control effectiveness | Each other | Business-domain review must not make positive financial-correctness/control assurance; no policy/fee approval |
| Business entity/ownership/lifecycle definitions vs database design/integrity | `business-domain-reviewer` for business entity/ownership/lifecycle definitions; `database-reviewer` for schema/constraints/migrations/transactions/RLS/grants/retention mechanics/backup/restoration/performance | Each other | Database constraint/migration evidence may inform business-rule divergence; DB assessment belongs to database-reviewer |
| Business implications of AI workflows/human accountability vs AI architecture/safety/security/evaluation | `business-domain-reviewer` for business accountability/operational implications; `ai-systems-reviewer` for AI architecture/safety/security/privacy/tool/model/evaluation/responsible-use | Each other | AI scope `[OPEN]`; deterministic core retained; neither assumes implemented AI capability |
| AI retrieval/data-flow/provider/tool/rollout controls vs data-layer integrity/schema/RLS/retention/backup | `ai-systems-reviewer` for AI-specific retrieval/data-flow/provider/tool/rollout controls; `database-reviewer` for data-layer schema/constraints/migrations/RLS/grants/integrity/retention mechanics/backup/restoration | Each other | Data-layer integrity and database controls remain database-reviewer; AI architecture/safety/security remain ai-systems-reviewer; neither replaces the other |
| AI high-impact approval/dual-control gates vs financial correctness/controls | `ai-systems-reviewer` for whether AI systems preserve approved human-approval, MFA/step-up, dual-control and audit gates; `financial-systems-reviewer` for financial correctness, ledger/accounting mechanics and financial-control design | Each other | Financial correctness/controls remain financial-systems-reviewer; AI reviewer does not certify financial controls; neither replaces the other |
| AI artifact change/versioning/telemetry/token-cost/rollout-rollback vs platform deployment/CI-CD/egress/secrets/infrastructure monitoring | `ai-systems-reviewer` for AI-artifact change/versioning/telemetry/token-cost/rollout-rollback evidence; `devops-platform-engineer` for platform/deployment/CI-CD/egress/secrets/infrastructure monitoring | Each other | Platform/CI-CD/egress/secrets/infrastructure remain devops-platform-engineer; AI artifact-specific controls remain ai-systems-reviewer; no replacement |
| Financial controls vs security threat/vulnerability assessment | `financial-systems-reviewer` for financial correctness/controls; `security-auditor` for cybersecurity threat/vulnerability/security controls | Each other | No security certification from finance review; financial correctness remains FSR |
| Database vs infrastructure/backup/DR | `database-reviewer` for data integrity/schema/migration safety/database backup-recovery semantics/data retention; `devops-platform-engineer` for hosting/platform infrastructure, operational backup/DR/monitoring/availability | Each other | Platform backup/DR overlaps coordinated through main agent; neither overrides the other |
| Product UX vs architecture/design system | `ui-ux-product-experience-specialist` for user journey/usability/accessibility/interface experience; `architecture-reviewer` for portal/shell/navigation/design-system/front-end architecture | Each other | Architecture boundaries remain architecture-reviewer; UX findings remain product-ux |
| Security vs DevOps/AI/architecture/code/test | `security-auditor` for security threat/vulnerability/control assessment; respective specialists own platform/AI/architecture/implementation/test remits | Each other | Security-auditor safe-testing boundaries apply; no active/destructive testing without separate authorisation |
| Implementation correctness vs test adequacy/evidence | `code-reviewer` for code implementation quality/defects/regressions; `test-reviewer` for test strategy/coverage/assertions/evidence | Each other | Static inspection vs executed test honesty retained |

**Rules for overlaps:**
- Specialists must not duplicate each other's claims or assume another specialist validated their findings; each report states scope/limitations independently.
- Findings that overlap should cross-reference the other specialist's finding ID/report; they are not silently merged or suppressed.
- The main agent documents primary owner/referral decisions in execution record; unresolved disagreement is escalated to the founder with evidence.
- No primary-owner guidance changes an agent's existing instruction backbone; a separate change requiring founder approval is required to modify agent files to add reciprocal references or routing matrices (`AGL-D05` deferred; not approved).

## 4. Founder decisions and implementation status

- Additional-reviewer routing triggers are approved advisory guidance only (`AGL-D04`); making any trigger mandatory would require a separate normative change (`AGL-D09` unchanged; not approved).
- Reciprocal collaboration references/report-format/permission-frontmatter normalisation in existing agents (`AGL-D05`) remains deferred; separate founder-authorised change required.
- Static validation/conformance tooling for the registry/AGL baseline (`AGL-D07`) is implemented under `EP-04-071` (`pnpm agents:check`, read-only/report-only static validation with seeded proofs; pending founder approval). It validates baseline presence/metadata and does not alter routing policy, agent files or mandate additional reviewers.
- No new specialist agent, policy, fee, threshold, SLA, launch-city/expansion, legal position, retention rule or AI-scope resolution is created or approved by this guidance.
