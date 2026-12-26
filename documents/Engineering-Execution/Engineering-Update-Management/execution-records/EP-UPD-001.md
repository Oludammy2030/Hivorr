# EP-UPD-001 — Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-001` — Close withdrawn `picomatch` exception |
| **Programme** | Engineering Update Management |
| **Execution date** | 26 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Implementation `48944d5` on `chore/ep-upd-001-picomatch-cleanup`; regression guard added in `596c91e`; merged to `staging` via PR #376 at `50fa5f1`; later staging head `d6d0a92` after PR #378 |
| **Current / final status** | `COMPLETED` — independent reviews passed, checks green, founder completion approval recorded 26 December 2026 |
| **Founder approval status** | **APPROVED** 26 December 2026 (`FOUNDER-EP-UPD-2026-12-26`) — completion approved; implementation scope originally approved "approve both" on 26 December 2026 |

## 1. Implementation summary

Removed the `GHSA-fc5q-39xc-vjpf` audit ignore from `package.json` after confirming GitHub withdrew the advisory on 18 November 2026 as not a security issue, npm audit data no longer reports it for `picomatch@4.0.7`, and no newer version exists. Closed `EX-20` in the standards register with the NVD/CVE lag recorded. Kept the exact-version override as an ordinary pin. A regression guard was added in `tests/ci-pipeline.test.ts` so the withdrawn ignore cannot be reintroduced and the `picomatch` pin remains intact.

## 2. Files modified

| Action | Path |
|---|---|
| Modified | `package.json` — removed obsolete `pnpm.auditConfig.ignoreGhsas` block |
| Modified | `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` — resolved `EX-20`, added 26 December 2026 changelog |
| Modified (guard, `596c91e`) | `tests/ci-pipeline.test.ts` — asserts withdrawn GHSA absent from ignores and `picomatch` override stays `4.0.7` |

## 3. Security, architecture and regression considerations

Advisory status verified 26 December 2026: GitHub Advisory withdrawn 18 November 2026; npm latest `4.0.7`; npm audit bulk empty for `4.0.7`; NVD still `Awaiting Analysis`; CVE record still `PUBLISHED`. The change removes a suppression, not a package or runtime control. No lockfile, override, agent or application change. The standards document records the lag rather than treating it as an active risk acceptance.

## 4. Audit-readiness impact note

Supply-chain audit governance record only; no identity, money, personal data or transaction logic changed.

## 5. Specialist selection and assignments

| Specialist | Required | Rationale | Assignment | Final verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes — mandatory | Every implementation task | `48944d5`, then `596c91e` guard, then final tree checks | PASS |
| `security-auditor` | Yes | Advisory withdrawal, audit bypass and residual risk | Same revisions | PASS |
| `test-reviewer` | Yes | Prove audit gate passes without ignore and regression guard exists | Same revisions | PASS |

`architecture-reviewer`, `database-reviewer`, `devops-platform-engineer`, `product-ux-reviewer`, `financial-systems-reviewer`, `ai-systems-reviewer` and `business-domain-reviewer` were not required for this two-file supply-chain policy change.

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| Dependency audit without ignore | `pnpm security:deps` | Pass exit 0 — 2 moderate findings (pre-existing), no High/Critical, no ignore entry |
| Toolchain | `pnpm check:toolchain` | Pass — node 22.23.4, pnpm 10.34.9 |
| Secret scan | `pnpm security:secrets` | Pass — clean (1882 files, final revision) |
| Configuration contract | `pnpm config:check` | Pass — 82 keys, 19 secrets |
| Contracts | `pnpm test:contracts` | Pass — 29 tests |
| Format | `pnpm format:check` | Pass — 593 changed files formatted |
| Full suite (final) | `pnpm test` | Pass — 234 files passed / 41 skipped, 2009 tests passed / 253 skipped |
| Guard test | `tests/ci-pipeline.test.ts` | Pass as part of full suite |

## 7. Git status

`48944d5` committed on `chore/ep-upd-001-picomatch-cleanup`; no push. Guard committed in `596c91e` on the Phase 1 branch. Working tree at records time contains only an external staged `.opencode/agents` rename not authored by this task, which is not included in our commits.

## 8. Initial independent specialist reports

First-review reports on `48944d5` were static read-only inspections. `code-reviewer`, `security-auditor` and `test-reviewer` returned PASS. Findings were informational (record placement/traceability, NVD/CVE lag not independently fetched) plus one LOW from `test-reviewer` (`A-LOW-01`): no regression guard for the removed ignore and retained exact pin. That LOW was remediated by `tests/ci-pipeline.test.ts` in `596c91e`.

## 9. Findings and remediation

| Finding | Class | Resolution |
|---|---|---|
| `A-LOW-01` — no regression guard for withdrawn ignore / exact pin | LOW | Added `tests/ci-pipeline.test.ts:129-135` in `596c91e`; confirmed present through `b2751e2` |
| Record timing/placement and NVD/CVE lag verification note | INFORMATIONAL | Records committed in workstream history; standards document records the lag; external live audit evidence remains in this record |
| Downstream EP-03/EP-04 stale `M-07`/EX-20 references | INFORMATIONAL (outside task scope) | Not changed; recorded as governance follow-up |

## 10. Second and final independent reviews

| Review stage | Revision | Result |
|---|---|---|
| Second review | `596c91e` | `code-reviewer` PASS, `security-auditor` PASS, `test-reviewer` PASS (guard recognized) |
| Third review | `884cb66` | All three PASS; no EP-UPD-001 files changed by remediation commits |
| Final check | `43398ca` / `b2751e2` | No EP-UPD-001 files changed; withdrawn ignore remains absent and `picomatch` pin/guard remain intact |

The remaining non-blocking observation is that the guard checks the specific withdrawn advisory rather than asserting the entire `pnpm.auditConfig` block is absent; broader audit-policy enforcement is outside this named exception.

## 11. Final verification gate

Implementation, independent reviews and developer verification complete. PR #376 merged to `staging`; remote CI and staging deployment verified green after follow-up PR #378 (`d6d0a92`). Founder completion approval recorded 26 December 2026.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | Only authorised files changed | Met — `package.json`, standards document; regression guard test in Phase 1 branch |
| DoD-02 | Audit passes without ignore; focused checks pass | Met — `pnpm security:deps` exit 0 with only pre-existing moderate findings; full suite passes |
| DoD-03 | Independent specialist reviews recorded; no unresolved blocking findings | Met — PASS from all three specialists |
| DoD-04 | Explicit founder completion approval recorded | **Met** — founder "approved" 26 December 2026 (`FOUNDER-EP-UPD-2026-12-26`) |

## 13. Outstanding issues

- NVD/CVE records lag the GitHub withdrawal; recorded and not treated as active risk acceptance.
- Downstream EP-03/EP-04 records may still mention `M-07`/EX-20; informational follow-up outside scope.
- No blocking or review issue remains open.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | **APPROVED — 26 December 2026** (`FOUNDER-EP-UPD-2026-12-26`) |
| Approval scope | Implementation and completion of EP-UPD-001; acceptance items recorded in the EP-UPD-002 completion decision |
| Task status | `COMPLETED` |
| Next authorised action | None for EP-UPD-001; future work proceeds only under separately authorised tasks |
