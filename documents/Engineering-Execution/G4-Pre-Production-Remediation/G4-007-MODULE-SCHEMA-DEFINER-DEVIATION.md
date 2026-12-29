# G4-007 — Formal Deviation: Module-Schema `SECURITY DEFINER` Helpers

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-007-MODULE-SCHEMA-DEFINER-DEVIATION.md` |
| **Register item** | `G4-007` / `M-09` (`AR-EP04-060-04`, `AR-EP04-062-02`) in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Decision date** | 2026-12-29 |
| **Decision authority** | `[FOUNDER]` — explicit founder selection **`Record formal deviation (Recommended)`** in response to the `G4-007` direction question |
| **Status** | **Recorded / accepted formal deviation** — `G4-007` closed by founder decision; no migration to `private` is authorised by this record |
| **Governing rule** | `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md` §7.4 (never create a `security definer` function in an exposed schema / Hivorr rule that helpers live in `private`) and §11.5 (CI check "No `security definer` function exists outside `private`") |

> This is a recorded, time-bounded engineering deviation from the cited Database Rules. It does
> **not** weaken RLS, grants, audit controls or caller binding; it does not approve production/G4;
> it does not open EP-05; and it does not authorise any new `SECURITY DEFINER` helper outside the
> conditions below.

---

## 1. Deviation

Existing EP-04 `SECURITY DEFINER` helpers currently live in module schemas (`market`, `errands`,
`logistics`, `messaging`, `profile`, `finance`, `admin`, `services`, etc.) instead of the `private`
schema, contrary to Database Rules §7.4 and the §11.5 CI expectation that no `security definer`
function exists outside `private`.

**Decision:** the founder accepts this as a **formal recorded deviation** with the mandatory
conditions in §3, rather than authorising a migration of all module-schema helpers to `private`.

## 2. Rationale and scope

- The helpers implement narrow owner-module operations that must cross RLS for legitimate
  participants/provider/worker flows (dispatch/assignment, delivery lifecycle, rating reveal,
  escrow/refund transitions, evidence scans, messaging participant derivation, etc.). Moving them
  to `private` would require a cross-module `private` helper surface and broad caller/migration
  churn with no current security gain while the Supabase Data API is disabled and module schemas
  are not exposed.
- The implementation already applies the substantive §7 controls: `security definer`, pinned
  `set search_path = ''`, schema-qualified identifiers, `REVOKE ALL ... FROM PUBLIC`, explicit
  least-privilege execute grants (API/worker/readonly only where needed), forced RLS on
  application tables, definer-only policies for owner-side writes, and caller-context binding.
  G4-004–G4-006 further bound dispatch context, logistics helper/expiry/cancel and rating reveal
  functions to participants/eligible providers/workers and added direct SQL deny probes.
- **Scope:** all module-schema `SECURITY DEFINER` functions existing in the repository migrations
  and schema baseline as at 2026-12-29. The deviation is a pattern-level ruling for those
  functions only.

## 3. Mandatory conditions (remain in force)

1. **Pinned search path and qualification.** Every module-schema `SECURITY DEFINER` function must
   set `search_path = ''` and schema-qualify every referenced object; tests/probes assert
   `proconfig` contains `search_path=` for the covered functions.
2. **No PUBLIC execute; least privilege.** Every such function must `REVOKE ALL ... FROM PUBLIC`
   and grant `EXECUTE` only to the specific role(s) that need it (`hivorr_api`, `hivorr_worker`
   and/or `hivorr_readonly` as required); no `PUBLIC`, `anon`, `authenticated`, `service_role` or
   broad `grant all`; tests assert the grant matrix.
3. **Caller-context binding inside the function.** A `SECURITY DEFINER` function that returns
   per-account data or mutates another account's rows must validate `platform.current_account_id()`
   / assignment / worker-role eligibility inside the body and must fail closed or return no row for
   other accounts. Cross-account reads/transitions must be limited to the minimum fields needed.
4. **Data API disabled on module schemas.** Module schemas must remain unexposed (Data API disabled;
   only the intended REST API through the API role is public). If any module schema is ever exposed
   through the Data API, or a direct client RPC path is added, the affected functions must be
   migrated to `private` (or a conformant non-exposed design) **before** exposure.
5. **RLS preserved.** Forced RLS remains enabled on application tables; definer-only policies are
   limited to `hivorr_migrator, postgres`; table grants are not widened to compensate for a
   function.
6. **New functions follow the same rule.** New module-schema `SECURITY DEFINER` functions are
   permitted only when they satisfy conditions 1–5 and have migration tests asserting
   `security definer`, pinned `search_path`, least-privilege grants and the intended deny path;
   otherwise they must be `security_invoker` or live in `private`/a conformant helper schema.
   This deviation is not a blanket approval for arbitrary new definer functions.
7. **SQL-level lint uncertainty.** `scripts/lint-migrations.mjs` enforces migration structure and
   destructive-statement rules; §11.5's "no `security definer` function outside `private`"
   expectation is explicitly deviated for this module-helper pattern and shall not be added as a
   hard CI failure without a new founder ruling or migration of the covered functions. The
   migration/DB test suite continues to assert definer `search_path` and grant restrictions.
8. **Periodic review.** Revisit this deviation at the production/G4 release decision and whenever
   a module schema exposure, new privileged definer helper, or security review finding affects
   it; record any change in the G4 register. No silent expansion.

## 4. What this does not change

- No code, migration, grant, RLS policy or schema change is made by this record.
- No production/G4 approval; no EP-05 opening.
- No change to the `G4-004`–`G4-006` caller-binding closures or their deny probes.
- No waiver of recorded `G4-001` follow-ups or other G4 items (`G4-003`, `G4-008`–`G4-015`).
- `§11.5` advisories/automated findings remain reviewable item-by-item; this deviation documents
  why the module-schema definer pattern is accepted, not a bulk dismissal of unrelated findings.

## 5. Evidence and references

- `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` row `G4-007` and change log v0.16.
- `G4-REMEDIATION-EXECUTION-BRIEF.md` §3 and immediate-actions checklist.
- `EP-04-G5-CLOSURE.md` §4/§11 (`M-09` residual resolved by this formal deviation).
- `Database-Migration-and-Supabase-Data-API-Rules.md` §7.1–§7.4, §11.5.
- `EP-04-062-REVIEW.md` §3 `M-09`; `AR-EP04-060-04`/`AR-EP04-062-02`.
- Existing migration/probe evidence: `scripts/test-db-migrations.mjs` definer/`search_path`/grant
  assertions; `supabase/schema-baseline.txt` function definitions; G4-004–G4-006 execution record.

## 6. Addendum - G4-008 L-05 new helpers (2026-12-29)

Under conditions 6-8 above, the `G4-008` L-05 remediation adds two new module-schema
`SECURITY DEFINER` helpers in a forward-only migration
(`20261229000900_logistics_alter_pod_confirmation_guards.sql`):

- `logistics.record_delivery_confirmation_failure(p_delivery_id uuid)`
- `logistics.consume_delivery_confirmation(p_delivery_id uuid)`

Both pin `search_path = ''`, schema-qualify identifiers, revoke all execute from `PUBLIC`,
grant execute only to `hivorr_api`, bind the caller to the assigned delivery provider via
`platform.current_account_id()`, and retain forced RLS/definer policies and server-owned
timestamps. `scripts/test-db-migrations.mjs` asserts these attributes plus the intended
direct-update/reset/terminal deny paths. They are recorded in the G4 register change log
(v0.18) and `G4-008-LOW-RESIDUALS-EXECUTION.md`; no other new definer helper is approved by
this addendum. The deviation remains subject to re-review at production/G4.
