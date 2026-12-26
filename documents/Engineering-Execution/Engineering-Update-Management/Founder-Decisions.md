# Engineering Update Management — Founder Decisions

## Phase 0 selected positions (26 December 2026)

| ID | Position | Status |
|---|---|---|
| D-UPD-01 | Use the existing modular monolith; add an `engineering` module and schema. | Selected |
| D-UPD-02 | MVP is Phases 0-3 plus read-only Phase 4 evidence capture. | Selected |
| D-UPD-03 | Extend the existing typed approval engine. | Selected (Phase 2) |
| D-UPD-04 | Control Portal is the decision/evidence interface; GitHub remains deployment authority. | Selected (Phase 4) |
| D-UPD-05 | Use a dedicated founder-owned Telegram bot. | Selected (Phase 3; not installed) |
| D-UPD-06 | Use category-based retention. | Selected (periods still pending; no automatic deletion) |
| D-UPD-07 | Evaluate SBOM/security tools before approval or installation. | Selected; evaluated |
| D-UPD-08 | Immediately investigate the expired `picomatch` exception. | Selected; investigated and closed as obsolete |

## Phase 1 defaults approved with "approve both" (26 December 2026)

- Inventory owner: Founder accountable for all categories; category delegation is recorded later.
- Tools: Syft, OSV-Scanner, Gitleaks and Trivy, pinned in CI; no hosted service.
- Retention: no automatic deletion during Phase 1; Engineering records retained pending the category schedule.
- Reviewers: `code-reviewer` (mandatory), `security-auditor`, `architecture-reviewer`, `database-reviewer`, `devops-platform-engineer`, `test-reviewer`; `product-ux-reviewer` for Control Portal views.
- Phase 1 includes inventory/SBOM ingestion, official-source adapters, lease-backed monitoring worker, database/RLS/grants, read-only Control Portal views and monitoring health.
- Excluded: Telegram, approval-engine changes, staging/deployment automation, dependency upgrades, AI runtime and production release actions.

## Still pending before later phases

- Phase 2: approval-engine extension, evidence binding, risk-acceptance workflow, capabilities for decisions.
- Phase 3: Telegram bot setup, production/staging chat IDs, alert categories, quiet hours, report content and delivery testing.
- Phase 4: release-evidence integration and portal/GitHub approval correlation.
- Retention periods per evidence category.
