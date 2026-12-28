# Engineering Update Management

Founder-approved programme (Phase 0, 26 December 2026) for continuous software
inventory, advisory observation, update assessment and governance reporting.

## Scope now implemented (Phase 1, Phase 2 and Phase 3)

- `engineering` PostgreSQL schema, forced RLS and least-privilege grants.
- CycloneDX SBOM import into component inventory.
- OSV advisory and npm registry latest-release worker sources with lease-backed jobs.
- Read-only Control Portal Engineering Update Management view.
- Typed engineering update-decision and risk-acceptance governance records bound to the existing maker-checker approval engine, with immutable evidence snapshots and Control Portal decisions UI.
- Durable founder Telegram alerting worker for critical/high advisories, updates, pending decisions and source health, with quiet hours, critical bypass, daily digest and environment-secret configuration.
- Pinned Syft, OSV-Scanner, Gitleaks and Trivy checks in CI.

Engineering decisions and alerts are governance/informational records only. No installation,
deployment, rollback automation, GitHub promotion, AI runtime or automated change is part of
Phases 1-3.

## Workstream records

Task documents and execution records for this programme live in this folder
because it is a cross-phase governance workstream. They do not allocate task
identifiers in the existing `EP-00` to `EP-04` phase plans. The normative task
review protocol (`SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1) still applies.

- `Founder-Decisions.md` - selected Phase 0 positions and later decisions.
- `OPERATIONS-RUNBOOK.md` - Phase 1 SBOM import, failure codes, recovery and CI tooling.
- `tasks/EP-UPD-001 - Close withdrawn picomatch exception.md`
- `tasks/EP-UPD-002 - Phase 1 engineering monitoring foundation.md`
- `tasks/EP-UPD-003 - Staging SBOM import operationalisation.md`
- `tasks/EP-UPD-004 - Phase 2 engineering decision and risk-acceptance workflow.md`
- `tasks/EP-UPD-005 - Phase 3 founder Telegram alerting.md`
- `execution-records/EP-UPD-001.md`
- `execution-records/EP-UPD-002.md`
- `execution-records/EP-UPD-003.md`
- `execution-records/EP-UPD-004.md`
- `execution-records/EP-UPD-005.md`
