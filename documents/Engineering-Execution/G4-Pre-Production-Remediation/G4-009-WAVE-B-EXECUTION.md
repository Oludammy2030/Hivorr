# G4-009 Wave B - Database Privilege and Definer Hardening Execution Record

| Field | Value |
|---|---|
| **Register item** | `G4-009` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Task** | `G4-009` Wave B - EP-03 `M-02`, `M-03`, `L-07`, `L-06` database hardening |
| **Execution date** | 2026-12-30 |
| **Executed by** | AI implementation agent under founder written instruction **`Execute G4-009 Wave B`** (2026-12-29/30) |
| **Current status** | **Wave B `CLOSED — VERIFIED` (2026-12-30)** - founder explicit disposition **`Accept/close G4-009 Wave B`** recorded 2026-12-30 accepted/closes Wave B items; `G4-009` remains `OPEN` for Wave C and founder policy decisions |
| **Implementation revision** | Branch `fix/g4-009-wave-b` from staging `33a3884`; PR #475; commits `653af2c` (initial Wave B migrations/probes/baseline), `867aa4e` (restored `ad.revoked_at is null`, `security_barrier` views), `7a46746` (behavioural probes, least-privilege grant, comment), `99bf8a0` (worker-role logistics re-decision probe); PR merged to staging as `1c0b147bba9dc12a9b3aae7438106dc811869b59` |
| **Merge and staging deploy** | PR #475 merged to `staging` as `1c0b147bba9dc12a9b3aae7438106dc811869b59`; merged-staging CI `52795230319` passed all jobs; deployment gate `52795230053` and Staging Fly deployment `52795230055` succeeded; staging API `health/live` returned `status: ok` with `releaseSha=1c0b147...` |
| **Specialist reviews** | `database-reviewer` APPROVE WITH MINOR; `security-auditor` APPROVE WITH MINOR after F-01 `revoked_at` blocker fix; `code-reviewer` APPROVE WITH MINOR; `test-reviewer` APPROVE WITH MINOR after behavioural probes added. No blocking findings remain. |

## 1. Item outcomes

| ID | Residual | Disposition | Implementation summary |
|---|---|---|---|
| **EP-03 M-02** | Release-time/discovery eligibility ignored suspended/closed accounts/users | **Fixed** | `20261230000100_profile_alter_service_eligibility_status.sql` replaces `profile.public_account_service_eligibility(uuid[])` with identical signature/return columns; flags require active `identity.accounts` status and at least one active `identity.users` row plus existing activity/verification. Discovery and release-time earnings eligibility fail closed for suspended/closed accounts or suspended users. DB probes cover suspended user and suspended account eligibility and restore state. |
| **EP-03 M-03** | `hivorr_api` could execute scan claim/record/release functions | **Fixed** | `20261230000200_services_alter_scan_readonly_grants.sql` revokes `hivorr_api` execute on scan claim/record/release in `services`, `messaging`, `profile` and `logistics`; worker grants retained. Catalog probes assert API deny + worker allow for all twelve functions; functional probes cover profile and services API deny and worker claim/record/verdict. |
| **EP-03 L-07** | `hivorr_readonly` had SELECT on all services tables incl. private evidence/earnings/disputes | **Fixed** | Same migration revokes `hivorr_readonly` privileges on all 19 services base relations/views and grants SELECT only on named `security_barrier` public projections: `readonly_public_service_listings` (PUBLISHED only), `readonly_public_jobs` (OPEN only), `readonly_public_fee_configurations` (no creator identity). Probes assert base relation denial, view grant, and row filtering (draft/closed excluded). |
| **EP-03 L-06** | Security-definer helper invariants weaker than service layer | **Hardened** | `20261230000300_services_alter_definer_hardening.sql`: (a) `admin.actor_holds_platform_permission` binds a non-null session `platform.current_user_id()` to `p_actor_user_id` and preserves the existing `ad.revoked_at is null`/expiry denial predicate (fixed after initial review caught the missing predicate); (b) `services.record_earnings_entry` verifies milestone/engagement/professional allocation, `escrow_release` ledger kind/currency/activity and matching payee wallet debit, with race-safe conflict re-check; (c) `finance.apply_dispute_escrow_transition` restricts party callers to `disputed`, keeping terminal release/refund/cancellation admin-only; (d) `services.appointment_overlap_exists` verifies the supplied account pair is an engagement between the parties. Probes added for actor mismatch/positive baseline, non-release/mismatched earnings ledger, appointment pair invalid, party disputed allow/terminal deny/admin release allow. |
| **Schema baseline** | Baseline drift | **Updated** | `supabase/schema-baseline.txt` regenerated from freshly migrated database (142 migrations): new `hivorr_readonly` projections/grants and removed direct grants reflected. |

## 2. Review remediation and residual notes

- Initial database/security review found the replacement `admin.actor_holds_platform_permission` had dropped `ad.revoked_at is null`; restored in `867aa4e` and verified by later review.
- Added `security_barrier = true` and documented deliberate owner-rights public projections in `000200` to reduce view leak risk; `hivorr_readonly` base grants revoked.
- Test review required behavioural coverage for the dispute terminal-transition boundary, readonly view row filters, services scan roles, and actor-binding positive baseline; added in `7a46746` with DB probes and CI failing test corrected in `99bf8a0` (logistics re-decision probe now calls worker role).
- **Recorded non-blocking follow-ups/residuals:** `record_earnings_entry` still does not bind `p_gross`/`p_fee` to ledger fee/gross postings or the ledger entry to a specific milestone (net is ledger-pinned); `admin.actor_holds_platform_permission` still permits a supplied actor when session user id is null (system context); `hivorr_readonly` views rely on the migration owner having BYPASSRLS to read `FORCE RLS` base tables (fails closed if not); `appointment_overlap_exists` accepts any historical engagement pair and third-party occupancy inference remains an availability residual; `p_reason` remains unused in `apply_dispute_escrow_transition`; legacy identity/platform definer search paths outside Wave B remain. These are tracked for Wave C/follow-up or founder disposition.
- No money-movement logic, application service code, migration rollback, production/G4 or EP-05 change.

## 3. Verification and CI evidence

- Local: `pnpm test:db` passed (142 migrations + probes); `tests/services-escrow-integration.test.ts` 13/13; targeted services unit/API tests 48/48; typecheck, lint, `lint:boundaries`, `lint:migrations` (142: 131 strict + 11 legacy), docs:check, format:check, secret scan passed; schema baseline regenerated.
- CI run `52793942214` on `99bf8a0` passed all jobs (including database migrations + probes/integration suites and visual regression).
- Staging: PR #475 merged `1c0b147...`; merged CI `52795230319`, deployment gate `52795230053`, Staging Fly deployment `52795230055` succeeded; API health `releaseSha=1c0b147...`; `migrations:verify`/deploy applied new migrations on staging (as recorded by deployment run).

## 4. Founder disposition (accepted/closed 2026-12-30)

Explicit founder disposition **`Accept/close G4-009 Wave B`** recorded 2026-12-30: Wave B items (`M-02`, `M-03`, `L-07`, `L-06`) accepted as **`CLOSED — VERIFIED`** with merge/staging evidence above. `G4-009` remains `OPEN` for remaining Wave C and founder policy decisions (`M-01`, `M-04`, `M-05`, `L-13`, EP-02 `M-03`, EP-02 `H-01`, EP-02 `M-02`, `M-08`, `M-10`, `EP-02-044`, EP-02 `L-02`, EP-03 `C19`/`G4-013`, naira caps/vendor). No production/G4 approval; EP-05 not opened; EP-04 tally remains 24 Met / 0 Partial / 0 N/A / 0 Unmet.
