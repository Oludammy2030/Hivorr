# EP-04-063 — Post-Closure Staging Verification

| Field | Value |
|---|---|
| **Task** | `EP-04-063` — G5 phase closure record (post-closure verification note) |
| **Phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Verification date** | 2026-12-26 |
| **Environment** | Deployed staging only (`https://staging.hivorr.com`), synthetic accounts and test-mode/synthetic provider data |
| **Staging release verified** | `1206c205deb8df478f70f2be6386681633badb63` (explicitly matched by `--expect-release-sha`) |
| **Relationship to G5** | G5 was signed on the earlier staging evidence at `1ef2cf92497ce12b170ced3daf060b93943cf8e6`. This note records post-closure verification of the later deployed staging release; it does **not** alter the signed G5 decision, tally, residual dispositions or EP-05 non-opening. |
| **Staging health at run** | live/ready `200`; `status: ready`, `environment: staging`, `configuration: ok`, `database: ok` |
| **Run window (UTC)** | `2026-12-26T15:09:40.202Z` → `2026-12-26T15:23:49.353Z` |
| **E2E run id** | `my4jxd4a-019q` |
| **Result** | **233 PASS, 0 FAIL, 3 NOTE, 1 disclosed LIMIT**; seed preparation **8 PASS / 0 FAIL** |
| **Production impact** | None: no production deployment, no production token, no real money movement and no production personal data |

---

## 1. Purpose and digest-drift precheck

After G5 closure, PR #351 merged the EP-04 commit into `staging` (`ee416f355663126ae1840ee5a4306149086a6ed3`) and the staging deployment workflow (`51962678410`) applied migrations and deployed API/worker successfully. Before the E2E suite completed, PR #353 merged an unrelated dashboard-positioning change, advancing staging to **`1206c205deb8df478f70f2be6386681633badb63`** (deployment workflow `51964717725` success).

A first E2E attempt bound to the superseded expected digest `ee416f355663126ae1840ee5a4306149086a6ed3` **failed closed at readiness with 1 FAIL** because `/api/v1/health/ready` reported release `1206c205deb8df478f70f2be6386681633badb63`; no product write occurred before the mismatch stop. The suite was rerun bound to the current deployed digest **`1206c205deb8df478f70f2be6386681633badb63`** and passed as recorded below.

- **PR #351 CI:** run `51962169362` — **success**, including the `database migrations` job with the `EP-04 commerce integration` step (`pnpm test:integration:ep04`).
- **Staging deploying merge `ee416f35…`:** staging CI `51962678396`, deployment `51962678410` — success.
- **Current staging merge `1206c205…`:** staging CI `51964717718`, deployment `51964717725`, deployment gate `51964717780`, branch guard `51964717733` — success.

## 2. Commands and provenance

Executed from `C:\Project\Hivorr` against deployed staging:

```powershell
# 1. Register fresh synthetic accounts (no real PII); strip password before upload
node scripts/e2e-ep04.mjs --base https://staging.hivorr.com --prepare --accounts artifacts/e2e/ep04-accounts-run14.json --out artifacts/e2e/ep04-prepare-run14.json

# 2. Seed staging-only synthetic lanes/payouts/taxonomy/fees/float/deny fixtures with fail-closed guard
flyctl ssh sftp put scripts/e2e-ep04-seed.mjs /app/e2e-ep04-seed-run14.mjs -a hivorr-staging-api
flyctl ssh sftp put artifacts/e2e/ep04-accounts-run14-input.json /app/ep04-accounts-run14.json -a hivorr-staging-api
flyctl ssh console -a hivorr-staging-api -C "node /app/e2e-ep04-seed-run14.mjs --confirm-staging --accounts /app/ep04-accounts-run14.json --out /app/ep04-accounts-run14-seeded.json"
flyctl ssh sftp get /app/ep04-accounts-run14-seeded.json artifacts/e2e/ep04-accounts-run14-seeded.json -a hivorr-staging-api

# 3. Worker started for proof-of-delivery scans; scanner confirmed listening on :3310
powershell -ExecutionPolicy Bypass -File scripts/staging-start.ps1

# 4. Digest-drift precheck (expected superseded ee416f35…): failed closed 4 PASS / 1 FAIL
node scripts/e2e-ep04.mjs --base https://staging.hivorr.com --expect-release-sha ee416f355663126ae1840ee5a4306149086a6ed3 --accounts artifacts/e2e/ep04-accounts-run14.json --out artifacts/e2e/ep04-staging-run-14.json

# 5. Full deployed-staging E2E bound to current release
node scripts/e2e-ep04.mjs --base https://staging.hivorr.com --expect-release-sha 1206c205deb8df478f70f2be6386681633badb63 --accounts artifacts/e2e/ep04-accounts-run14.json --out artifacts/e2e/ep04-staging-run-15.json

# 6. Return staging worker to idle and verify health
flyctl scale count 0 -a hivorr-staging-worker --yes
curl.exe -s https://staging.hivorr.com/api/v1/health/ready
```

Staging-only support operations and cleanup:

- Worker scaled to 1 only for proof-of-delivery scan processing during the test window; after the run the worker was scaled back to idle `0`. Final health at `2026-12-26T15:24:07.214Z`: `releaseSha 1206c205deb8df478f70f2be6386681633badb63`, `environment: staging`, `status: ready`, `configuration: ok`, `database: ok`.
- Seed input uploaded to the container contained no password; uploaded `/app/e2e-ep04-seed-run14.mjs` and `/app/ep04-accounts-run14*.json` files were removed after seeding. Final `/app` listing contained only `node_modules`, `packages`, `server`.
- Proof-of-delivery content was deterministic synthetic 1×1 PNG bytes through the signed upload URL; no personal/customer images were used. Staging used Paystack test mode and limited Mapbox test configuration; no production path or real money was touched.
- Raw local artifacts are gitignored under `artifacts/e2e/`; their counts/results are reproduced below so evidence does not depend on ignored local files:

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `artifacts/e2e/ep04-prepare-run14.log` | 1314 | `894ead6e6374a1e7e453011ab8fb401bedcff9093ec5d33710930ef578e9e1cd` |
| `artifacts/e2e/ep04-prepare-run14.json` | 335 | `b58c081cf150e94d6ad4201829cb27cae8899e5fc74358937cb7e7c38010abf8` |
| `artifacts/e2e/ep04-seed-run14.log` | 2686 | `bac70f84dfc1a70f133e5872a3c660e71875adf57997884211797d14dde632d9` |
| `artifacts/e2e/ep04-accounts-run14-seeded.json` | 4532 | `58ae59ae052f8ec512d11fea8ebc10eddee9b3a6c1a9d246cd4d008fdfb3ef70` |
| `artifacts/e2e/ep04-staging-run-14.json` | 773 | `58a142972a2237aa8ba4274793c600a4e4e3ef5e490a38bba1c6f7000690ec45` |
| `artifacts/e2e/ep04-staging-run-14.log` | 1680 | `387a85121ecbf3c58b617b6db460f1948dd75434cf10f0da90e9e087daa572a6` |
| `artifacts/e2e/ep04-staging-run-15.json` | 21683 | `3144e433c984ecdb87d0b161e35ff952fccae484a2dffd893ed2f4bfd0ce1fa1` |
| `artifacts/e2e/ep04-staging-run-15.log` | 32928 | `24195769501459960e7fe6ec46d7d2277bdb9aab44c363fdd8813eb86e1d8c26` |

## 3. Result and deployed evidence

```json
{
  "runId": "my4jxd4a-019q",
  "expectedReleaseSha": "1206c205deb8df478f70f2be6386681633badb63",
  "startedAt": "2026-12-26T15:09:40.202Z",
  "finishedAt": "2026-12-26T15:23:49.353Z",
  "digest": {
    "releaseSha": "1206c205deb8df478f70f2be6386681633badb63",
    "environment": "staging",
    "status": "ready",
    "configuration": "ok",
    "database": "ok",
    "checkedAt": "2026-12-26T15:09:41.854Z"
  },
  "pass": 233,
  "fail": 0,
  "note": 3,
  "limit": 1
}
```

- **Full Buy cycle passed:** discovery/cart/checkout quote → idempotent order placement → funding into held escrow → seller accept/ready/invoice → dispatch offer/accept → ordered delivery stops → proof-of-delivery upload + worker scan `CLEAN` → recipient confirmation code → delivery completion → buyer confirmation → split settlement → double-blind ratings → order messaging.
  - Order id `01a2b2e8-e216-786c-84b0-d4314abbb7fd`; settlement `01a2b2e9-115b-734c-88a3-6bd1403693c7`: escrowIn/released `20500.0000`, held `0.0000`, refunded `0.0000`, sellerPayout `19000.0000`, riderPayout `400.0000`, platformFee `1100.0000`, releaseTrigger `CONFIRMED`; split invariant `holds: true`.
- **Full Errand cycle passed:** draft/review/submit/fund → shared pool → dispatch offer/accept → pickup/transit/drop-off → proof scan `CLEAN` → confirmation code → completion/requester confirm → errand settlement → double-blind ratings → errand messaging.
  - Errand id `01a2b2ec-2563-7a52-bd5e-f7ab4181ab77`; settlement `01a2b2ec-8ce3-7b8b-a7d3-7d21474d9889`: buyerPayment/deliveryFee `500.0000`, riderPayout `400.0000`, platformFee `100.0000`, sellerPayout `0.0000`, platformDeliveryMargin `100.0000`; split invariant `holds: true`.
- **API-driven refund and dispute paths passed:** pre-dispatch full refund/cancellation replay and post-assignment dispute-only route with held escrow; dispute `01a2b2f0-2a45-7e8a-9b1d-e138467fb915`.
- **Deny paths passed:** 46 recorded deny entries and all 15 forged-field probes rejected at the API boundary with `400 VALIDATION_FAILED`; unapproved/tier_0 payee denials; non-party read/write `404`s; self-dealing/self-assignment refusal; public storefront projection excludes pickup/private fields; geo-dependent endpoints all `200`.
- **Disclosed limitation (1):** dual-control dispute outcome resolution requires control-host operator approvals and was not exercised by the app-audience staging runner; it remains covered by repository integration/API/DB tests and requires control-host credentials.

## 4. Effect on previously recorded pre-production/G4 conditions

- The `EP-04-062` remediation migration/code/tests are now **committed, merged and deployed** to staging (no longer uncommitted working-tree changes).
- The new EP-04 integration CI step ran and passed in PR CI `51962169362`.
- Fresh staging E2E after remediation **completed** on `1206c205…`: **233 PASS / 0 FAIL / 3 NOTE / 1 LIMIT** plus seed **8 PASS / 0 FAIL**.
- These updates do **not** clear the accepted partial criteria or residual conditions (`C18`/`M-01` audit coverage, `C19`/`M-10` runtime role RLS bypass, `M-02`, `M-06`–`M-09`, Low residuals, inherited carry-overs, R1/R2 counsel items) or approve production/G4. EP-05 remains not opened.
- This note does **not** re-run visual regression for the later staging digest; the 237/237 visual baseline evidence remains `EP-04-060` at `1ef2cf9…` and must be refreshed as appropriate for production/G4.
