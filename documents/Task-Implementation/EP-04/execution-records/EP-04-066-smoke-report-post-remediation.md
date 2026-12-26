# EP-04-066 — Post-remediation controlled read-only smoke-test report

| Field | Value |
|---|---|
| **Task ID** | `EP-04-066` — DevOps Platform Engineer specialist agent |
| **Session ID** | `ses_d520bf27cffeH2hoVKWblky2Ms` |
| **Date** | 2026-12-25 |
| **Agent revision** | `.opencode/agents/devops-platform-engineer.md` — length 17428, modified 17:06:09, SHA-256 `779F420B09BAF6DDFF314AFF3CEEC6F13C260BCB93420C63D8E16B7C8038E160` |
| **Mode** | Static read-only inspection only; no edit, shell, browser, deployment, DNS/Cloudflare, infrastructure or secret-access operations |
| **Tool calls** | 73 total — 52 `read`, 18 `grep`, 3 `glob`; all completed (metadata in `EP-04-066-smoke-tool-calls-post-remediation.txt`) |
| **Scope** | `documents/Engineering-Execution/SECRET_MANAGEMENT.md`, `.github/workflows/deploy-staging.yml`, `scripts/cloudflare-access-policy.ps1` |
| **Concurrent external drift note** | During/after this smoke test, unrelated concurrent `EP-04-053` work modified `documents/Engineering-Execution/SECRET_MANAGEMENT.md` (timestamp 17:09:41, current hash `7631A2D7B766C576754C43987DB83D51012B17DFEE14AA3434477DE072E4ED43`) and `.github/workflows/deploy-fly-staging.yml` (timestamp 17:09:20); the specialist observed the supporting workflow change mid-review and re-read the later snapshot. Those changes were not made by EP-04-066 and are preserved without attribution. `deploy-staging.yml` (`04EC4957…253DD`) and `cloudflare-access-policy.ps1` (`29E21666…D6399`) remained unchanged. |
| **Citation snapshot annotation (post-smoke, TR-066-02)** | The report body below is preserved verbatim from the session; its `SECRET_MANAGEMENT.md` line citations reflect the pre-17:09:41 snapshot it read (when the claim cited as lines 78–80 and inventory cited as lines 33–41 were current). In the later concurrently edited file the `verify:backend-target` claim is at lines 81–83 and the inventory table at lines 34–42; the report's "primary scope files were unchanged on re-read" sentence applies only to its re-read moment before the external edit. `deploy-fly-staging.yml` citations match the later snapshot the specialist re-read. F-01/F-02 substantive conclusions remain valid on the current file. |

## Assignment request (verbatim)

```text
Controlled read-only smoke-test assignment — Task ID `EP-04-066` (post-remediation verification on the revised agent configuration).

This is a verification smoke test of the registered `devops-platform-engineer` specialist on its revised configuration. Perform a STATIC, read-only review using file-read/search tools only. Do NOT edit or create any file. Do NOT run shell commands (shell is approval-gated and none is authorised for this smoke test). Do not access production systems, Cloudflare, DNS, secrets or credentials; do not request unnecessary privileges; do not perform any active infrastructure operation or deployment.

Scope files:
- `documents/Engineering-Execution/SECRET_MANAGEMENT.md` (secrets management/rotation/configuration governance)
- `.github/workflows/deploy-staging.yml` (GitHub Actions staging deployment workflow)
- `scripts/cloudflare-access-policy.ps1` (Cloudflare Access policy setup script)

Objective: Independently assess the reviewed staging deployment and infrastructure/security configuration for DevOps, platform engineering and reliability concerns: environment isolation, secrets/credential handling, Cloudflare Zero Trust/Access controls, DNS/domain/security boundaries, CI/CD release approval/least privilege/rollback/traceability, production safeguards, monitoring/logging/backup/operational readiness documented or absent, and distinctions between implemented and planned infrastructure. Identify confirmed defects, potential risks or reliability/security recommendations within this scope with exact file/line evidence. It is acceptable to report no blockers if none exist; do not invent findings.

Your response must demonstrate the structured DevOps Platform Engineer report format required by your configuration, including explicit review scope and overall risk level: Task ID, interview/review scope and risk level, objectives, infrastructure/configuration examined, requirements/invariants assessed, architecture/operational observations, findings (with IDs, classification, file/line evidence, reliability/security implications, operational impact, failure/exploitation scenario, recommended remediation, verification requirements/procedure, confidence/verification status), false positives, implemented-vs-planned distinctions, outstanding uncertainties/limitations, and exactly one scoped verdict (`PASS`, `PASS WITH CONDITIONS` or `FAIL`). State explicitly that verification is static inspection only and no commands, deployments, infrastructure operations or secret access occurred.
```

## Specialist response (verbatim)

# DevOps Platform Engineer — Independent Review Report

## 1. Task, revision and review scope

- **Task ID:** `EP-04-066` — post-remediation verification smoke test of the revised `devops-platform-engineer` specialist configuration.
- **Reviewed scope files:**
  - `documents/Engineering-Execution/SECRET_MANAGEMENT.md`
  - `.github/workflows/deploy-staging.yml`
  - `scripts/cloudflare-access-policy.ps1`
- **Revision/snapshot:** Working-tree snapshot read on 2026-12-25. No commit SHA or diff was independently established because Git/shell inspection was not authorised for this smoke test.
- **Risk level of reviewed scope:** **HIGH** — the review covers live/planned staging deployment, secrets/rotation governance, release approval and Cloudflare Access controls for privileged operational hosts, with production-adjacent boundaries.
- **Supporting repository evidence inspected read-only (context only):**
  - Workflows: `.github/workflows/deploy-fly-staging.yml`, `deploy-production.yml`, `ci.yml`, `branch-guard.yml`
  - Config/topology: `config/configuration-contract.json`, `config/environments.json`, `config/backend-projects.json`, `.env.example`, `.gitignore`, `package.json`
  - Scripts: `scripts/verify-backend-target.mjs`, `scripts/lib/backend-target-policy.mjs`, `scripts/apply-migrations.mjs`, `scripts/verify-pr-merge.mjs`, `scripts/release-manifest.mjs`, `scripts/verify-release-manifest.mjs`, `scripts/release-issue-body.mjs`, `scripts/smoke-staging.mjs`, `scripts/verify-staging-hosts.mjs`, `scripts/cloudflare-dns-setup.ps1`, `scripts/cloudflare-access-onetimepin.ps1`, `scripts/check-configuration-contract.mjs`, `scripts/lib/configuration-contract.mjs`
  - Documents: `documents/Engineering-Execution/STAGING_PROVISIONING.md`, `RELEASE_PIPELINE.md`, `BACKEND_ENVIRONMENT_SETUP.md`, `BRANCH_PROTECTION.md`, `evidence/staging-topology/2026-11-10.md`, `Control-Portal/PRODUCTION-READINESS.md`, `Control-Portal/PRODUCTION-RELEASES.md` (relevant excerpts), `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` (relevant sections), `documents/Context/ARCHITECTURE.md` (host/environment references), `.opencode/agents/devops-platform-engineer.md`
  - Existing `EP-04-066` task document and execution record were read for context only. Conclusions below were re-derived independently from repository files.

**Verification statement — static inspection only.** This review used file-read, grep and glob tools only. **No shell command was executed; no file was edited, created, renamed or deleted; no workflow was triggered; no deployment, infrastructure, DNS, Cloudflare/Zero Trust, Fly.io or Supabase operation occurred; no secret, credential, token or production data was accessed; no browser session was opened; no tests or validation commands were run.** All statements about repository behaviour are derived from static file content. Live provider state and GitHub settings were not accessed.

**Mid-review observation:** supporting file `.github/workflows/deploy-fly-staging.yml` changed during this review (a `LOGISTICS_POD_CONFIRMATION_KEY_ID` validation/injection was added; line numbering shifted). The primary scope files were unchanged on re-read. Findings involving that supporting workflow use the later snapshot read at the time of this report and should be re-checked if the file changes again.

---

## 2. Review objectives and requirements assessed

Assess the staging deployment, secret-management and Cloudflare Access configuration for DevOps, platform engineering and reliability concerns, and distinguish confirmed defects from risks, recommendations, false positives and planned/unverified controls.

**Governing requirements and invariants assessed:**

- **Environment and deployment isolation:** `DEP-01`, `DEP-02`, `DEP-04`, `DEP-09`, `DEP-37` (standards §9.1–§9.3); `ARCHITECTURE.md` §11.2.1; `SECRET_MANAGEMENT.md` guarantees.
- **Secrets and rotation:** `DAT-22`–`DAT-25`, `API-33`–`API-36`, `SEC-52`, `SEC-55`, `SEC-56`; configuration contract and `SECRET_MANAGEMENT.md` §1–§7.
- **Cloudflare Access, DNS and privileged hosts:** `DEP-12`, `DEP-36`; `STAGING_PROVISIONING.md` §5.4–§5.6; recorded eight-host topology in `config/environments.json`.
- **Release integrity and production safeguards:** `DEP-13`–`DEP-17`, `DEP-23`–`DEP-27`; `RELEASE_PIPELINE.md`; build-once manifest/artifact/digest flow; founder approval gates.
- **Operational readiness:** `OPS-01`–`OPS-02`, `DEP-27`, `DAT-38`–`DAT-42`; monitoring, alerting, backup/PITR, restore drills and post-deploy observation.
- **Change control under current hosting plan:** `BRANCH_PROTECTION.md` limitations under GitHub Free.
- **Task acceptance criteria:** static-only verification, no file/infrastructure/secret change, evidence-backed findings with exact references, implemented-vs-planned distinction, one scoped verdict.

---

## 3. Architecture and operational observations

### Implemented controls evidenced statically

- **Explicit staging topology:** four flattened staging hosts (`staging`, `control-staging`, `staff-staging`, `partner-staging`) are recorded in `config/environments.json` lines 5–46 and match `scripts/cloudflare-access-policy.ps1` lines 14–18, `scripts/cloudflare-dns-setup.ps1` lines 35–40 and `STAGING_PROVISIONING.md` lines 81–96. The 2026-11-10 topology evidence records valid TLS and Access challenges on the three privileged hosts (`evidence/staging-topology/2026-11-10.md` lines 13–36).
- **Staging build/release mechanics:** `deploy-staging.yml` implements a merged-PR check (lines 17–31), SHA-pinned official actions, frozen install, build-once, manifest generation and verification (lines 58–74), digest recording, 90-day artifact retention, staging backend-target verification in the build job (lines 107–124), release-candidate issue creation with SHA-based deduplication (lines 136–186), and conditional Pages deployment with per-project retries and manifest re-verification (lines 188–264).
- **Least-privilege workflow permissions and concurrency:** top-level permissions are read-only (`deploy-staging.yml` lines 8–10); `release-request` adds only `issues: write` (lines 147–149); job timeouts exist; deployment concurrency does not cancel in-progress deploys.
- **Production promotion controls (context):** `deploy-production.yml` is manual, founder-actor/confirmation gated, verifies release-candidate approval and main-change approval, verifies ancestry, downloads and verifies the staging artifact and digest, checks staging API release identity, deploy-target checks and production readiness; production deploy credentials are app-scoped (`FLY_API_TOKEN_API`). See lines 25–292, 305–407.
- **Secret governance intent:** `SECRET_MANAGEMENT.md` records the 10 November 2026 founder ruling that Doppler is not adopted, with GitHub environment secrets and Fly secrets as staging/production providers, explicit guarantees and compensating controls (lines 3–27). No secret values appear in the reviewed scope files; `.env*` is ignored except `.env.example` (`.gitignore` lines 19–25).
- **Cloudflare Access script token hygiene:** the script reads the API token through a hidden secure prompt and clears it in `finally` (`cloudflare-access-policy.ps1` lines 3–11, 41–46, 106–109). The partner “deny everyone” policy is an intentional fail-closed state while partner identities do not exist (`STAGING_PROVISIONING.md` lines 180–185).

### Planned, open or unverified

- Secret-provider ruling remains open as `F-04`; standards §16 #8 still records Doppler and needs formal revision (`SECRET_MANAGEMENT.md` lines 11–27; standards lines 2697).
- Production hosts, production DNS/Access/Pages rollout, production R2/Native backup tier/PITR and restore drills remain open or unconfigured per standards and readiness records (`DAT-42` lines 1295–1296; `PRODUCTION-READINESS.md` lines 33, 74, 88, 91).
- Monitoring/alerting tooling remains open (`standards` lines 2036–2054); staging historical limitations (database CA verification, stale image, readiness) are documented in `STAGING_PROVISIONING.md` lines 47–49 and topology evidence lines 40–49.
- Live Cloudflare Access policies, IdPs, MFA enforcement, GitHub environment settings and secret values were not observable statically.

---

## 4. Findings

### F-01 — HIGH (confirmed defect; acceptance-blocking missing mandatory fail-closed control on the actual staging backend deployment path)

- **Affected:** `documents/Engineering-Execution/SECRET_MANAGEMENT.md` lines 78–80; `.github/workflows/deploy-staging.yml` lines 107–124 and 126–134; supporting `.github/workflows/deploy-fly-staging.yml` lines 58–160; `scripts/apply-migrations.mjs` lines 30–51 and 107–173.
- **Evidence:** `SECRET_MANAGEMENT.md` claims the deployment workflow runs `pnpm verify:backend-target` before reading `DATABASE_URL`, so a staging job cannot silently deploy a production connection string. `deploy-staging.yml` line 113 states the gate “checks the database target it is about to migrate, always”. However, `deploy-staging.yml` only builds/manifests and deploys Cloudflare Pages; it does not migrate. The actual Fly staging workflow, `deploy-fly-staging.yml`, reads `MIGRATOR_DATABASE_URL` (lines 144, 154, 159), runs migration plan/apply/verification (lines 142–160), and stages/injects runtime secrets including `DATABASE_URL` (lines 60, 165, 180–219) **without calling `verify-backend-target.mjs`** and without setting `HIVORR_ENV`, `BACKEND_ENVIRONMENT` or `SUPABASE_PROJECT_REF` for preflight validation. `apply-migrations.mjs` validates only that the URL is a `postgres://` URI and connects; it performs no project-reference or environment check. A workflow search confirms `verify-backend-target` is called only in `deploy-staging.yml`, `deploy-production.yml`, `migrate-production.yml` and `diagnose-backend-target.yml`, not in the Fly staging deploy workflow. `BACKEND_ENVIRONMENT_SETUP.md` line 170 explicitly still lists “Wire `pnpm verify:backend-target` into the Fly.io deploy job when it exists” as required.
- **Reliability/security implications:** Violates `DEP-37` fail-closed deployment isolation on the workflow that actually mutates the staging database and injects runtime credentials. Runtime boot validation of `DATABASE_URL` against `SUPABASE_PROJECT_REF` does not protect the migration path, which runs first using a separate migration credential.
- **Operational impact / concrete failure scenario:** A staging GitHub environment secret (`MIGRATOR_DATABASE_URL` or `DATABASE_URL`) is accidentally populated with a production or other-project connection string. A merged push to `staging` triggers `deploy-fly-staging.yml`; the preflight checks only presence and key format, then migrations are planned and applied against the production Supabase project without the production migration approval workflow. Schema changes or data damage occur before runtime boot validation could refuse the application start.
- **Recommended remediation:** Call `verify-backend-target.mjs` before any migration or Fly secret staging in `deploy-fly-staging.yml` (and any future backend deploy), supplying `HIVORR_ENV=staging`, `BACKEND_ENVIRONMENT=staging`, declared staging project reference and validating both `MIGRATOR_DATABASE_URL` and `DATABASE_URL` against `config/backend-projects.json`; fail closed when required public variables are missing. Remove or correct the inaccurate claims in `SECRET_MANAGEMENT.md` and `deploy-staging.yml`. Add a seeded-failure CI test proving the Fly staging workflow refuses a production or mismatched URL.
- **Verification procedure:** Static inspection of updated workflow ordering/environment and regression test; safe local/seeded-failure test against the policy script; no production or network call required.
- **Confidence/verification status:** High confidence; **confirmed** by static inspection. External advisory: none applicable (configuration defect, not a version-specific vulnerability). Pre-existing baseline gap, not a regression introduced by the reviewed agent-configuration change.

### F-02 — MEDIUM (confirmed governance/operational gap — secret inventory, rotation and deployment-injection coverage are incomplete and partly inaccurate)

- **Affected:** `SECRET_MANAGEMENT.md` lines 19–24, 33–41, 95–172; `config/configuration-contract.json` lines 67–85, 200–204, 298–344, 354–366, 438–449, 578–583; `.github/workflows/deploy-staging.yml` lines 223–242; supporting `deploy-fly-staging.yml` and `deploy-production.yml`.
- **Evidence:** The inventory/rotation sections omit active or declared secrets including `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` (contract lines 438–449; `deploy-fly-staging.yml` current lines 66–69, 173–176, 194–211), `MIGRATOR_DATABASE_URL` (contract lines 578–583; staging workflow lines 144/154/159), `CLOUDFLARE_API_TOKEN` (`deploy-staging.yml` lines 225/241; `STAGING_PROVISIONING.md` line 28; absent from the contract), `FLY_API_TOKEN_API` (`deploy-production.yml` lines 328/356/375; absent from the contract), `PAYOUT_ENCRYPTION_KEY`/`PAYOUT_FINGERPRINT_KEY` rotation procedures (contract lines 67–85; the document lists them at line 35 but provides no rotation section), `PAYSTACK_SECRET_KEY_TEST`/`_LIVE` rotation procedures (line 37 and lines 65–72; contract lines 354–366), `SENTRY_DSN`/VFD secret keys (contract lines 200–204, 298–344), and `E2E_EMAIL`/`E2E_PASSWORD` (`deploy-production.yml` lines 180–181; absent from the contract). Rotation sections `§4.1`/`§4.2`/`§4.6` state the deployment workflow injects a changed secret (lines 107, 119, 153), but `deploy-production.yml` only sets `RELEASE_SHA` (lines 353–370, 386–387); staging Fly injection covers a subset and omits secrets such as `EDGE_SHARED_SECRET`, `MAPBOX_ACCESS_TOKEN`, `PAYSTACK_*` and `SENTRY_DSN` (current `deploy-fly-staging.yml` lines 162–219). `config:check` validates the contract, `.env.example`, topology and client source only, not secret names referenced by workflows (`check-configuration-contract.mjs` lines 51–70; `lib/configuration-contract.mjs` lines 147–172).
- **Reliability/security implications:** Violates `DAT-25` (every secret has a named owner and rotation interval) and the document’s own “one declared key set”/“rotation is a documented, repeatable procedure” guarantees. Missing rotation and injection procedures for financial keys (`PAYOUT_*`, Paystack) are especially material; production rotation instructions would not update Fly secrets if followed literally.
- **Operational impact / concrete failure scenario:** During exposure or scheduled rotation, an operator follows `SECRET_MANAGEMENT.md` §4.1/§4.2 for production: sets the new GitHub environment secret, runs `deploy-production.yml`, then revokes the old credential. The production Fly app still holds the old secret because the workflow only sets `RELEASE_SHA`; revoking the old credential causes production authentication failure/outage, or for `MFA_ENCRYPTION_KEY` leads to an ineffective rotation and re-enrolment confusion. Missing R2/Cloudflare/migrator rotation procedures leave no rehearsed recovery path during a credential compromise.
- **Recommended remediation:** Reconcile `SECRET_MANAGEMENT.md`, the configuration contract and every workflow secret reference; add owner, rotation interval and procedure for each secret, including payout/Paystack keys and production injection mechanics. Either implement production runtime-secret injection or explicitly document manual Fly updates in the rotation runbook. Extend `config:check` or add a static CI test that workflow `secrets.*` names are declared in the contract. Coordinate payout/Paystack key rotation semantics with financial-systems-reviewer and database-reviewer.
- **Verification procedure:** Static cross-check of workflow secret names against contract/inventory; run `pnpm config:check` and contract tests in CI after correction; no live secret access required.
- **Confidence/verification status:** High confidence; **confirmed** static documentation/control gap. External advisory: none applicable. Pre-existing.

### F-03 — MEDIUM (confirmed missing preventive control — Paystack key/mode environment binding not guarded)

- **Affected:** `SECRET_MANAGEMENT.md` lines 65–72; supporting `.github/workflows/deploy-fly-staging.yml` lines 58–134; `config/configuration-contract.json` lines 354–366.
- **Evidence:** The document itself states that setting `PAYSTACK_SECRET_KEY_TEST` on production or `PAYSTACK_SECRET_KEY_LIVE` on staging is forbidden “even though no code prevents it”, and that a live key in staging could move real money while a test key in production would create test DVAs for real users. The staging deploy preflight validates required keys and formats but does not inspect Paystack key names or the active provider mode (`deploy-fly-staging.yml` lines 58–134). No workflow or runtime check binds key type to environment or to `platform.payment_provider_setting`. The document records staging currently has `_TEST` on API/worker and `_LIVE` is set nowhere, so current exposure is stated as fail-closed, not verified live.
- **Reliability/security implications:** A copy/paste or environment-secret mistake could enable real-money financial operations in staging or invalid test virtual accounts in production. Current state is latent, not confirmed exposed.
- **Operational impact / concrete failure scenario:** An operator accidentally sets `PAYSTACK_SECRET_KEY_LIVE` on staging or copies `_TEST` to production; if the active provider mode is switched, staging can move actual funds or production can issue test accounts to real users without a deploy-time refusal.
- **Recommended remediation:** Add a deploy/workflow preflight and safe runtime configuration validation that rejects `PAYSTACK_SECRET_KEY_LIVE` when environment is staging, rejects `_TEST` in production, and verifies the active payment-provider setting is consistent with the key present before staging secrets on Fly. Add seeded-failure tests. Document Paystack key rotation in `SECRET_MANAGEMENT.md`.
- **Verification procedure:** Static inspection of guard and tests; run guard against simulated environment combinations; no real provider call needed.
- **Confidence/verification status:** High confidence for documented absence of preventive control; live provider mode/key state unverified. **Confirmed (static)**. External advisory: none applicable.

### F-04 — MEDIUM (confirmed defect — Access-policy script can report success while a privileged staging host is unprotected)

- **Affected:** `scripts/cloudflare-access-policy.ps1` lines 52–57, 82–87, 98–99, 101–111.
- **Evidence:** If no Access application matches a host, the script prints a yellow “no Access application found” message and `continue`s (lines 54–57), then unconditionally prints the success summary “Done. Control allows …; staff allows …; partner is closed.” (lines 98–99). There is no post-write read-back verifying the policy matches the intended allow/deny rule. The catch block prints the error but does not set a non-zero exit code (lines 101–105), and the script ends with interactive `Read-Host` (line 111). Policy replacement deletes every existing policy on the app (lines 83–85) before posting the new one (line 87) without confirmation, dry-run, backup or atomic update.
- **Reliability/security implications:** A missing Access application for `control-staging`, `staff-staging` or `partner-staging` may leave the host without the documented edge control (`DEP-36`) while the operator believes the script completed. Non-atomic replacement can leave an app with no policies or partially modified state, and automation cannot detect failure from exit status.
- **Operational impact / exploitation scenario:** A privileged staging hostname is created or its Access application is accidentally removed. Operator runs the script; the host is skipped, the script prints “Done” and the operator does not inspect Cloudflare. The host remains reachable without an Access challenge. Application authentication remains as defence-in-depth, but the documented edge control is absent and repository CI does not run the manual topology probe (`scripts/verify-staging-hosts.mjs` lines 10–11).
- **Recommended remediation:** Make the script fail closed and exit non-zero on any missing expected app, API error or read-back mismatch; require/create each Access application explicitly; verify policy state after write; use create/update-then-remove-old ordering or API-safe replacement; add `-WhatIf`/confirmation and per-host verified status output.
- **Verification procedure:** Static review of revised script; mocked/seeded failure tests for missing app, delete failure and read-back mismatch; authorised read-only Cloudflare review or `pnpm verify:staging-hosts` after a separately authorised change. No mutation in this review.
- **Confidence/verification status:** High confidence; **confirmed** static defect. Live Access policy state unverified. External advisory: none applicable.

### F-05 — MEDIUM (confirmed policy-hygiene/identity risk — hardcoded personal identities, email-OTP-only edge, staff cannot be closed through the intended flow)

- **Affected:** `scripts/cloudflare-access-policy.ps1` lines 31–39, 62–80, 89–99; supporting `scripts/cloudflare-access-onetimepin.ps1` lines 40–47, 60–77.
- **Evidence:** Two personal email addresses are committed as prompt defaults and fallbacks (`cloudflare-access-policy.ps1` lines 31–39) and printed by the script; personal data is in source control. Because `$staffEmail` always receives a non-empty default, the `if ($isStaff -and $staffEmail)` branch (lines 62 and 91) cannot reach the deny-else path; staff Access is always allowlisted. Policy bodies set `require = @()` and `exclude = @()` with only an email include (lines 65–80), with no MFA/identity-provider/session-duration requirement. The companion script sets `allowed_idps` to the One-time PIN provider (lines 60–77), indicating email one-time-PIN at the edge rather than authenticator-based MFA (live configuration unverified).
- **Reliability/security implications:** Edge protection for privileged staging portals is tied to personal email accounts stored in the repository and can be bypassed by compromise of that mailbox; email OTP is single-factor at the edge. Staff access cannot be intentionally disabled via empty input through the default flow. Application-level TOTP/permission controls (`ARCHITECTURE.md` lines 1443–1445) remain defence-in-depth, limiting blast radius.
- **Operational impact / exploitation scenario:** An attacker compromises the allowlisted personal mailbox and obtains an email OTP, reaching the privileged host's sign-in surface and needing subsequent application credentials/TOTP. Alternatively, an operator intending to close staff access presses Enter at the prompt and unintentionally allowlists the hardcoded personal address.
- **Recommended remediation:** Remove personal addresses/PII from repository defaults; require explicit operator-entered or configuration-managed identities using approved official/IdP subjects; enforce an approved IdP/SSO with MFA at Access (or document and test compensating controls); permit an explicit “no identities” closed state for staff and partner; review session duration; record allowlist changes in the change log.
- **Verification procedure:** Static inspection and committed-identity scan; authorised read-only Cloudflare review of Access apps, IdP and policy requirements; re-run topology probe only. No live access performed here.
- **Confidence/verification status:** High confidence for committed defaults and policy body; **confirmed (static)**. Live IdP/MFA state **unverified** (medium confidence for live enforcement). External advisory: none applicable.

### F-06 — MEDIUM (confirmed verification/traceability gap — staging post-deploy check does not prove release identity, Access or complete rollout)

- **Affected:** `.github/workflows/deploy-staging.yml` lines 136–196, 239–274; supporting `scripts/verify-staging-hosts.mjs` lines 1–11; `scripts/smoke-staging.mjs` lines 64–151; `deploy-production.yml` lines 141–147, 258–269; `BRANCH_PROTECTION.md` lines 162–165, 252–270.
- **Evidence:** The only post-deploy check in `deploy-staging.yml` is `curl` against `https://staging.hivorr.com/` expecting HTTP 200 (lines 266–274). It does not verify the deployed Pages bundle corresponds to `github.sha`, does not check `control-staging`/`staff-staging`/`partner-staging` Pages deployments, does not verify Cloudflare Access challenges or security headers/noindex, and does not record Pages deployment identifiers. The release digest artifact is uploaded (lines 76–105) but not consumed by `deploy-pages`; only the manifest is re-verified (lines 215–221). `deploy-pages` is conditional on repository variable `CLOUDFLARE_PAGES_ENABLED == 'true'` (line 191); if unset it is skipped while `release-request` still creates the “Staging-verified release awaiting founder approval” issue (lines 136–186) and the run can be green. `release-request` and `deploy-pages` run in parallel, both needing only `build-staging-artifact` (lines 138, 190). `release-request` itself silently skips if `vars.FOUNDER_GITHUB_LOGIN` is empty (line 144). The richer topology probe `verify-staging-hosts.mjs` explicitly is not part of CI (lines 10–11), and `smoke-staging.mjs` (which checks all four hosts, Access challenges and security headers) is run only from the production workflow against staging (lines 141–147), not as the staging deploy gate. `deploy-staging.yml` verifies a merged PR but does not require CI success for the pushed commit; under GitHub Free, required checks are unavailable (`BRANCH_PROTECTION.md` lines 162–165, 238–270), so a privileged manual merge with failing CI can still trigger the staging deployment.
- **Reliability/security implications:** Staging can be recorded as “verified” while frontends are stale, partially deployed or missing, or while a regression in privileged-host Access protection/security headers goes undetected by the pipeline. Partial retry failure can leave some Pages projects updated and others not, with no automatic rollback. Production promotion performs its own staging smoke/Access checks and API SHA verification, which limits blast radius, but does not close the staging verification/traceability gap or prove Pages bundle identity.
- **Operational impact / concrete failure scenario:** A Cloudflare Access policy regression or a partial Pages deployment (for example, main deployed, control/staff/partner stale or failed) is followed by `deploy-staging.yml` reporting success and creating the release-candidate issue; reviewers trust the staging-verified label. Later, production promotion may fail on its own staging checks, delaying release or causing confusion, while staging remains in a mixed state.
- **Recommended remediation:** Run `smoke-staging.mjs`/`verify-staging-hosts` equivalent as a post-deploy step in `deploy-staging.yml`; verify all four hosts, Access challenge, security headers/noindex and deployed release identity; require `deploy-pages` success before creating the release-candidate issue (or make missing `CLOUDFLARE_PAGES_ENABLED` fail closed for a deployment gate); consume the release digest in the Pages job; record Pages deployment IDs; add rollback runbook/step; ensure CI success for the deployed SHA is a prerequisite.
- **Verification procedure:** Static review of workflow ordering and checks; seeded-failure test for wrong SHA/missing Access challenge with a safe probe; authorised read-only live probe after a separately approved deployment. No deployment performed here.
- **Confidence/verification status:** High confidence; **confirmed** static verification gap. External advisory: none applicable.

### F-07 — MEDIUM (evidence gap — monitoring, alerting, backup/DR and post-deploy observation not evidenced; documented open items)

- **Affected:** Reviewed deployment configuration and runbooks generally; `RELEASE_PIPELINE.md` line 171; `STAGING_PROVISIONING.md` lines 47–49; `SECRET_MANAGEMENT.md` lines 180–201; `Control-Portal/PRODUCTION-READINESS.md` lines 33, 74, 88, 91; standards `OPS-01`/`OPS-02` lines 2036–2054, `DEP-26`/`DEP-27` lines 1771–1776, `DAT-38`–`DAT-42` lines 1283–1296.
- **Evidence:** No monitoring/alerting configuration, backup configuration, restore-drill record, or 30-minute post-deploy error-rate/queue-depth watch appears in the reviewed deployment files. `RELEASE_PIPELINE.md` line 171 states there is no alerting on failed manifest verification and a human must act. `PRODUCTION-READINESS.md` records no restore drill (line 33), `SENTRY_DSN` unset/error sink not enabled (lines 74, 91). Standards record backup tier/PITR retention/destination undecided and “Nothing is configured” (`DAT-42`), RTO unset (`DEP-26`), monitoring tooling **[OPEN]** (`OPS-01`), and `DEP-27` requires a 30-minute observation period that is not implemented in the workflows. `SECRET_MANAGEMENT.md` verification covers health/log probes, not alerts. Staging historical readiness/TLS/stale-image limitations are documented (`STAGING_PROVISIONING.md` lines 47–49; topology evidence lines 40–49).
- **Reliability/security implications:** Failed deployments, degraded readiness, secret expiry, queue stoppage or backup loss may go unnoticed; violates `DEP-27` post-deploy verification expectation and `OPS-01` monitoring intent for environments above local. This is a repository evidence/readiness gap, not proof that no provider-side monitoring exists.
- **Operational impact / concrete failure scenario:** A staging or production worker queue stops or readiness degrades after a deploy; no alert reaches a human and the failure is discovered by a user or a later manual check. A database/object-store loss has no tested restore drill or configured independent backup destination, so recovery time and data loss bounds are unknown.
- **Recommended remediation:** Document and implement monitoring/alert owners, thresholds and runbooks for staging and production; add alerting on failed workflows/manifest verification and health/readiness; define backup/PITR/R2 versioning and quarterly restore drills; add a post-deploy observation procedure; close or explicitly track `F-49`, TLS CA, readiness and TEC-12/DPA items.
- **Verification procedure:** Review updated runbooks/configuration and authorised provider read-only checks; test alert channels with a safe synthetic event; record restore-drill evidence. No production-affecting test authorised here.
- **Confidence/verification status:** High confidence for absence in reviewed repository files; **confirmed (static evidence gap)**. Live provider monitoring/backup configuration **unverified**. External advisory: none applicable.

### F-08 — LOW (supply-chain/reproducibility hardening — unpinned Node and global wrangler install in Pages job)

- **Affected:** `.github/workflows/deploy-staging.yml` lines 198–221.
- **Evidence:** `deploy-pages` runs `actions/checkout` and `npm install --global wrangler@4.160.0` (lines 201–202); unlike the build job (lines 49–53), it does not install/pin Node 22. Global npm install is not locked by `pnpm-lock.yaml`/integrity metadata. Checkout default credential persistence remains enabled in jobs that do not require persisted Git auth. Official actions themselves are pinned by SHA with version comments (good).
- **Reliability/security implications:** Runner default Node changes can alter build/deploy behaviour; a compromised npm registry/package delivery path could execute during deployment; persisted Git credentials slightly broaden the blast radius in the workspace.
- **Operational impact / failure scenario:** A runner image update changes Node/global npm behaviour before a deploy; or a compromised `wrangler` dependency runs in a job with Cloudflare deployment credentials.
- **Recommended remediation:** Install/pin Node via `actions/setup-node` in `deploy-pages`; use a lockfile-pinned wrangler or verify package integrity; set `persist-credentials: false` where Git auth is not needed, using explicit tokens only where required.
- **Verification procedure:** Static workflow/diff inspection; CI metadata/version check. Low risk, non-blocking.
- **Confidence/verification status:** High confidence; **confirmed (static hardening recommendation)**. External advisory: none applicable.

### F-09 — LOW (reliability — split staging workflow concurrency groups allow API/Pages rollout skew)

- **Affected:** `.github/workflows/deploy-staging.yml` lines 12–14; supporting `.github/workflows/deploy-fly-staging.yml` lines 15–17.
- **Evidence:** Both workflows trigger on push to `staging`; `deploy-staging.yml` uses concurrency group `staging-${{ github.ref }}`, while `deploy-fly-staging.yml` uses `staging-fly`. Different groups mean the API rollout and Pages rollout for successive commits can interleave, and a failure in one pipeline can leave staging serving mixed releases.
- **Reliability/security implications:** Transient or persistent staging skew (stale frontend/new API or vice versa) can mislead staging verification and debugging; no shared staging serialization.
- **Operational impact / failure scenario:** Commit A's Pages deploy overlaps with commit B's API deploy, leaving staging mixing releases during verification; a reviewer observes unexpected behaviour and a production promotion check may fail or be delayed.
- **Recommended remediation:** Use one shared staging environment concurrency group or a single coordinated release workflow with explicit ordering and shared rollout status.
- **Verification procedure:** Static workflow inspection; no runtime test required. Low risk.
- **Confidence/verification status:** High confidence; **confirmed (static reliability recommendation)**. External advisory: none applicable.

### F-10 — LOW (documentation drift — implemented vs planned and approval status contradictions)

- **Affected:** `RELEASE_PIPELINE.md` lines 3–6, 160–171; `STAGING_PROVISIONING.md` lines 3–10, 37, 47–49, 64–65, 252; `SECRET_MANAGEMENT.md` lines 13–17; `config/environments.json` line 48; `Control-Portal/PRODUCTION-READINESS.md` lines 95–133; standards §16 #8 line 2697.
- **Evidence:** `RELEASE_PIPELINE.md` says no hosted staging or production environment exists yet and rollout stops at verified promotion, while `STAGING_PROVISIONING.md` records staging live/verified with Pages, DNS, Access and Fly deployments, and workflows implement those rollouts. `STAGING_PROVISIONING.md` line 37 says `TEC-12` is “Approved for staging,” while lines 64–65 say it is “not approved until the founder signs it.” Line 48 says `/api/v1/health/ready` returns 503 by design, while `smoke-staging.mjs` lines 76–84 treat any 503 as a failure and require `ready`. `STAGING_PROVISIONING.md` line 252 says “no workflow performs these steps yet” although staging workflows deploy. `config/environments.json` records production status `reserved` while `PRODUCTION-READINESS.md` §4a and `PRODUCTION-RELEASES.md` record production releases/apps running. `SECRET_MANAGEMENT.md` acknowledges standards §16 #8 still records Doppler although superseded.
- **Reliability/security implications:** Operators or reviewers relying on stale runbooks can misjudge which controls are implemented, skip prerequisites or make wrong rotation/rollback assumptions.
- **Operational impact / failure scenario:** During an incident, an operator relies on `RELEASE_PIPELINE.md` and assumes no hosted rollout exists, or relies on a stale readiness/status statement and misdiagnoses a 503 as expected.
- **Recommended remediation:** Update the release pipeline, staging provisioning, TEC-12 status, production environment status, readiness description and standards §16 #8 to a single current state; link evidence dates and commit/task references.
- **Verification procedure:** Documentation consistency check/review. Low risk.
- **Confidence/verification status:** High confidence; **confirmed (static documentation drift)**. External advisory: none applicable.

---

## 5. False positives and examined non-defects

- **Cloudflare account ID at `scripts/cloudflare-access-policy.ps1` line 13** is a public account identifier, not a credential; not treated as a secret exposure (centralising it would be a minor improvement only).
- **Token handling in the Access script** reads via hidden secure input, does not persist/log the token, and clears variables in `finally` (`cloudflare-access-policy.ps1` lines 3–11, 41–46, 106–109). No token leakage observed.
- **Staging hostnames and flattened scheme** in the Access script match `config/environments.json`, `cloudflare-dns-setup.ps1` and `STAGING_PROVISIONING.md`; no production hosts or wildcard DNS are created. The partner “deny everyone” policy is intentional fail-closed, not a defect (`STAGING_PROVISIONING.md` lines 180–185; `DEP-36` requires Access on control and staff).
- **`deploy-staging.yml` pinned actions, least-privilege top-level permissions, environment scoping, timeouts, non-cancelling deploy concurrency, build-once manifest and artifact digest flow** are implemented controls and were not treated as defects. `environment: staging` on the build job does not automatically expose environment secrets to arbitrary code; only explicitly mapped `DATABASE_URL` is exposed in the target-check step (lines 114–124).
- **Backend-target output printing host/role** in `verify-backend-target.mjs` lines 28–49 is deliberate non-secret diagnostic detail, not credential disclosure.
- **Production not having Access/DNS/monitoring configured in some records** is consistent with partial/reserved records and is recorded as planned/unverified limitation, not a confirmed current production exposure. Live provider state was not accessed.
- **No secret values were found** in the three scope files; committed personal email defaults are personal-data/policy-hygiene concerns (F-05), not credentials.
- **No external advisories or threat-intelligence sources were used or required** for these configuration findings; no package vulnerability scan or CVE assessment was performed.

---

## 6. Implemented vs planned/unknown distinction

| Area | Implemented (static evidence) | Planned / open / unverified |
|---|---|---|
| Staging topology & DNS/Pages | Four explicit flattened hosts, proxied CNAME script, recorded TLS/Access evidence 2026-11-10; staging Pages/Fly projects recorded | Live Pages project bindings, DNS state, WAF, headers/noindex and current TLS not probed |
| Staging build & manifest | `deploy-staging.yml` merged-PR gate, build-once, manifest/digest/artifacts, staging target check, release-candidate issue, conditional Pages rollout with manifest verification | Post-deploy release identity/Access/headers verification not implemented; Pages conditional silent skip; release-request parallel to Pages rollout |
| Staging backend deploy | `deploy-fly-staging.yml` migrations/build/deploy/smoke, active per records | Missing fail-closed `verify-backend-target` in actual Fly staging deploy/migration path (F-01); supporting workflow changed mid-review |
| Secrets management | Contract, `config:check` in CI, GitHub environment + Fly injection for subset, rotation docs for some keys, no Doppler decision | Provider ruling `F-04`; incomplete inventory/rotation/injection alignment (F-02); Paystack key/mode guard absent (F-03) |
| Cloudflare Access/DNS | Manual scripts and runbook for three staging hosts; topology evidence | Manual-only scripts; fail-open reporting/non-atomic policy replacement (F-04); personal-identity defaults/email OTP edge (F-05); production Access/DNS not provisioned |
| Production safeguards | Founder-gated manual workflow, ancestry/approval checks, staging smoke/E2E, digest/manifest verification, app-scoped credential, readiness smoke | Production provisioning status contradictory across records; backup/PITR/restore drill open; monitoring/alerting open; production runtime-secret rotation not injected by workflow |
| Reliability/operations | Job timeouts, deploy concurrency, retry logic in Pages deploy, health/smoke checks in production workflow | No evidenced monitoring/alerting/backup/DR/30-minute watch (F-07); split staging concurrency (F-09); document drift (F-10) |
| Change control | Local pre-push hook, branch guard, PR-merge verification, founder approval gates | GitHub Free lacks server-side branch protection, required status checks and environment reviewers (`BRANCH_PROTECTION.md` §6); staging deploy does not require CI success for the SHA (F-06) |

---

## 7. Outstanding uncertainties, limitations and untested areas

- **Static inspection only:** no shell commands, Git history/diff, file-hash comparison, test execution, workflow runs, deployment, infrastructure operations, provider APIs, DNS lookup, browser or secret access were performed. The actual commit/change scope and regression status could not be independently determined.
- **Mid-review file drift:** supporting `deploy-fly-staging.yml` changed during review; findings referencing it are bound to the later observed snapshot documented above. If further edits are in progress, re-verify against the final snapshot.
- **Live GitHub settings unverified:** environment secret/variable presence, environment protection/reviewer rules, branch protection, `CLOUDFLARE_PAGES_ENABLED`, `STAGING_DEPLOY_TARGET`, `FOUNDER_GITHUB_LOGIN`, `CLOUDFLARE_ACCOUNT_ID`, and whether secrets differ per environment.
- **Live Cloudflare state unverified:** account/zone ownership, Access applications/policies/identities/IdPs/MFA enforcement, session duration, Pages production-branch settings, DNS proxy/TLS/certificate, WAF, security headers/noindex, token permissions/scoping.
- **Live Fly/Supabase state unverified:** runtime environment/secrets list, machine health/readiness, `DATABASE_SSL_CA`, project network restrictions, roles/grants, actual secret rotation recency, production backup/PITR configuration.
- **Conflicting live-state records:** `config/environments.json` records production as `reserved`, while `PRODUCTION-READINESS.md`/`PRODUCTION-RELEASES.md` record production releases running; `STAGING_PROVISIONING.md` records staging live/verified while `RELEASE_PIPELINE.md` records no hosted environment. Current live state could not be resolved statically.
- **No live deployment logs, monitoring dashboards, alert channels or restore-drill evidence** were available; absence of repository configuration is not proof of absence in provider consoles.
- **Known baseline limitations:** GitHub Free branch-protection/environment-reviewer limitations (`BRANCH_PROTECTION.md` §6), `F-29` migrator role residual, `F-49` staging image/route freshness, `F-04` provider ruling, `TEC-12` approval contradiction, incomplete production backup/monitoring. These are pre-existing/baseline observations, not regressions introduced by the reviewed agent-configuration change.
- **External advisories:** none consulted; no affected-version or CVE assessment applies to these configuration findings.

---

## 8. Final scoped verdict

**FAIL** — scoped to task `EP-04-066` static review of the listed staging deployment, secret-management and Cloudflare Access configuration.

**Reason:** unresolved **HIGH** finding **F-01** — the mandatory fail-closed backend-target verification (`DEP-37`) is not enforced on the actual staging Fly deploy/migration path, despite claims in `SECRET_MANAGEMENT.md` and `deploy-staging.yml`. This creates a concrete path for a misconfigured staging secret to apply migrations to a production/other Supabase project before runtime validation can refuse startup. Under the governing protocol, an unresolved `HIGH` finding prevents `PASS` or `PASS WITH CONDITIONS` and cannot be founder-accepted.

**Non-blocking findings:** F-02 through F-07 are `MEDIUM` and require correction or explicit founder acceptance with documented rationale and residual risk; F-08 through F-10 are `LOW` and recorded for handling according to relevance. No `BLOCKING` or `CRITICAL` finding was assigned within this review.

This is independent review evidence only. It is not founder approval, not certification of the Hivorr system or production readiness, and not authorisation for any infrastructure, secrets, DNS, Cloudflare, deployment or production change. No file, infrastructure, secret, configuration or state was modified by this review.