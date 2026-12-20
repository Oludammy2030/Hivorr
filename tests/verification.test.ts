import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createApplication } from "../server/src/app"
import type { ApiConfig } from "../server/src/config"
import { testProviderConfig } from "./support/api-config"
import { DatabaseService } from "../server/src/db/database.service"
import { currentTimeStep, totpCode } from "../server/src/modules/identity/totp"

const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_verification_${Date.now()}`

type CookieJar = Record<string, string>

const mainHost = "staging.hivorr.com"
const controlHost = "control-staging.hivorr.com"
const json = { "content-type": "application/json" }

function readCookies(headers: Record<string, unknown>): CookieJar {
  const raw = headers["set-cookie"]
  const entries = Array.isArray(raw) ? raw : raw ? [raw] : []
  const jar: CookieJar = {}
  for (const entry of entries) {
    const pair = String(entry).split(";")[0]
    const index = pair.indexOf("=")
    if (index > 0) jar[pair.slice(0, index)] = pair.slice(index + 1)
  }
  return jar
}

function cookieHeader(jar: CookieJar, name: string): string {
  return `${name}=${jar[name]}`
}

describeIntegration("verification review integration", () => {
  let admin: Client
  let setup: Client
  let database: DatabaseService
  let app: Awaited<ReturnType<typeof createApplication>>["app"]

  let managerCookie: string
  let officerCookie: string
  let workerCookie: string
  let officerUserId: string
  let reviewedCaseId: string
  let emptyCaseId: string
  let manualFixture: { caseId: string; evidenceId: string }
  let subject: {
    caseId: string
    reference: string
    submissionId: string
    accountId: string
    applicantUserId: string
    evidenceIds: { clean: string; pending: string; infected: string; failed: string }
    objectKeys: string[]
  }

  async function registerAndEnroll(email: string, password: string) {
    const registered = await app.inject({
      method: "POST",
      url: "/v1/auth/register",
      headers: { host: mainHost, ...json },
      payload: { email, password, displayName: email },
    })
    expect(registered.statusCode).toBe(201)
    const userId: string = registered.json().userId

    const signedIn = await app.inject({
      method: "POST",
      url: "/v1/auth/sign-in",
      headers: { host: mainHost, ...json },
      payload: { email, password },
    })
    expect(signedIn.statusCode).toBe(200)
    const appCookie = cookieHeader(readCookies(signedIn.headers), "__Host-hivorr_app_sid")

    const enrollment = await app.inject({
      method: "POST",
      url: "/v1/auth/mfa/totp/enroll",
      headers: { host: mainHost, cookie: appCookie },
    })
    expect(enrollment.statusCode).toBe(201)
    const { factorId, secret } = enrollment.json()

    const confirmation = await app.inject({
      method: "POST",
      url: "/v1/auth/mfa/totp/confirm",
      headers: { host: mainHost, cookie: appCookie, ...json },
      payload: { factorId, code: totpCode(secret, currentTimeStep()) },
    })
    expect(confirmation.statusCode).toBe(200)

    const challenge = await app.inject({
      method: "POST",
      url: "/v1/auth/sign-in",
      headers: { host: controlHost, ...json },
      payload: { email, password },
    })
    expect(challenge.statusCode).toBe(202)
    const verified = await app.inject({
      method: "POST",
      url: "/v1/auth/mfa/verify",
      headers: { host: controlHost, ...json },
      payload: {
        challengeToken: challenge.json().challengeToken,
        code: totpCode(secret, currentTimeStep()),
      },
    })
    expect(verified.statusCode).toBe(200)
    return {
      userId,
      cookie: cookieHeader(readCookies(verified.headers), "__Host-hivorr_control_sid"),
    }
  }

  async function createManualReviewCase(title: string) {
    const created = await app.inject({
      method: "POST",
      url: "/v1/control/cases",
      headers: { host: controlHost, cookie: managerCookie, ...json },
      payload: {
        caseType: "verification_review",
        title,
        priority: "normal",
        severity: "medium",
        reason: "Manual verification review fixture",
      },
    })
    expect(created.statusCode).toBe(201)
    const caseId: string = created.json().id
    const evidence = await app.inject({
      method: "POST",
      url: `/v1/control/cases/${caseId}/evidence`,
      headers: { host: controlHost, cookie: managerCookie, ...json },
      payload: {
        storageKey: `cases/${caseId}/manual.pdf`,
        fileName: "manual.pdf",
        sha256: "f".repeat(64),
        reason: "Manual verification evidence fixture",
      },
    })
    expect(evidence.statusCode).toBe(201)
    return { caseId, evidenceId: evidence.json().id as string }
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: baseUrl })
    await admin.connect()
    await admin.query(`create database "${databaseName}"`)

    const url = new URL(baseUrl!)
    url.pathname = `/${databaseName}`
    const testUrl = url.toString()

    setup = new Client({ connectionString: testUrl })
    await setup.connect()

    const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
    for (const file of readdirSync(migrationsDirectory)
      .filter((entry) => entry.endsWith(".sql"))
      .sort()) {
      await setup.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
    }

    const config: ApiConfig = {
      ...testProviderConfig,
      // Obviously fake values; presigning is local arithmetic and never calls R2.
      storage: {
        accountId: "0123456789abcdef0123456789abcdef",
        endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
        bucket: "hivorr-verification-test",
        accessKeyId: "verification-test-access-key",
        secretAccessKey: "verification-test-secret-not-real",
      },
      environment: "staging",
      backendEnvironment: "staging",
      supabaseProjectRef: "abcdefghijklmnopqrst",
      port: 3000,
      host: "127.0.0.1",
      logLevel: "silent",
      sessionIssuer: "hivorr-staging",
      mfaEncryptionKey: Buffer.alloc(32, 7).toString("base64"),
      databaseUrl: testUrl,
      corsAllowedOrigins: [],
      trustProxy: false,
      auth: {
        rateLimitWindowMs: 60_000,
        identifierMax: 100,
        ipMax: 1_000,
        lockoutAttempts: 5,
        lockoutMs: 15 * 60 * 1_000,
      },
      worker: {
        databaseUrl: testUrl,
        pollIntervalMs: 1_000,
        batchSize: 20,
        leaseMs: 60_000,
        maxAttempts: 5,
        retryBaseMs: 5_000,
        healthPort: 3001,
        healthHost: "127.0.0.1",
        workerId: "verification-test-worker",
      },
    }
    database = new DatabaseService(config)
    const created = await createApplication(config)
    app = created.app
    await app.init()
    await app.getHttpAdapter().getInstance().ready()

    const manager = await registerAndEnroll("manager@example.test", "manager-test-password")
    managerCookie = manager.cookie
    const officer = await registerAndEnroll("officer@example.test", "officer-test-password")
    officerCookie = officer.cookie
    officerUserId = officer.userId
    const worker = await registerAndEnroll("worker@example.test", "worker-test-password")
    workerCookie = worker.cookie

    await setup.query(
      "insert into admin.permission_grants (user_id, permission_key, scope_type) values ($1, 'admin.case.assign', 'platform'), ($1, 'admin.case.read', 'platform')",
      [manager.userId],
    )
    await setup.query(
      "insert into admin.permission_grants (user_id, permission_key, scope_type) values ($1, 'admin.verification.review', 'platform')",
      [officer.userId],
    )
    manualFixture = await createManualReviewCase("Manual verification review fixture")

    const detailAccount = await setup.query(
      "insert into identity.accounts (legal_name) values ('Amara Applicant') returning id",
    )
    const detailAccountId: string = detailAccount.rows[0].id
    await setup.query(
      "insert into profile.profiles (account_id, display_name, locale, timezone) values ($1, 'Amara A.', 'en-NG', 'Africa/Lagos')",
      [detailAccountId],
    )
    await setup.query(
      `insert into profile.businesses
         (account_id, trading_name, legal_name, registration_number, jurisdiction)
       values ($1, 'Amara Trading', 'Amara Trading Ltd', 'RC-654321', 'NG')`,
      [detailAccountId],
    )
    const detailUser = await setup.query(
      `insert into identity.users (account_id, email, phone, display_name, email_verified_at)
       values ($1, 'applicant-review@example.test', '+2348012345678', 'Amara User', now())
       returning id`,
      [detailAccountId],
    )
    const detailUserId: string = detailUser.rows[0].id
    const detailLaneCase = await setup.query(
      "insert into profile.verification_cases (account_id, lane, state) values ($1, 'kyc', 'SUBMITTED') returning id",
      [detailAccountId],
    )
    const detailSubmission = await setup.query(
      `insert into profile.verification_submissions
         (case_id, account_id, lane, state, submitted_at, requested_kyc_tier)
       values ($1, $2, 'kyc', 'SUBMITTED', now(), 'tier_2') returning id`,
      [detailLaneCase.rows[0].id, detailAccountId],
    )
    const detailSubmissionId: string = detailSubmission.rows[0].id
    const evidenceSpecs = [
      ["clean", "id_document", "application/pdf", 2048, "CLEAN", "a".repeat(64)],
      ["pending", "selfie", "image/png", 1024, "PENDING", "b".repeat(64)],
      ["infected", "address_proof", "application/pdf", 4096, "INFECTED", "c".repeat(64)],
      ["failed", "supporting", "image/jpeg", 512, "FAILED", "d".repeat(64)],
    ] as const
    const detailEvidenceIds: Record<string, string> = {}
    const detailObjectKeys: string[] = []
    for (const [name, docKind, contentType, sizeBytes, scanState, sha256] of evidenceSpecs) {
      const objectKey = `verification/${detailAccountId}/${detailSubmissionId}/${name}.pdf`
      detailObjectKeys.push(objectKey)
      const inserted = await setup.query(
        `insert into profile.verification_evidence
           (submission_id, account_id, object_key, doc_kind, content_type, size_bytes, sha256, scan_state)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [
          detailSubmissionId,
          detailAccountId,
          objectKey,
          docKind,
          contentType,
          sizeBytes,
          sha256,
          scanState,
        ],
      )
      detailEvidenceIds[name] = inserted.rows[0].id
    }
    const detailReview = await setup.query(
      "select * from admin.open_verification_review($1, $2, $3, 'KYC tier 2 verification')",
      [detailUserId, detailAccountId, detailSubmissionId],
    )
    subject = {
      caseId: detailReview.rows[0].case_id,
      reference: detailReview.rows[0].reference,
      submissionId: detailSubmissionId,
      accountId: detailAccountId,
      applicantUserId: detailUserId,
      evidenceIds: {
        clean: detailEvidenceIds.clean,
        pending: detailEvidenceIds.pending,
        infected: detailEvidenceIds.infected,
        failed: detailEvidenceIds.failed,
      },
      objectKeys: detailObjectKeys,
    }
  }, 60_000)

  afterAll(async () => {
    if (app) await app.close()
    if (database) await database.onApplicationShutdown()
    if (setup) await setup.end()
    if (admin) {
      await admin.query(`drop database if exists "${databaseName}" with (force)`)
      await admin.end()
    }
  })

  it("refuses the verification queue without the permission", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/control/verification",
      headers: { host: controlHost, cookie: workerCookie },
    })
    expect(response.statusCode).toBe(403)
  })

  it("approves a verification case that has evidence", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/v1/control/cases",
      headers: { host: controlHost, cookie: managerCookie, ...json },
      payload: {
        caseType: "verification_review",
        title: "Identity verification for Amara",
        priority: "normal",
        severity: "medium",
        reason: "Submitted identity document",
      },
    })
    expect(created.statusCode).toBe(201)
    reviewedCaseId = created.json().id

    const evidence = await app.inject({
      method: "POST",
      url: `/v1/control/cases/${reviewedCaseId}/evidence`,
      headers: { host: controlHost, cookie: managerCookie, ...json },
      payload: {
        storageKey: `cases/${reviewedCaseId}/id.pdf`,
        fileName: "id.pdf",
        sha256: "c".repeat(64),
        reason: "Customer uploaded an identity document",
      },
    })
    expect(evidence.statusCode).toBe(201)

    const queue = await app.inject({
      method: "GET",
      url: "/v1/control/verification?status=pending",
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(queue.statusCode).toBe(200)
    const entry = (
      queue.json() as Array<{
        caseId: string
        evidenceCount: number
      }>
    ).find((row) => row.caseId === reviewedCaseId)
    expect(entry?.evidenceCount).toBe(1)

    const approved = await app.inject({
      method: "POST",
      url: `/v1/control/verification/${reviewedCaseId}/decision`,
      headers: { host: controlHost, cookie: officerCookie, ...json },
      payload: {
        decision: "approve",
        reason: "Document matches the submitted details",
      },
    })
    expect(approved.statusCode).toBe(200)
    expect(approved.json()).toMatchObject({
      reviewStatus: "approved",
      caseStatus: "DECIDED",
    })

    const decided = await setup.query("select status, outcome from admin.cases where id = $1", [
      reviewedCaseId,
    ])
    expect(decided.rows[0]).toMatchObject({
      status: "DECIDED",
      outcome: "verification_approved",
    })

    const audit = await setup.query(
      "select action, capability from platform.audit_log where target_id = $1 and action like 'verification.%'",
      [reviewedCaseId],
    )
    expect(audit.rows[0]?.capability).toBe("admin.verification.review")
  })

  it("refuses approval without evidence and can request information", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/v1/control/cases",
      headers: { host: controlHost, cookie: managerCookie, ...json },
      payload: {
        caseType: "verification_review",
        title: "Address verification",
        priority: "low",
        severity: "low",
        reason: "No document uploaded yet",
      },
    })
    expect(created.statusCode).toBe(201)
    emptyCaseId = created.json().id

    const refused = await app.inject({
      method: "POST",
      url: `/v1/control/verification/${emptyCaseId}/decision`,
      headers: { host: controlHost, cookie: officerCookie, ...json },
      payload: {
        decision: "approve",
        reason: "Trying to approve without evidence",
      },
    })
    expect(refused.statusCode).toBe(409)

    const requested = await app.inject({
      method: "POST",
      url: `/v1/control/verification/${emptyCaseId}/decision`,
      headers: { host: controlHost, cookie: officerCookie, ...json },
      payload: {
        decision: "request_information",
        reason: "Please upload a proof of address",
      },
    })
    expect(requested.statusCode).toBe(200)
    expect(requested.json()).toMatchObject({
      reviewStatus: "information_requested",
      caseStatus: "PENDING_INFORMATION",
    })
  })

  it("refuses verification detail and evidence reads without the review permission", async () => {
    const detail = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${subject.caseId}`,
      headers: { host: controlHost, cookie: workerCookie },
    })
    expect(detail.statusCode).toBe(403)

    const read = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${subject.caseId}/evidence/${subject.evidenceIds.clean}/read`,
      headers: { host: controlHost, cookie: workerCookie },
    })
    expect(read.statusCode).toBe(403)
  })

  it("returns the verification review detail without object keys", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${subject.caseId}`,
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(response.statusCode).toBe(200)
    const detail = response.json()
    expect(detail).toMatchObject({
      caseId: subject.caseId,
      reference: subject.reference,
      title: "KYC tier 2 verification",
      lane: "kyc",
      reviewStatus: "pending",
      caseStatus: "OPEN",
      priority: "normal",
      severity: "medium",
      submission: {
        id: subject.submissionId,
        state: "SUBMITTED",
        reasonCode: null,
        requestedKycTier: "tier_2",
      },
      applicant: {
        accountId: subject.accountId,
        accountStatus: "active",
        legalName: "Amara Applicant",
        displayName: "Amara A.",
        locale: "en-NG",
        timezone: "Africa/Lagos",
        currentKycTier: "tier_0",
        userDisplayName: "Amara User",
        email: "applicant-review@example.test",
        phone: "+2348012345678",
        userStatus: "active",
        emailVerifiedAt: expect.any(String),
        phoneVerifiedAt: null,
        business: {
          tradingName: "Amara Trading",
          legalName: "Amara Trading Ltd",
          registrationNumber: "RC-654321",
          jurisdiction: "NG",
        },
      },
    })
    expect(detail.submission.submittedAt).toEqual(expect.any(String))
    expect(detail.evidence).toHaveLength(4)
    const byKind = Object.fromEntries(
      (detail.evidence as Array<Record<string, unknown>>).map((item) => [item.docKind, item]),
    )
    expect(byKind.id_document).toMatchObject({
      id: subject.evidenceIds.clean,
      source: "submission",
      docKind: "id_document",
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
      scanState: "CLEAN",
    })
    expect(byKind.selfie).toMatchObject({
      id: subject.evidenceIds.pending,
      source: "submission",
      contentType: "image/png",
      scanState: "PENDING",
    })
    expect(byKind.address_proof).toMatchObject({
      id: subject.evidenceIds.infected,
      source: "submission",
      scanState: "INFECTED",
    })
    expect(byKind.supporting).toMatchObject({
      id: subject.evidenceIds.failed,
      source: "submission",
      contentType: "image/jpeg",
      scanState: "FAILED",
    })

    const raw = JSON.stringify(detail)
    for (const key of subject.objectKeys) expect(raw).not.toContain(key)
    expect(raw).not.toContain("objectKey")
    expect(raw).not.toContain("object_key")
    expect(raw).not.toContain("storageKey")
  })

  it("shows control-created case evidence as read-only metadata and never signs it", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${manualFixture.caseId}`,
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(response.statusCode).toBe(200)
    const detail = response.json()
    expect(detail).toMatchObject({
      caseId: manualFixture.caseId,
      lane: "identity",
      submission: null,
      applicant: null,
    })
    expect(detail.evidence).toHaveLength(1)
    expect(detail.evidence[0]).toMatchObject({
      id: manualFixture.evidenceId,
      source: "case",
      fileName: "manual.pdf",
      contentType: null,
      scanState: null,
      evidenceStatus: "active",
    })

    const read = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${manualFixture.caseId}/evidence/${manualFixture.evidenceId}/read`,
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(read.statusCode).toBe(404)
  })

  it("refuses unknown, invalid, non-verification and foreign detail reads", async () => {
    const unknown = await app.inject({
      method: "GET",
      url: "/v1/control/verification/00000000-0000-4000-8000-000000000001",
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(unknown.statusCode).toBe(404)

    const invalid = await app.inject({
      method: "GET",
      url: "/v1/control/verification/not-a-uuid",
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(invalid.statusCode).toBe(404)

    const support = await app.inject({
      method: "POST",
      url: "/v1/control/cases",
      headers: { host: controlHost, cookie: managerCookie, ...json },
      payload: {
        caseType: "support",
        title: "Support case outside verification review",
        priority: "low",
        severity: "low",
        reason: "Proves verification detail refuses another case type",
      },
    })
    expect(support.statusCode).toBe(201)
    const supportCaseId: string = support.json().id

    for (const url of [
      `/v1/control/verification/${supportCaseId}`,
      `/v1/control/verification/${supportCaseId}/evidence/${subject.evidenceIds.clean}/read`,
    ]) {
      const refused = await app.inject({
        method: "GET",
        url,
        headers: { host: controlHost, cookie: officerCookie },
      })
      expect(refused.statusCode).toBe(404)
    }

    const foreign = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${subject.caseId}/evidence/${manualFixture.evidenceId}/read`,
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(foreign.statusCode).toBe(404)

    const pairedWrong = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${manualFixture.caseId}/evidence/${subject.evidenceIds.clean}/read`,
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(pairedWrong.statusCode).toBe(404)
  })

  it("signs clean submitted evidence as an attachment and audits the grant without secrets", async () => {
    const before = await setup.query(
      "select count(*)::int as count from platform.audit_log where action = 'verification.review_evidence_read_granted' and target_id = $1",
      [subject.evidenceIds.clean],
    )
    expect(before.rows[0].count).toBe(0)

    const response = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${subject.caseId}/evidence/${subject.evidenceIds.clean}/read`,
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(response.statusCode).toBe(200)
    const read = response.json() as { url: string; expiresAt: string }
    expect(read.url).toContain(
      `https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/hivorr-verification-test/verification/${subject.accountId}/${subject.submissionId}/clean.pdf?`,
    )
    expect(read.url).toContain("X-Amz-Expires=300")
    expect(read.url).toContain("response-content-type=application%2Fpdf")
    expect(read.url).toContain(
      `response-content-disposition=attachment%3B%20filename%3D%22id_document-${subject.evidenceIds.clean}.pdf%22`,
    )
    expect(read.url).toMatch(/X-Amz-Signature=[0-9a-f]{64}$/)
    expect(Number.isNaN(Date.parse(read.expiresAt))).toBe(false)

    const audit = await setup.query(
      `select action, target_type, target_id, capability, actor_type, actor_audience,
              actor_id, after_summary, before_summary, reason
         from platform.audit_log
        where action = 'verification.review_evidence_read_granted' and target_id = $1`,
      [subject.evidenceIds.clean],
    )
    expect(audit.rows).toHaveLength(1)
    expect(audit.rows[0]).toMatchObject({
      action: "verification.review_evidence_read_granted",
      target_type: "verification_evidence",
      target_id: subject.evidenceIds.clean,
      capability: "admin.verification.review",
      actor_type: "admin",
      actor_audience: "control",
      actor_id: officerUserId,
      before_summary: null,
      reason: null,
      after_summary: {
        caseId: subject.caseId,
        submissionId: subject.submissionId,
        lane: "kyc",
        docKind: "id_document",
        contentType: "application/pdf",
        scanState: "CLEAN",
        expiresAt: read.expiresAt,
      },
    })
    const rowJson = JSON.stringify(audit.rows[0])
    expect(rowJson).not.toContain("X-Amz")
    expect(rowJson).not.toContain("http")
    for (const key of subject.objectKeys) expect(rowJson).not.toContain(key)
  })

  it("refuses non-clean evidence with 409 and writes no grant audit", async () => {
    for (const key of ["pending", "infected", "failed"]) {
      const evidenceId = subject.evidenceIds[key]
      const response = await app.inject({
        method: "GET",
        url: `/v1/control/verification/${subject.caseId}/evidence/${evidenceId}/read`,
        headers: { host: controlHost, cookie: officerCookie },
      })
      expect(response.statusCode).toBe(409)
      expect(response.json()).toMatchObject({
        error: { code: "CONFLICT" },
      })
      expect(JSON.stringify(response.json())).not.toContain("X-Amz")

      const audit = await setup.query(
        "select count(*)::int as count from platform.audit_log where action = 'verification.review_evidence_read_granted' and target_id = $1",
        [evidenceId],
      )
      expect(audit.rows[0].count).toBe(0)
    }
  })

  it("records a decision on the subject case and reflects it in the detail read", async () => {
    const approved = await app.inject({
      method: "POST",
      url: `/v1/control/verification/${subject.caseId}/decision`,
      headers: { host: controlHost, cookie: officerCookie, ...json },
      payload: {
        decision: "approve",
        reason: "Identity and address documents match the tier 2 request",
      },
    })
    expect(approved.statusCode).toBe(200)

    const detail = await app.inject({
      method: "GET",
      url: `/v1/control/verification/${subject.caseId}`,
      headers: { host: controlHost, cookie: officerCookie },
    })
    expect(detail.statusCode).toBe(200)
    expect(detail.json()).toMatchObject({
      reviewStatus: "approved",
      caseStatus: "DECIDED",
      outcome: "verification_approved",
      decisionReason: "Identity and address documents match the tier 2 request",
      decidedByEmail: "officer@example.test",
      submission: { state: "APPROVED", requestedKycTier: "tier_2" },
      applicant: { currentKycTier: "tier_2" },
    })
    expect(detail.json().decidedAt).toEqual(expect.any(String))
  })
})
