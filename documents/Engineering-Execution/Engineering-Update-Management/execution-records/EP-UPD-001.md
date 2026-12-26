# EP-UPD-001 — Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-001` — Close withdrawn picomatch exception |
| **Programme** | Engineering Update Management |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `chore/ep-upd-001-picomatch-cleanup`, commit `48944d5` (pre-review implementation) |
| **Current / final status** | `REQUIRES_REVIEW` — implementation and developer verification complete; independent review and founder completion approval pending |
| **Founder approval status** | Implementation authorised by founder "approve both" on 26 December 2026; completion approval pending |

## 1. Implementation summary

Removed the `GHSA-fc5q-39xc-vjpf` audit ignore from `package.json` after confirming GitHub withdrew
the advisory on 18 November 2026 as not a security issue, npm audit data no longer reports it for
`picomatch@4.0.7`, and no newer version exists. Closed `EX-20` in the standards register with the
NVD/CVE lag recorded. Kept the exact-version override as an ordinary pin.

## 2. Files modified

| Action | Path |
|---|---|
| Modified | `package.json` - removed obsolete `pnpm.auditConfig.ignoreGhsas` block |
| Modified | `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` - resolved `EX-20`, added 26 December 2026 changelog |

## 3. Security, architecture and regression considerations

Advisory status verified 26 December 2026: GitHub Advisory withdrawn 18 November 2026; npm latest
`4.0.7`; npm audit bulk empty for `4.0.7`; NVD still `Awaiting Analysis`; CVE record still
`PUBLISHED`. The change removes a suppression, not a package or runtime control. No lockfile,
override, agent or application change.

## 4. Audit-readiness impact note

Supply-chain audit governance record only; no identity, money, personal data or transaction logic.

## 5. Specialist selection and assignments

| Specialist | Required | Rationale | Assignment | Initial verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes - mandatory | Every implementation task | Review commit `48944d5`, requirements R-01-R-05, package/standards diff | Pending |
| `security-auditor` | Yes | Advisory withdrawal, audit bypass and residual risk | Same revision; verify no active acceptance remains and NVD lag is honest | Pending |
| `test-reviewer` | Yes | Prove audit gate passes without ignore | Same revision; audit command and focused checks | Pending |

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| Dependency audit without ignore | `pnpm security:deps` | Pass exit 0 — 2 moderate findings (pre-existing), no High/Critical, no ignore |
| Toolchain | `pnpm check:toolchain` | Pass — node 22.23.4, pnpm 10.34.9 |
| Secret scan | `pnpm security:secrets` | Pass — clean (1851 files) |
| Configuration contract | `pnpm config:check` | Pass — 82 keys, 19 secrets |
| Contracts | `pnpm test:contracts` | Pass — 1 file, 29 tests |
| Format | `pnpm format:check` | Pass |

Not run: full suite, database, build and staging checks — outside this two-file policy change; full
phase checks run in the Phase 1 task.

## 7. Git status

Implementation committed on `chore/ep-upd-001-picomatch-cleanup` at `48944d5`; no push. Working
tree clean at that commit before branching the Phase 1 task.

## 8. Initial independent specialist reports

Pending — to be requested after implementation is presented.

## 9. Findings and remediation

Pending.

## 10. Second independent review

Pending only if findings/corrections occur.

## 11. Final verification gate

Implementation and developer checks complete; specialist reviews pending.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | Only authorised files changed | Met at `48944d5` |
| DoD-02 | Audit and focused checks pass | Met |
| DoD-03 | Independent specialist reviews | Pending |
| DoD-04 | Founder completion approval | Pending |

## 13. Outstanding issues

- NVD/CVE records lag the GitHub withdrawal; recorded, not treated as active risk acceptance.
- Completion awaits independent reviews and explicit founder approval.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (implementation scope approved 26 December 2026, "approve both") |
| Approval scope | Implementation of EP-UPD-001 only |
| Task status | `REQUIRES_REVIEW` |
| Next authorised action | Independent specialist review, remediation if needed, founder completion decision |
