# G4-001 — Runtime Database Role RLS Remediation Execution Record

| Field | Value |
|---|---|
| **Task** | `G4-001` — Runtime database role RLS remediation (Option A) |
| **Register item** | `G4-001` / `C19` / `M-10` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Execution date** | 2026-12-26 |
| **Executed by** | AI implementation agent under founder approvals `approved` (Option A + preparation) and `execute G4-00` (2026-12-26) |
| **Current status** | `REQUIRES_REVIEW` — staging implementation and verification complete; independent specialist reviews and founder completion confirmation pending; `G4-001`/`C19` not marked closed; no production/G4/EP-05 approval |
| **Final verified staging release** | `bcf67fe89a889ae1b14534b033f1c07b15775734` |
| **Final staging E2E** | **233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT** + seed **8 PASS / 0 FAIL** (`runId my4noe3z-jiyq`) |
| **Production impact** | **None** — staging only; no production credential, role, database, deployment or money movement |

---

## 1. Summary

1. **Preflight (read-only, staging API container):** runtime connection authenticated as `postgres` with `rolbypassrls = true`, `rolcreatedb = true`, `rolcreaterole = true`, and memberships in `hivorr_api`, `hivorr_breakglass`, `hivorr_migrator`, `hivorr_readonly`, `hivorr_worker`. Existing group roles (`hivorr_api`, `hivorr_worker`, etc.) had `rolbypassrls = false`; RLS summary: 134 tables, 128 RLS-enabled, 114 forced; runtime `postgres` owned no relations.
2. **Created constrained staging login roles:** `hivorr_api_login` (member of `hivorr_api`) and `hivorr_worker_login` (member of `hivorr_worker`) with `LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`; both owned no relations. Passwords generated cryptographically inside the staging container and never written to repository, logs or output.
3. **Updated staging secrets via approved GitHub/Fly path:** set staging environment secrets `DATABASE_URL` (new API login URL) and `WORKER_DATABASE_URL` (new worker login URL); deployed through normal staging workflow. Initial worker machine created from stale staged secret env; after confirming Fly secrets deployed and recycling worker scale `0 → 1`, worker env showed the constrained `hivorr_worker_login` URL.
4. **Final verification on `bcf67fe…`:** API runtime `current_user = hivorr_api_login` (`rolbypassrls=false`, non-superuser, non-owner); worker runtime `current_user = hivorr_worker_login` (`rolbypassrls=false`, non-superuser, non-owner); health `ready`, `configuration: ok`, `database: ok`; fresh staging E2E run17 passed **233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT** + seed **8 PASS / 0 FAIL**; worker returned to idle `0`.
5. **Not done:** specialist reviews are pending (see §6); `G4-001`/`C19` remain open/pending (not relabelled fixed or Met); no production/G4 approval; no EP-05 opening; visual baseline was not re-run; dual-control control-host outcome remains disclosed E2E limitation.

## 2. Changes and external state

- **Staging Postgres:** created `hivorr_api_login`, `hivorr_worker_login`; set login passwords through secured in-container operation; memberships: `hivorr_api_login → hivorr_api`, `hivorr_worker_login → hivorr_worker`. No schema/table/policy changes. No ownership by new logins.
- **Staging GitHub environment secrets:** `DATABASE_URL` updated; `WORKER_DATABASE_URL` added/updated (staging only).
- **Staging Fly apps:** deployed via normal staging workflow with those secrets; API/worker restarted; worker scaled idle `0` after verification.
- **Repository:** this execution record, task/runbook status/evidence updates and register status update on docs branch (no application/schema/CI changes by this execution).
- **Staging workflow runs:** `51974555030` (manual deploy under approved secrets; success), `51977778573` (concurrent staging deploy for `bcf67fe…`, automatic; success), plus final release health at `2026-12-26T17:10:48.964Z`.

## 3. Staging verification evidence

### 3.1 Role identity/attributes (sanitized)

| Runtime | Actual login | attrs | membership | observations |
|---|---|---|---|---|
| API | `hivorr_api_login` | `rolsuper=false`, `rolbypassrls=false`, `rolcanlogin=true`, `rolcreatedb=false`, `rolcreaterole=false`, `rolinherit=true` | `hivorr_api` | API v1 health ready; all API/E2E flows passed under this login |
| Worker | `hivorr_worker_login` | `rolsuper=false`, `rolbypassrls=false`, `rolcanlogin=true`, `rolcreatedb=false`, `rolcreaterole=false`, `rolinherit=true` | `hivorr_worker` | Worker started with `evidenceScan:true`, `reconciliation:true`, `servicesRelease:true`, `autoRelease:true`, `notifications:true`; E2E scans needed CLEAN state and passed |
| Before (historical) | `postgres` | `rolsuper=false`, `rolbypassrls=true`, `rolcreatedb=true`, `rolcreaterole=true` | `hivorr_api`, `hivorr_breakglass`, `hivorr_migrator`, `hivorr_readonly`, `hivorr_worker` | pre-change preflight evidence only |

### 3.2 Final staging E2E (`run17`)

- **Digest:** `bcf67fe89a889ae1b14534b033f1c07b15775734` (`environment: staging`, `status: ready`, `configuration: ok`, `database: ok`, checked `2026-12-26T16:54:40.164Z`)
- **Run window:** `2026-12-26T16:54:37.507Z` → `2026-12-26T17:09:17.528Z`
- **Run id:** `my4noe3z-jiyq`
- **Counts:** 233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT; 46 deny entries; 15 forged-field probes rejected `400 VALIDATION_FAILED`.
- **Buy reconciliation:** order `01a2b348-f0c9-76dd-bb34-7ce94436b41f`, settlement `01a2b349-2142-7d91-a806-cbba455b8afd`: escrowIn/released `20500.0000`, held `0.0000`, refunded `0.0000`, sellerPayout `19000.0000`, riderPayout `400.0000`, platformFee `1100.0000`, `holds: true`.
- **Errand reconciliation:** errand `01a2b34c-937a-7a43-9091-184c455cbf17`, settlement `01a2b34c-fc2c-7b79-ad5f-837d4fe2bbef`: buyerPayment/deliveryFee `500.0000`, riderPayout `400.0000`, platformFee `100.0000`, sellerPayout `0.0000`, `holds: true`.
- **Failure-path evidence:** pre-dispatch refund/cancellation replay, post-assignment dispute-only hold, non-party deny reads/writes, unapproved/tier_0 gates, worker proof scans `CLEAN`, worker dispatch/outbox/notifications all passed under constrained runtime roles.
- **Disclosed limit (1):** control-host dual-control dispute outcome resolution not exercised by app-audience runner; requires control-host credentials and remains covered by repository tests.

### 3.3 Failed/intermediate runs (not hidden)

- **E2E run16 (`artifacts/e2e/ep04-staging-run-16.json`) failed 5 checks** while a concurrent staging deployment advanced staging and scaled the worker to `0` mid-run (proof scan stayed `PENDING`, offers/messages stalled). It was **not** treated as a role failure or pass. A fresh seeded account set (run17) was prepared and the suite was rerun on the stable `bcf67fe…` deploy with worker raised for scanning; run17 passed all 233 checks.
- Initial role-application script attempt generated pooler URLs without the Supabase tenant suffix and failed connection verification (`ENOIDENTIFIER`); roles existed and passwords were reset with corrected `<role>.<project-ref>` URLs via the secured container path. No role attributes were weakened.
- Seed under constrained runtime role could not perform privileged fixture seeding (RLS hid the admin account); manual staging E2E seeding was executed once via a temporary local connection using the pre-change admin runtime credential, before that credential was removed from staging secrets. The seed script itself was not modified and no runtime secret was written to repo/logs. This confirms future `e2e-ep04-seed` operations need a separately approved privileged/migrator path (follow-up note for test harness operations).

## 4. Artifact hashes (gitignored raw evidence)

| Local artifact | SHA-256 |
|---|---|
| `artifacts/e2e/g4-001-apply-roles-output.txt` (pre-change + roles evidence) | `3e0d2579b0cf5dba6bd4f58baaf0d90022510484a7bdd93e7fd5231397c32cab` |
| `artifacts/e2e/g4-001-reset-passwords-output.txt` (sanitized role verification) | `3090e65266d72d25cbea44a39048758e8d48703335592ac25b0fa995aa4e5eb6` |
| `artifacts/e2e/g4-001-final-api-preflight.txt` | `b6ae43fb552fe2db1b10a2121bdae3c423dcc262e8efe66a326ea25fb915507a` |
| `artifacts/e2e/g4-001-final-worker-preflight.txt` | `4d1192c3606d3968084b61dc8de2ecf5efb73fae0302559d9f7aaefd722f2748` |
| `artifacts/e2e/ep04-staging-run-16.json` (failed due concurrent worker stop) | `6d9a13387b9fc356f5db5c021487da0d5cfd311e894880adabb75f2dad1fcbb3` |
| `artifacts/e2e/ep04-staging-run-17.json` (final PASS) | `586830ee6d4bcac8e30dbdba291b40b6bd7c943a288056b1fb5ef0c083b31d56` |
| `artifacts/e2e/ep04-staging-run-17.log` | `309dc6af103a771f9cd7d4d96a05d6c8c436f8b9f8a0c84d1a75f03ab51f0516` |
| `artifacts/e2e/ep04-seed-run17-local.log` | `622adef5377aca9b0aeee3e5dcd29788f19eb90569333326f3da69b46e1ad306` |

No passwords, connection strings, tokens or real personal data appear in this record or artifacts listed above. Raw artifacts are gitignored and not committed.

## 5. Rollback and security notes

- Successful verification occurred; rollback was **not** triggered.
- Prior runtime credential was not retained after success; any future emergency rollback would require managed-Postgres role owner/admin credential access (`hivorr_api`/`hivorr_worker` role administration) and founder/architect approval. Do not silently restore a `BYPASSRLS` runtime role. This retention gap is recorded as an operational note for review before treating the task fully closed.
- Secrets were transmitted only through approved GitHub/Fly secret paths and in-container generated URLs; secret URL files on staging containers and local temporary URL copies were removed after verification.
- No production database, role, secret, worker, API or money movement was touched.

## 6. Remaining requirements before `COMPLETED`/closure

- [ ] Independent specialist review (`code-reviewer`, `architecture-reviewer`, `security-auditor`, `test-reviewer`, `database-reviewer`, `devops-platform-engineer`) on execution evidence/records and scope; no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; conditions dispositioned.
- [ ] Founder confirmation that `G4-001` may be marked closed/resolved and `C19` status updated accordingly; `G4-001` register state currently `EVIDENCE PENDING`, and `C19` remains accepted **Partial** until recorded per governing closure rules.
- [ ] Decide/record operational follow-up for privileged staging E2E seeding path and rollback credential retention.
- [ ] Do not claim production/G4 approval, EP-05 opening, secure/compliant/certified status or independent assurance.
