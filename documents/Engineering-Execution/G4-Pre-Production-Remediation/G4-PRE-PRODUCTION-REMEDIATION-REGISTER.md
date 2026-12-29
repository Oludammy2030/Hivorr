# G4 Pre-Production Remediation Register

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Status** | **Draft / open register** — founder-approved preparation; **no item is closed, accepted, waived or approved by this register**, and this is **not** a G4 production-release approval |
| **Date opened** | 2026-12-26 |
| **Trigger** | EP-04 closed through G5 (`EP-04-063`) and post-closure staging re-verification recorded |
| **Owner** | Founder / Architect (remediation owners per item); AI agents may implement only after separate task authorisation |
| **Scope** | Cross-phase pre-production/G4 conditions carried from EP-04 G5 closure, EP-04-062 review, inherited EP-03/EP-02 carry-overs, and production-readiness evidence |
| **Companion briefs** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-REMEDIATION-EXECUTION-BRIEF.md` |
| **Governing references** | `EP-04-063` closure/review; `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`; `OWASP_APPLICATION_SECURITY_STANDARD.md`; `Database-Migration-and-Supabase-Data-API-Rules.md`; `BRANCH_PROTECTION.md`; `Control-Portal/PRODUCTION-READINESS.md`; `Control-Portal/PRODUCTION-DECISIONS.md`; `Control-Portal/PRODUCTION-RELEASES.md` |

> **Non-claims.** This register does not approve production/G4, open EP-05, resolve R1/R2
> legal/counsel questions, establish independent assurance, or claim any item fixed. It is a
> tracking document only and makes no application/schema/infrastructure/production change.

---

## 1. Status vocabulary and use

| State | Meaning |
|---|---|
| `OPEN` | Recorded condition; remediation/decision not yet evidenced |
| `IN REMEDIATION` | A separately authorised task is implementing a fix; not yet verified |
| `EVIDENCE PENDING` | Fix claimed but verification/evidence is incomplete |
| `ACCEPTED RESIDUAL` | Explicit founder risk acceptance recorded with scope/expiry/conditions (not "fixed") |
| `CLOSED — VERIFIED` | Evidence satisfies the condition and is reviewed; residual scope (if any) explicitly recorded |

Rules:
1. No item is marked `CLOSED — VERIFIED` or `ACCEPTED RESIDUAL` by an agent alone; founder
   acceptance is recorded only from explicit written founder instruction.
2. A partial criterion is never relabelled as met because a register row was edited.
3. Remediation code/migration/configuration work starts only after separate task scoping/approval
   under the governing protocol; this register does not authorise implementation by itself.
4. Evidence must be reproducible (tests/probes/run IDs/digests) and must not contain secrets or
   real personal data.

## 2. Current baseline

- **EP-04:** `Closed` through G5 on staging evidence (signed 2026-12-26); `C24` **Met**;
  **current tally 24 Met / 0 Partial / 0 Not applicable / 0 Unmet**. `C19` became **Met** on
  2026-12-27 after `G4-001` closure (founder instruction `approve`). `C18` became **Met** on
  2026-12-28 after `G4-002` closure (founder instruction `approved`; audit catalogue/coverage/shape
  contract gap remediated; M1/M2 accepted as documented residual limitations). EP-04 remains
  Closed through G5; all other recorded residuals/conditions/follow-ups remain carried before
  production/G4. EP-05 is **not opened**; production/G4 is **not approved**.
- **Closure evidence:** staging release `1ef2cf92497ce12b170ced3daf060b93943cf8e6` (EP-04-060).
- **Post-closure verification:** fresh E2E on staging `1206c205deb8df478f70f2be6386681633badb63`
  passed **233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT** + seed **8 PASS / 0 FAIL**; PR CI `51962169362`
  ran and passed `EP-04 commerce integration` (`pnpm test:integration:ep04`). See
  `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/evidence/EP-04-063-post-closure-staging-verification.md`.
  The `EP-04-062` remediation is committed/deployed; the earlier “uncommitted/not deployed, no
  fresh staging E2E/CI” condition is closed for that scope.
- **Staging drift:** unrelated merges continue to advance staging after verification (e.g.
  `f567f37…` after `1206c205…`); any G4 decision must identify the exact candidate digest and
  refresh verification for that digest.
- **Production/G4:** separate founder decision; not approved or requested by this register.
  Production-readiness status in older Control-Portal documents must be re-verified against
  current release/config evidence before being relied on.

## 3. EP-04 carried conditions (from closure §1.1/§4 and EP-04-062 review)

| ID | Source / item | State | Risk / condition | Required evidence or decision | Owner | Next action |
|---|---|---|---|---|---|---|
| **G4-001** | `C19` / `M-10` runtime RLS | `CLOSED — VERIFIED` (2026-12-27) — founder written instruction `approve` 2026-12-27 closed `G4-001` and updated `C19` to **Met**; code `9319a88…`, staging HEAD `8a26e10…` (subsequent docs-only `94aecdf…` deployed `52153760852`), focused re-review complete (no BLOCKING/CRITICAL/HIGH; `code-reviewer`/`database-reviewer` PASS, 4 PASS WITH CONDITIONS) | **Remediated and verified:** staging API/worker runtime logins are constrained `hivorr_api_login`/`hivorr_worker_login` (`LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION`), members only of `hivorr_api`/`hivorr_worker`, migrator/DDL separate, API/worker credentials distinct; Supabase platform admin-only `postgres` reverse membership (no inherit/SET) recorded in probe JSON. Provisioning migration `20261226000500_roles_create_constrained_logins.sql` applied/immutable; recovery/rotation rehearsed; staging preflight (`verify-backend-target` + strict shared role guard refusing query/fragment/whitespace, exact `<role>.<project-ref>` pooler URL) passed on deploys `52144267538`/`52147465726`/`52153760852`; final direct probes on staging `8a26e10…` API **26 PASS / 0 FAIL**, worker **18 PASS / 0 FAIL** with observed client TLS (`TLSv1.3`; backend `pg_stat_ssl=false` disclosed under Session Pooler); combined staging E2E **233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT** + seed **8 PASS / 0 FAIL** on `28f583b…` (runtime-equivalent for G4-001's workflow/scripts/tests-only diff; staging `8a26e10…` also includes unrelated EP-UPD-004 merge `a384af0`/migration `20261227000100`, disclosed). Focused review conditions/follow-ups are founder-dispositioned as tracked items: acceptance of E2E runtime-equivalence; privileged `MIGRATOR_DATABASE_URL` fixture-seeding procedure; staging `DATABASE_SSL_CA` (`F-08`); runtime pool `server/src/db/pool.ts` URL `sslmode`/query-override hardening; production workflow role-guard gap; E2E/visual refresh for later digests. | Recorded follow-ups remain tracked before production/G4 (not production/G4 approval; no EP-05 opening); re-run RLS/non-party/probe checks after future runtime changes. | Architect / Database / DevOps | Evidence `G4-001-RUNTIME-RLS-REMEDIATION-EXECUTION.md` §3.12/§4/§7 and `EP-04-G5-CLOSURE.md` §9; task/runbook `G4-001-RUNTIME-RLS-REMEDIATION-TASK.md`/`-RUNBOOK.md`; PRs #382/#387/#390/#396/#399/#401 and docs #362 (`94aecdf…`); founder instruction `approve` 2026-12-27; `C19` Met; EP-04 tally 23 Met / 1 Partial (`C18`) / 0 N/A / 0 Unmet. |
| **G4-002** | `C18` / `M-01` audit coverage | `CLOSED — VERIFIED` (2026-12-28) — founder written instruction `approved` 2026-12-28 closed `G4-002` and updated `C18` to **Met**; EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**; final revision `aa9fb42…` (logic `4c17bb4…` + tests/comments `aa9fb42…`), CI runs `52376629466`/`52380964858` green; specialist reviews: `code-reviewer` PASS, `security-auditor` PASS, `test-reviewer` PASS WITH CONDITIONS, `architecture-reviewer` PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH | `M-01`/`C18` contract gap implemented: 56 genuine EP-04 `market.*`/`errands.*`/`logistics.*` audit actions declared in `audit-actions.ts`; additive capability `alternatives`/`continuation` rules + strict `assertDeclared`; EP-04 bidirectional coverage with programmatic authority-id exclusion, commented non-action exclusions and disjointness guard; product-update capability fix; EP-04 shape/continuation/outcome-summary regression tests; seeded fail-before/pass-after evidence; CI all green. **Founder-accepted residual limitations:** M1 literal-presence emit-site scan; M2 19-action continuation optional-capability surface (call-site-grounded, no access-control bypass; tracked for later hardening). No claim missing EP-04 events previously failed a test; no schema/migration/deployment/secret change. | Re-run RLS/audit/probe checks after future changes; M1/M2 tracked for any later hardening; other G4 items (`G4-003`–`G4-015`) remain open/carried; no production/G4 approval. | Platform/audit + EP-04 module owners | Execution record `G4-002-AUDIT-COVERAGE-EXECUTION.md` §5–§6; task §14; PR #411 (`aa9fb42…`); `C18` Met; EP-04 remains Closed through G5. |
| **G4-003** | `M-02` partial-refund earnings | `OPEN` | Dual-control `PARTIAL_REFUND` payouts credited to seller/rider wallets are omitted from earnings/analytics `status = 'released'` queries; reporting understatement (no money loss). | Define/implement representation and tests, or explicit founder acceptance before production/G4. | Architect / Founder | Decide fix scope/test or residual disposition. |
| **G4-004** | `M-06` dispatch context binding | `CLOSED — VERIFIED` (2026-12-29) — founder written instruction `let do it now` 2026-12-29 closed the item and accepted MEDIUM-01 (order-party revealed-rating/response RLS visibility); final implementation revision `bad5424…` (PR #425; merge of staging, migrations `20261229000500`–`000800`; logic `9710ac0`/`375a152`), CI `52464094570` green, local `test:db` + `test:integration:ep04` 83/83 passed; specialist reviews complete (no BLOCKING/CRITICAL/HIGH; `database-reviewer` PASS, others PASS WITH CONDITIONS) | `market.order_dispatch_context` and `errands.errand_dispatch_context` return rows only to request participants or providers with an OFFERED/ACCEPTED/IN_PROGRESS logistics assignment for that context; arbitrary authenticated accounts receive no row; existing market/errands/logistics/messaging callers preserved; constrained-login probes added. | Re-run RLS/probe checks after future changes; MEDIUM-01 accepted boundary (order-party visibility); no production/G4 approval. | Market/Errands/Logistics + Database | Execution record `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-EXECUTION.md` §7; task `G4-004-006-DEFINER-BINDING-TASK.md`; PR #425. |
| **G4-005** | `M-07` logistics helper binding | `CLOSED — VERIFIED` (2026-12-29) — founder written instruction `let do it now` closed the item; final implementation revision `bad5424…` (PR #425; merge of staging, migrations `20261229000500`–`000800`; logic `9710ac0`/`375a152`), CI `52464094570` green, local `test:db` + `test:integration:ep04` 83/83 passed; specialist reviews complete (no BLOCKING/CRITICAL/HIGH) | `public_dispatch_provider_profiles(text, uuid)` / `public_active_assignment_provider_ids(text, uuid, uuid[])` bind to request owner or assignment-holder provider; `public_context_active_assignment` true only for owner or any assignment-history provider when active assignment exists; `cancel_competing_dispatch_offers` 42501 unless winning ACCEPTED provider; `expire_due_dispatch_offers` 42501 unless worker session (uses p_due_at) or API assignment holder (uses now()); constrained-login probes added. | Re-run probes after future changes; LOW/informational notes recorded in execution record §3.1; no production/G4 approval. | Logistics + Database | Execution record `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-EXECUTION.md` §7; task `G4-004-006-DEFINER-BINDING-TASK.md`; PR #425. |
| **G4-006** | `M-08` rating reveal binding | `CLOSED — VERIFIED` (2026-12-29) — founder written instruction `let do it now` closed the item and accepted MEDIUM-01 (order-party revealed-rating/response RLS visibility); final implementation revision `bad5424…` (PR #425; merge of staging, migrations `20261229000500`–`000800`; logic `9710ac0`/`375a152`), CI `52464094570` green, local `test:db` + `test:integration:ep04` 83/83 passed; specialist reviews complete (no BLOCKING/CRITICAL/HIGH) | `reveal_due_*` bound to order/errand parties with non-null context (42501 otherwise); `reveal_all_due_*` participant-scoped to caller's own contexts, `limit 100`, metadata only (no rating/comment); revealed-rating and response RLS tightened from any authenticated account to order/errand parties with outsider deny probes. | MEDIUM-01 accepted boundary: order-party visibility of revealed order ratings/responses; no production/G4 approval. | Market/Errands + Database | Execution record `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-EXECUTION.md` §7; task `G4-004-006-DEFINER-BINDING-TASK.md`; PR #425. |
| **G4-007** | `M-09` module-schema definer convention | `OPEN` — founder ruling pending (formal recorded deviation vs migrate module-schema definer helpers to `private`); not included in the `G4-004`–`G4-006` scoping task | Module-schema `SECURITY DEFINER` functions conflict with Database Rules §7.4/§11.5; mitigations are pinned `search_path`, revoked PUBLIC, API-only grants, definer-only policies and Data API disabled. | Founder/Architect choose: record formal deviation/ruling with rationale/conditions, or scope migration of helpers to `private`; reference `AR-EP04-060-04`. | Architect / Founder | Decide formal deviation vs migration; no silent waiver. |
| **G4-008** | Low residuals `L-01`, `L-02`, `L-04`–`L-08` | `OPEN` (accepted/carried at G5 as disclosed) | Rider earnings page-summary label; `getRiderRatingStats` caller param trust; `test:gates` proof-scope wording; POD code column-grant hardening; finance↔admin coupling; worker placeholder DI; auto-release denial audit noise. | Fix or record explicit G4 residual acceptance with owner/condition; none is an unmitigated high. | Owners in `EP-04-062-REVIEW.md` §3 | Confirm fix vs accepted-residual disposition. |

Refer to `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-062-REVIEW.md`
and `EP-04-G5-CLOSURE.md` §1.1/§4 for full wording; this table does not broaden or narrow the
recorded conditions.

## 4. Inherited cross-phase carry-overs and assurance limits

| ID | Item | State | Required decision/evidence | Owner |
|---|---|---|---|---|
| **G4-009** | EP-03 `C18`/`C19` accepted partial, EP-03 `M-01`–`M-11`/`L-01`–`L-13`; EP-02 `M-02` per-process rate limiter, `M-03` public webhook limit, `EP-02-044`; provisional naira caps/unselected verification vendor | `OPEN` / carried | Review each inherited item against current code/config; fix or record explicit founder acceptance with scope/conditions before production/G4. Do not treat EP-04 closure as fixing them. | Architect / Founder |
| **G4-010** | Expired `EX-20` `picomatch` dev-only acceptance (`M-07`, EP-03) | `OPEN` — verify current status | Confirm current dependency/exemption status in the latest security record/branch; do not rely on this register for legal/security closure. | Architect / Security |
| **G4-011** | R1/R2 legal/counsel questions: retention numeric periods (`G0-08` retain-and-hold interim), KYC/AML applicability (`G0-09`), consumer-protection terms, Mapbox cross-border/lawful basis, SMS vendor approval | `OPEN` — `[OPEN]` | Founder/counsel decisions recorded with scope; no legal/compliance sufficiency claim until then. | Founder with counsel |
| **G4-012** | Independent assurance limitation `D-072-01`; no independent human/external review or VAPT/penetration test | `OPEN` — decision required | Founder decides whether to commission independent review/VAPT or record explicit risk acceptance/limitation before production/G4; do not claim independent assurance meanwhile. | Founder |
| **G4-013** | Visual regression on later deployed digest | `OPEN` / evidence gap | `EP-04-054`/`EP-04-060` visual evidence (237/237 byte-identical) is at `1ef2cf9…`; post-closure E2E on `1206c205…` did not re-run visual regression. Refresh/record visual evidence for the G4 candidate digest. | Architect / QA |
| **G4-014** | Current production state and G4 release evidence | `OPEN` — inventory refresh required | Re-verify current `PRODUCTION-READINESS.md`, `PRODUCTION-DECISIONS.md`, `PRODUCTION-RELEASES.md`, release pipeline, configuration and secrets status against evidence; do not rely on historical document snapshots. | Architect / DevOps / Founder |
| **G4-015** | Production readiness evidence gaps identified in the Control-Portal readiness plan (to be re-verified): restore drill, vulnerability/dependency triage, build-once release manifest/candidate evidence, named reviewer / single-reviewer exception (`DEP-14`), rollback rehearsal (`DEP-24`), production configuration/monitoring/error sink, legal hold/retention implementation, branch-protection compensating controls | `OPEN` — some may be complete; verify | Produce current evidence or recorded founder decision for each applicable G4 gate before production release; no release candidate approval in this register. | Founder / Architect / DevOps |

## 5. Recommended sequence

1. **Security/data-boundary wave:** resolve or expressly disposition `G4-001` (runtime RLS role)
   and `G4-004`–`G4-007` (definer binding/convention), then `G4-002` (audit coverage).
   - These are the highest-leverage platform trust-boundary items carried into production/G4.
2. **Reporting/data-correctness wave:** `G4-003` and `G4-008`; confirm whether to fix or record
   explicit accepted residuals.
3. **Assurance/legal wave (parallel start):** open R1/R2 counsel decisions (`G4-011`), decide
   independent review/VAPT (`G4-012`), and refresh visual evidence (`G4-013`).
4. **G4 release-evidence wave:** refresh production inventory (`G4-014`) and produce/verify
   `G4-015` evidence (restore drill, vulnerability triage, release manifest, reviewer exception,
   rollback rehearsal, configuration/monitoring, retention, branch-protection controls).
5. **Founder G4 decision:** only after the above evidence/dispositions are recorded; production
   release remains a separate founder-approved gate, and EP-05 remains not opened until its entry
   conditions are met.

Suggested first scoped task: **`G4-001` runtime-role RLS remediation decision + verification plan**,
because `C19` is an inherited platform-wide runtime control gap and affects every later production
data-boundary claim. `G4-002` audit coverage and `G4-004`–`G4-007` definer binding are the next
candidates and can be scoped separately so changes remain reviewable.

## 6. Immediate actions / open decisions

- [x] Founder/architect confirm priority/owner for `G4-001` and decide remediation vs compensating
      control (`G4-001` Option A approved 2026-12-26; executed on staging under `execute G4-00`);
      `G4-001` **closed** and `C19` **Met** per founder written instruction `approve` 2026-12-27
      after focused specialist re-review. Recorded follow-ups remain tracked before production/G4.
- [x] Scope `G4-004`–`G4-006` definer-binding fixes and deny probes — task/plan prepared
      2026-12-28 under founder instruction `go on`
      (`documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-TASK.md`); **execution
      approval pending**; no code/migration/grant/test change yet; items remain OPEN.
- [ ] Obtain founder ruling on `G4-007` (formal recorded deviation vs migrate module-schema
      definer helpers to `private`).
- [x] Scope and execute `G4-002` audit catalogue/coverage enforcement — scoping `Scope
      G4-002 first`, execution `execute G4-002`, and completion `approved` (2026-12-28) recorded;
      implementation `aa9fb42…`, CI `52376629466`/`52380964858` green, specialist reviews complete
      (2 PASS, 2 PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH); `G4-002` **CLOSED — VERIFIED**;
      `C18` **Met**; EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**; M1/M2 accepted as
      documented residual limitations; other G4 items remain open; no production/G4 approval.
- [ ] Decide `G4-003` and `G4-008` fix vs explicit residual acceptance.
- [ ] Start R1/R2 counsel track (`G4-011`) and decide independent review/VAPT position (`G4-012`).
- [ ] Refresh visual evidence (`G4-013`) for the eventual G4 candidate digest.
- [ ] Refresh production/G4 evidence inventory (`G4-014`, `G4-015`) before any release candidate
      approval.
- [ ] Do not mark any item `CLOSED — VERIFIED` without linked evidence/review; do not mark any item
      `ACCEPTED RESIDUAL` without explicit founder written instruction.

## 7. Change log

| Version | Date | Change | Status |
|---|---|---|---|
| 0.1 | 2026-12-26 | Initial draft register opened from EP-04 G5 closure/review carry-overs and production-readiness references; all items open/carried; no approvals or production/G4/EP-05 action | Draft — no G4 approval |
| 0.2 | 2026-12-26 | Founder approved `G4-001` Option A direction and preparation of task/runbook; G4-001 remains open pending execution go-ahead/window/owner; no production/G4/EP-05 action | Option A direction approved — `approved`; register tracking update only |
| 0.3 | 2026-12-26 | `G4-001` executed on staging: constrained runtime roles and secrets switched; API/worker role attributes verified; staging E2E 233 PASS / 0 FAIL on `bcf67fe…`; implementation artifacts/evidence recorded; specialist reviews and founder completion confirmation pending; production/G4/EP-05 unchanged | Execution only under `execute G4-00`; register state `EVIDENCE PENDING` |
| 0.4 | 2026-12-27 | `G4-001` review-condition remediation merged/deployed on staging release `e59b204…` (API runtime-role preflight guard + tests, TLS certificate verification in probe script with TLS-verified probes on `28f583b…`, full-membership drift assertion, seed output provenance/hash retained, corrected Session Pooler attribution/diagnostics, corrected docs/checklists); focused specialist re-reviews and founder completion confirmation pending; `G4-001` remains `EVIDENCE PENDING` and `C19` accepted Partial; no production/G4/EP-05 action | Tracking update only; no closure |
| 0.5 | 2026-12-27 | `G4-001` round-2 hardening merged/deployed: PR #399 strict shared role guard + backend-target preflight (`451da11…`), PR #401 probe client-TLS observation and reverse-membership assertions (`9319a88…`); final probes on staging HEAD `8a26e10…` passed API 26/0 and worker 18/0 with TLS client verification; unrelated EP-UPD-004 merge (`a384af0`, migration `20261227000100`) advanced staging concurrently and is disclosed (G4-001's own diff remains workflow/scripts/tests; final combined E2E remains on `28f583b…`); follow-ups recorded (privileged fixture seeding, staging `DATABASE_SSL_CA` `F-08`, runtime pool URL override hardening, production workflow guard gap, E2E/visual refresh); focused specialist re-reviews and founder completion confirmation pending; `G4-001` remains `EVIDENCE PENDING` and `C19` accepted Partial; no production/G4/EP-05 action | Tracking update only; no closure |
| 0.6 | 2026-12-27 | `G4-001` focused specialist re-reviews completed against final revision (`9319a88…` code / `8a26e10…` staging) and recorded in execution record §7 / task §14: `code-reviewer` PASS, `database-reviewer` PASS; `devops-platform-engineer`/`architecture-reviewer`/`security-auditor`/`test-reviewer` PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH; remaining conditions are founder decisions/recorded follow-ups (explicit founder completion confirmation, E2E runtime-equivalence acceptance or fresh E2E on `8a26e10…`, `F-08` staging CA, production workflow role-guard gap, runtime pool URL-override hardening, privileged fixture seeding, E2E/visual refresh for later digests); `G4-001` remains `EVIDENCE PENDING`, `C19` accepted Partial, founder confirmation pending; no production/G4/EP-05 action | Tracking update only; no closure |
| 0.7 | 2026-12-27 | Founder written instruction `approve` (2026-12-27) recorded: `G4-001` **CLOSED — VERIFIED** and `C19` **Met**; E2E runtime-equivalence on `28f583b…` for G4-001's tooling-only diff accepted and recorded follow-ups tracked before production/G4 (`F-08` staging CA, production workflow role-guard gap, runtime pool URL-override hardening, privileged fixture seeding, E2E/visual refresh for later digests); current EP-04 tally **23 Met / 1 Partial (`C18`) / 0 N/A / 0 Unmet** (`EP-04-G5-CLOSURE.md` §9; evidence index post-closure addendum); EP-04 remains Closed through G5; no production/G4 approval; EP-05 not opened | Founder instruction `approve` 2026-12-27 — `G4-001` closed / `C19` Met; no production/G4/EP-05 action |
| 0.8 | 2026-12-27 | `G4-002` scoping authorised by founder written instruction `Scope G4-002 first` (2026-12-27); task document/plan `G4-002-AUDIT-COVERAGE-TASK.md` prepared (audit catalogue declarations + bidirectional coverage/shape/reason enforcement for `market.*`/`errands.*`/`logistics.*`, fail-before/pass-after regression tests, specialist review plan); execution **not authorised**; `G4-002` remains `OPEN`, `C18` remains Partial, EP-04 tally unchanged; no code/test/migration change; no production/G4 approval; EP-05 not opened | Scoping only — founder execution approval pending |
| 0.9 | 2026-12-27 | `G4-002` executed under founder written instruction `execute G4-002` (2026-12-27): 56 EP-04 `market.*`/`errands.*`/`logistics.*` audit actions declared; additive capability `alternatives`/`continuation` rules + strict `assertDeclared`; EP-04 bidirectional coverage with programmatic authority-id exclusion and commented non-action exclusions; product-update capability call-site fix; EP-04 shape/continuation regression tests; seeded fail-before/pass-after evidence; CI `52370522787` on `4c17bb4…` all jobs passed. State `EVIDENCE PENDING`; `C18` remains **Partial**; independent specialist review and founder completion approval pending; no production/G4 approval; EP-05 not opened | Implementation/CI evidence recorded; no closure |
| 0.10 | 2026-12-27 | `G4-002` independent specialist reviews completed on final revision `aa9fb42…` (delta tests/comments `aa9fb42` on `4c17bb4`): `code-reviewer` PASS; `security-auditor` PASS; `test-reviewer` PASS WITH CONDITIONS (MEDIUM M1 literal-presence emit-site scan; MEDIUM M2 19-action continuation optional-capability surface); `architecture-reviewer` PASS WITH CONDITIONS (same M1/M2 founder disposition; M-03 evidence boundary resolved; L-01/L-02 fixed); no BLOCKING/CRITICAL/HIGH; delta test/comment fixes committed and CI `52376629466` all jobs passed; **founder completion approval and M1/M2 disposition pending**; `G4-002` remains `EVIDENCE PENDING`, `C18` Partial; no production/G4/EP-05 action | Review evidence recorded; no closure |
| 0.11 | 2026-12-28 | Founder written instruction `approved` (2026-12-28) recorded: `G4-002` **CLOSED — VERIFIED** and `C18` **Met**; M1 (literal-presence emit-site scan) and M2 (19-action continuation optional-capability surface) accepted as documented residual limitations tracked for later hardening; current EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**; EP-04 remains Closed through G5; no production/G4 approval; EP-05 not opened | Founder instruction `approved` 2026-12-28 — `G4-002` closed / `C18` Met; no production/G4/EP-05 action |
| 0.12 | 2026-12-28 | `G4-004`–`G4-006` scoping authorised by founder written instruction `go on` (2026-12-28); task/plan `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-TASK.md` prepared (dispatch-context caller binding `G4-004`, logistics helper/grant restrictions `G4-005`, rating-reveal binding/projection `G4-006`, forward-only migrations, direct SQL allow/deny probes, specialist plan); execution **not authorised**; `G4-007` convention ruling still pending and kept separate; items remain OPEN; EP-04 tally unchanged 24/0/0/0; no code/migration/test/deploy change; no production/G4 approval; EP-05 not opened | Scoping only — founder execution approval pending |
| 0.13 | 2026-12-29 | `G4-004`–`G4-006` executed under founder written instruction `continue` (2026-12-29): four forward-only migrations bound dispatch-context functions, logistics helpers/cancel/expiry and rating reveal; added minimal aggregate-refresh reveal functions; updated services, schema baseline and direct SQL allow/deny probes; local `test:db`, `test:integration:ep04` (83/83), 517 targeted unit tests and CI `52450841008` on `7ea545a…` all passed; items remain `EVIDENCE PENDING`, independent specialist review and founder completion approval pending; `G4-007` untouched; no production/G4/EP-05 action | Implementation/CI evidence recorded; no closure |
| 0.14 | 2026-12-29 | `G4-004`–`G4-006` final revision `375a1522499296333dbd331ea4dbd04c4648509b` (PR #425) and independent specialist reviews recorded: `database-reviewer` PASS after D-01/D-02/D-03/P-01 remediation; `security-auditor`/`test-reviewer`/`code-reviewer`/`architecture-reviewer` PASS WITH CONDITIONS (no BLOCKING/CRITICAL/HIGH; F-01 global refresh resolved by participant-scoped limit-100 refresh; MEDIUM-01 order-party revealed-rating RLS breadth pending founder disposition; LOWs/informational recorded); CI `52461076074` all jobs passed, local `test:db` and `test:integration:ep04` 83/83 passed; items remain `EVIDENCE PENDING` pending founder completion approval; `G4-007` untouched; no production/G4/EP-05 action | Review evidence recorded; no closure |
| 0.15 | 2026-12-29 | Founder written instruction `let do it now` (2026-12-29) recorded: `G4-004`, `G4-005` and `G4-006` **CLOSED — VERIFIED**; MEDIUM-01 accepted (order-party visibility of revealed order ratings/responses as documented boundary); EP-04 remains Closed through G5 with tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**; `G4-007` and other G4 items remain open; no production/G4 approval; EP-05 not opened | Founder instruction `let do it now` 2026-12-29 — G4-004–G4-006 closed; no production/G4/EP-05 action |
