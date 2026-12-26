# EP-UPD-001 — Close withdrawn picomatch exception

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-001` |
| **Task title** | Close the withdrawn `picomatch`/`GHSA-fc5q-39xc-vjpf` exception |
| **Parent programme** | Engineering Update Management - Phase 0 decision D-UPD-08 / D-UPD-08A |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` - changes dependency audit policy and the security standards exception register |
| **Risk level** | Standard with supply-chain governance impact |
| **Selected specialists** | `code-reviewer` (mandatory), `security-auditor`, `test-reviewer` |
| **Selection rationale** | Supply-chain advisory closure affects `pnpm audit` and the standards record. `code-reviewer` is mandatory; `security-auditor` verifies the advisory-status reasoning; `test-reviewer` verifies the passing audit gate and negative evidence. No application, database, API, UX or architecture module changed, so `architecture-reviewer`, `database-reviewer`, `devops-platform-engineer`, `product-ux-reviewer`, `financial-systems-reviewer`, `ai-systems-reviewer` and `business-domain-reviewer` are not required. |

## 2. Objective

Remove the expired/obsolete `pnpm.auditConfig.ignoreGhsas` entry and close `EX-20` after the
underlying GitHub advisory was withdrawn as not a security issue, without changing package
versions or adding a replacement exception.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Verify advisory withdrawal, installed/locked version and patch availability from authoritative sources. | D-UPD-08 |
| R-02 | Remove only the obsolete audit ignore; retain ordinary exact-version pin. | D-UPD-08A / Phase 0 report |
| R-03 | Confirm `pnpm security:deps` passes without the ignore. | EX-20 exit criteria / standards |
| R-04 | Record closure and NVD/CVE lag in the standards exception register and changelog. | Standards §13.3 / §17 |
| R-05 | Do not change package versions, lockfile dependencies or other exceptions. | Founder scope |

## 4. Scope

Included: `package.json` audit ignore, standards `EX-20` row, changelog entry.

Excluded: dependency upgrades, lockfile regeneration, package override removal, implementation of
Engineering Update Management.

## 5. Dependencies

Phase 0 advisory investigation complete (26 December 2026); clean `staging` baseline at
`ee416f355663126ae1840ee5a4306149086a6ed3`; founder approval "approve both" (26 December 2026).

## 6. Implementation and affected files

- `package.json` - remove `pnpm.auditConfig.ignoreGhsas` and `GHSA-fc5q-39xc-vjpf`.
- `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` - mark `EX-20` resolved and
  record the closure changelog.

## 7. Acceptance criteria

- `pnpm security:deps` exits 0 with only the pre-existing moderate findings reported, without any
  GHSA ignore.
- No package version, lockfile or override changed.
- `EX-20` records GitHub withdrawal (18 November 2026), NVD `Awaiting Analysis` and CVE `PUBLISHED`
  lag as checked 26 December 2026, and no active risk acceptance.
- Focused checks (`check:toolchain`, `security:secrets`, `format:check`, `config:check`,
  `test:contracts`) pass.

## 8. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | Only `package.json` and the standards document changed. | Git diff |
| DoD-02 | Audit passes without ignore; focused checks pass. | Execution record §6 |
| DoD-03 | Independent specialist reviews recorded; no unresolved blocking findings. | Execution record §8-§10 |
| DoD-04 | Explicit founder completion approval recorded. | Execution record §14 |

## 9. Security and regression considerations

The change reduces an exception surface. The `picomatch` override stays as an ordinary exact pin;
no install or runtime code changes. `pnpm audit` must pass with real network data, not a cached
result. A future `picomatch` advisory follows normal vulnerability handling, not `EX-20`.
