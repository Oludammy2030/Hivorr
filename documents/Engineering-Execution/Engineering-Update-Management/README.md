# Engineering Update Management

Founder-approved programme (Phase 0, 26 December 2026) for continuous software
inventory, advisory observation, update assessment and governance reporting.

## Scope now implemented (Phase 1 to Phase 4)

- `engineering` PostgreSQL schema, forced RLS and least-privilege grants.
- CycloneDX SBOM import into component inventory.
- OSV advisory and npm registry latest-release worker sources with lease-backed jobs.
- Read-only Control Portal Engineering Update Management view.
- Typed engineering update-decision and risk-acceptance governance records bound to the existing maker-checker approval engine, with immutable evidence snapshots and Control Portal decisions UI.
- Durable founder Telegram alerting worker for critical/high advisories, updates, pending decisions and source health, with quiet hours, critical bypass, daily digest and environment-secret configuration.
- Read-only GitHub release-evidence worker capturing bounded, immutable snapshots of staging verification runs, release-candidate issues, matching founder `/approve-release <sha>` comments and production deployment runs, plus a Control Portal release-evidence tab.
- Pinned Syft, OSV-Scanner, Gitleaks and Trivy checks in CI.

Engineering decisions, alerts and release evidence are governance/informational records
only. No installation, deployment, rollback automation, GitHub promotion or writes, AI
runtime or automated change is part of Phases 1-4. GitHub remains the release and
deployment authority; this repository only reads bounded GitHub evidence.

## Workstream records

Task documents and execution records for this programme live in this folder
because it is a cross-phase governance workstream. They do not allocate task
identifiers in the existing `EP-00` to `EP-04` phase plans. The normative task
review protocol (`SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1) still applies.

- `Founder-Decisions.md` - selected Phase 0 positions and later decisions.
- `OPERATIONS-RUNBOOK.md` - Phase 1 SBOM import, failure codes, recovery, Phase 3 Telegram alerting, Phase 4 release-evidence staging activation/configuration and CI tooling.
- `PRODUCTION-ACTIVATION-CHECKLIST.md` - production Phase 4 activation plan, prerequisites, token/secret options, verification and rollback (planning record; not production authorisation).
- `tasks/EP-UPD-001 - Close withdrawn picomatch exception.md`
- `tasks/EP-UPD-002 - Phase 1 engineering monitoring foundation.md`
- `tasks/EP-UPD-003 - Staging SBOM import operationalisation.md`
- `tasks/EP-UPD-004 - Phase 2 engineering decision and risk-acceptance workflow.md`
- `tasks/EP-UPD-005 - Phase 3 founder Telegram alerting.md`
- `tasks/EP-UPD-006 - Phase 4 read-only GitHub release-evidence integration.md`
- `tasks/EP-UPD-007 - Phase 4 staging release-evidence activation.md`
- `execution-records/EP-UPD-001.md`
- `execution-records/EP-UPD-002.md`
- `execution-records/EP-UPD-003.md`
- `execution-records/EP-UPD-004.md`
- `execution-records/EP-UPD-005.md`
- `execution-records/EP-UPD-006.md`
- `execution-records/EP-UPD-007.md`
