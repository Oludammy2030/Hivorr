import { Inject, Injectable } from "@nestjs/common"
import {
  isVerificationLane,
  requiredEvidenceKinds,
  type VerificationLane,
  type VerificationState,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { appendAudit, claimIdempotency, completeIdempotency } from "../platform"
import {
  canApplyEvent,
  isOpenSubmission,
  isReopenable,
  targetStateFor,
} from "./domain/verification"
import type { ActivityContext } from "./profile.service"

/**
 * Submission domain for the verification lanes (EP-02-011).
 *
 * Subject actions only: start an attempt, submit it, withdraw it. The reviewer
 * path (begin review, approve, reject) is EP-02-015's.
 *
 * Every state change is validated three times: here against the domain table,
 * by the database transition trigger, and by RLS on the row's account. A lane
 * approval never touches another lane because nothing here updates a second
 * case.
 */

export interface EvidenceKindCounts {
  readonly docKind: "id_document" | "address_proof" | "selfie" | "supporting"
  readonly total: number
  readonly clean: number
  readonly pending: number
  readonly infected: number
  readonly failed: number
}

export interface EvidenceCounts {
  readonly total: number
  readonly clean: number
  readonly pending: number
  readonly infected: number
  readonly failed: number
  /** Per-document-kind progress, so a screen can name what is still missing. */
  readonly kinds?: EvidenceKindCounts[]
}

export interface LaneView {
  readonly lane: VerificationLane
  readonly state: VerificationState
  readonly reasonCode: string | null
  readonly hasActiveSubmission: boolean
  readonly evidenceCount: number
  /**
   * Present on the status read, which is where a screen needs it. Absent on the
   * action responses, where "unknown" is honest and zeroes would not be.
   */
  readonly evidence?: EvidenceCounts
  readonly stateChangedAt: string
}

export interface LaneInput {
  readonly accountId: string
  readonly userId: string
  readonly lane: string
  readonly context: ActivityContext
}

/** The kyc lane must ask for a tier; every other lane must not. */
export interface StartInput extends LaneInput {
  readonly requestedTier?: string | undefined
}

/** A submit may be retried by a client; the key makes the replay safe. */
export interface SubmitInput extends LaneInput {
  readonly idempotencyKey?: string | undefined
  readonly requestHash?: string | undefined
}

export const VERIFICATION_SUBMIT_SCOPE = "profile.verification.submit"
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1_000

interface CaseRow {
  id: string
  lane: string
  state: string
  reason_code: string | null
  state_changed_at: string | Date
}

interface SubmissionRow {
  id: string
  state: string
  requested_kyc_tier: string | null
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function assertLane(value: string): VerificationLane {
  if (!isVerificationLane(value)) {
    throw new ApiError("VALIDATION_FAILED", "The verification lane is not valid.", 400)
  }
  return value
}

@Injectable()
export class VerificationLaneService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Read the lane's case, its active attempt and the evidence count. */
  async status(input: LaneInput): Promise<LaneView> {
    const lane = assertLane(input.lane)

    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const result = await transaction.query<CaseRow>(
          `select id, lane, state, reason_code, state_changed_at
             from profile.verification_cases
            where account_id = $1 and lane = $2`,
          [input.accountId, lane],
        )
        const row = result.rows[0]
        if (!row) {
          return {
            lane,
            state: "NOT_STARTED" as const,
            reasonCode: null,
            hasActiveSubmission: false,
            evidenceCount: 0,
            stateChangedAt: new Date(0).toISOString(),
          }
        }

        const submission = await transaction.query<{ id: string; state: string }>(
          `select id, state from profile.verification_submissions
            where account_id = $1 and lane = $2
              and state in ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW')
            limit 1`,
          [input.accountId, lane],
        )
        const evidence = await transaction.query<{
          total: number
          clean: number
          pending: number
          infected: number
          failed: number
        }>(
          `select count(*)::int as total,
                  count(*) filter (where e.scan_state = 'CLEAN')::int as clean,
                  count(*) filter (where e.scan_state = 'PENDING')::int as pending,
                  count(*) filter (where e.scan_state = 'INFECTED')::int as infected,
                  count(*) filter (where e.scan_state = 'FAILED')::int as failed
             from profile.verification_evidence e
             join profile.verification_submissions s on s.id = e.submission_id
            where s.account_id = $1 and s.lane = $2`,
          [input.accountId, lane],
        )
        const counts = evidence.rows[0] ?? {
          total: 0,
          clean: 0,
          pending: 0,
          infected: 0,
          failed: 0,
        }

        // Per-kind progress, so a screen can say which required document is
        // still missing rather than "1 of 3 files" (EP-02-014).
        const kinds = await transaction.query<{
          doc_kind: "id_document" | "address_proof" | "selfie" | "supporting"
          total: number
          clean: number
          pending: number
          infected: number
          failed: number
        }>(
          `select e.doc_kind,
                  count(*)::int as total,
                  count(*) filter (where e.scan_state = 'CLEAN')::int as clean,
                  count(*) filter (where e.scan_state = 'PENDING')::int as pending,
                  count(*) filter (where e.scan_state = 'INFECTED')::int as infected,
                  count(*) filter (where e.scan_state = 'FAILED')::int as failed
             from profile.verification_evidence e
             join profile.verification_submissions s on s.id = e.submission_id
            where s.account_id = $1 and s.lane = $2
            group by e.doc_kind`,
          [input.accountId, lane],
        )

        return {
          lane,
          state: row.state as VerificationState,
          reasonCode: row.reason_code,
          hasActiveSubmission: Boolean(submission.rows[0]),
          evidenceCount: counts.total,
          evidence: {
            ...counts,
            kinds: kinds.rows.map((row) => ({
              docKind: row.doc_kind,
              total: Number(row.total),
              clean: Number(row.clean),
              pending: Number(row.pending),
              infected: Number(row.infected),
              failed: Number(row.failed),
            })),
          },
          stateChangedAt: toIso(row.state_changed_at),
        }
      },
    )
  }

  /**
   * Start, or restart, an attempt. Refused while another attempt is open and
   * while the lane is approved: an approval is never silently reopened.
   */
  async start(input: StartInput): Promise<LaneView> {
    const lane = assertLane(input.lane)
    const requestedTier = input.requestedTier?.trim() || undefined
    if (lane === "kyc") {
      if (!requestedTier || !["tier_1", "tier_2", "tier_3"].includes(requestedTier)) {
        throw new ApiError(
          "VALIDATION_FAILED",
          "The kyc lane must name the tier being requested.",
          400,
        )
      }
    } else if (requestedTier !== undefined) {
      throw new ApiError("VALIDATION_FAILED", "Only the kyc lane requests a tier.", 400)
    }

    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        await transaction.query(
          `insert into profile.verification_cases (account_id, lane)
           values ($1, $2)
           on conflict (account_id, lane) do nothing`,
          [input.accountId, lane],
        )

        const current = await transaction.query<CaseRow>(
          `select id, lane, state, reason_code, state_changed_at
             from profile.verification_cases
            where account_id = $1 and lane = $2
            for update`,
          [input.accountId, lane],
        )
        const row = current.rows[0]
        if (!row) {
          throw new ApiError("INTERNAL_ERROR", "The verification case could not be created.", 500)
        }

        const from = row.state as VerificationState
        if (from === "APPROVED") {
          throw new ApiError("CONFLICT", "This lane is approved and cannot be reopened.", 409)
        }
        if (!canApplyEvent("start", from)) {
          throw new ApiError(
            "CONFLICT",
            isReopenable(from) || from === "NOT_STARTED"
              ? "This lane cannot be started from its current state."
              : "An attempt is already open for this lane.",
            409,
          )
        }

        const open = await transaction.query<{ id: string; state: string }>(
          `select id, state from profile.verification_submissions
            where account_id = $1 and lane = $2
              and state in ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW')
            limit 1`,
          [input.accountId, lane],
        )
        if (open.rows[0]) {
          throw new ApiError("CONFLICT", "An attempt is already open for this lane.", 409)
        }

        const to = targetStateFor("start")
        await transaction.query(
          `update profile.verification_cases
              set state = $3, reason_code = null, state_changed_at = now(),
                  updated_at = now()
            where account_id = $1 and lane = $2`,
          [input.accountId, lane, to],
        )
        const inserted = await transaction.query<{ id: string }>(
          `insert into profile.verification_submissions
             (case_id, account_id, lane, state, requested_kyc_tier)
           values ($1, $2, $3, 'DRAFT', $4)
           returning id`,
          [row.id, input.accountId, lane, requestedTier ?? null],
        )
        const submissionId = inserted.rows[0]?.id

        // A tier upgrade asks only for what is new. Documents already verified
        // at a lower tier are carried into the attempt as references to the
        // same stored file, re-scanned like any other evidence, so the user is
        // never asked to re-upload an approved document (EP-02-014).
        let carried = 0
        if (lane === "kyc" && requestedTier && submissionId) {
          const required = requiredEvidenceKinds(
            "kyc",
            requestedTier as "tier_1" | "tier_2" | "tier_3",
          )
          const prior = await transaction.query<{
            object_key: string
            doc_kind: "id_document" | "address_proof" | "selfie" | "supporting"
            content_type: string
            size_bytes: string
            sha256: string
          }>(
            `select e.object_key, e.doc_kind, e.content_type, e.size_bytes, e.sha256
               from profile.verification_evidence e
               join profile.verification_submissions s on s.id = e.submission_id
              where s.account_id = $1
                and s.lane = 'kyc'
                and s.state = 'APPROVED'
                and e.scan_state = 'CLEAN'
                and e.doc_kind = any($2)
                and s.id = (
                  select s2.id
                    from profile.verification_submissions s2
                   where s2.account_id = $1 and s2.lane = 'kyc' and s2.state = 'APPROVED'
                   order by s2.decided_at desc nulls last
                   limit 1
                )`,
            [input.accountId, required],
          )
          for (const document of prior.rows) {
            await transaction.query(
              `insert into profile.verification_evidence
                 (submission_id, account_id, object_key, doc_kind, content_type, size_bytes, sha256)
               values ($1, $2, $3, $4, $5, $6, $7)`,
              [
                submissionId,
                input.accountId,
                document.object_key,
                document.doc_kind,
                document.content_type,
                document.size_bytes,
                document.sha256,
              ],
            )
            carried += 1
          }
        }

        await this.audit(
          transaction,
          input,
          "profile.verification_started",
          { state: from },
          { state: to, ...(carried > 0 ? { carriedDocuments: carried } : {}) },
        )

        return this.viewFromState(lane, to, null, true, carried)
      },
    )
  }

  /** Submit a draft attempt. At least one usable evidence reference is required. */
  async submit(input: SubmitInput): Promise<LaneView> {
    const lane = assertLane(input.lane)
    const idempotencyKey = input.idempotencyKey
      ? `${VERIFICATION_SUBMIT_SCOPE}:${input.accountId}:${input.idempotencyKey}`
      : undefined

    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        if (idempotencyKey) {
          const claim = await claimIdempotency(transaction.client, {
            key: idempotencyKey,
            scope: VERIFICATION_SUBMIT_SCOPE,
            requestHash: input.requestHash ?? "",
            expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS).toISOString(),
          })
          if (claim.status === "conflict") {
            throw new ApiError(
              "CONFLICT",
              "That idempotency key was used for a different request.",
              409,
            )
          }
          if (claim.status === "replay") {
            return claim.responseBody as LaneView
          }
        }

        const submission = await this.openSubmission(transaction, input.accountId, lane)
        const from = submission.state as VerificationState
        if (from !== "DRAFT" || !canApplyEvent("submit", from)) {
          throw new ApiError("CONFLICT", "Only a draft attempt can be submitted.", 409)
        }

        const evidence = await transaction.query<{
          total: number
          ready: number
        }>(
          `select count(*)::int as total,
                  count(*) filter (where scan_state = 'CLEAN')::int as ready
             from profile.verification_evidence
            where submission_id = $1`,
          [submission.id],
        )
        const total = evidence.rows[0]?.total ?? 0
        const ready = evidence.rows[0]?.ready ?? 0
        if (total === 0) {
          throw new ApiError(
            "VALIDATION_FAILED",
            "Attach at least one evidence file before submitting.",
            400,
          )
        }
        // Only a clean file is usable: a pending or failed scan must not reach a
        // reviewer, and this is the rule that keeps it out.
        if (ready !== total) {
          throw new ApiError(
            "VALIDATION_FAILED",
            "Every evidence file must finish scanning clean before submitting.",
            400,
          )
        }

        // The tier decides what must be present, decided in EP-02-014: ID at
        // tier 1, address at tier 2, selfie at tier 3. A missing kind is a
        // refusal with the missing documents named, not a vague "not ready".
        const kinds = await transaction.query<{ doc_kind: string; ready: number }>(
          `select doc_kind,
                  count(*) filter (where scan_state = 'CLEAN')::int as ready
             from profile.verification_evidence
            where submission_id = $1
            group by doc_kind`,
          [submission.id],
        )
        const cleanByKind = new Map(kinds.rows.map((row) => [row.doc_kind, Number(row.ready)]))
        const requestedTier = submission.requested_kyc_tier as
          | "tier_1"
          | "tier_2"
          | "tier_3"
          | undefined
        const required = requiredEvidenceKinds(lane, requestedTier)
        const missing = required.filter((kind) => (cleanByKind.get(kind) ?? 0) === 0)
        if (missing.length > 0) {
          throw new ApiError(
            "VALIDATION_FAILED",
            `Missing required documents for ${requestedTier ?? lane}: ${missing
              .map((kind) => kind.replace(/_/g, " "))
              .join(", ")}.`,
            400,
          )
        }

        const to = targetStateFor("submit")
        await transaction.query(
          `update profile.verification_submissions
              set state = $2, submitted_at = now(), updated_at = now()
            where id = $1`,
          [submission.id, to],
        )
        await transaction.query(
          `update profile.verification_cases
              set state = $3, reason_code = null, state_changed_at = now(),
                  updated_at = now()
            where account_id = $1 and lane = $2`,
          [input.accountId, lane, to],
        )

        await this.audit(
          transaction,
          input,
          "profile.verification_submitted",
          { state: from },
          { state: to, evidence: total },
        )

        await transaction.query("select * from admin.open_verification_review($1, $2, $3, $4)", [
          input.userId,
          input.accountId,
          submission.id,
          `${lane} verification`,
        ])

        const view = this.viewFromState(lane, to, null, true, total)
        if (idempotencyKey) {
          await completeIdempotency(transaction.client, {
            key: idempotencyKey,
            responseStatus: 200,
            responseBody: view,
          })
        }
        return view
      },
    )
  }

  /** Withdraw a submitted attempt, returning it to draft. Not while under review. */
  async withdraw(input: LaneInput): Promise<LaneView> {
    const lane = assertLane(input.lane)

    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const submission = await this.openSubmission(transaction, input.accountId, lane)
        const from = submission.state as VerificationState
        if (from !== "SUBMITTED" || !canApplyEvent("withdraw", from)) {
          throw new ApiError(
            "CONFLICT",
            from === "UNDER_REVIEW"
              ? "A submission under review cannot be withdrawn."
              : "Only a submitted attempt can be withdrawn.",
            409,
          )
        }

        const to = targetStateFor("withdraw")
        await transaction.query(
          `update profile.verification_submissions
              set state = $2, updated_at = now()
            where id = $1`,
          [submission.id, to],
        )
        await transaction.query(
          `update profile.verification_cases
              set state = $3, state_changed_at = now(), updated_at = now()
            where account_id = $1 and lane = $2`,
          [input.accountId, lane, to],
        )

        await this.audit(
          transaction,
          input,
          "profile.verification_withdrawn",
          { state: from },
          { state: to },
        )

        return this.viewFromState(lane, to, null, true, 0)
      },
    )
  }

  private async openSubmission(
    transaction: TransactionContext,
    accountId: string,
    lane: VerificationLane,
  ): Promise<SubmissionRow> {
    const result = await transaction.query<SubmissionRow>(
      `select id, state, requested_kyc_tier from profile.verification_submissions
        where account_id = $1 and lane = $2
          and state in ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW')
        for update`,
      [accountId, lane],
    )
    const row = result.rows[0]
    if (!row) {
      throw new ApiError("NOT_FOUND", "No attempt is open for this lane.", 404)
    }
    return row
  }

  private viewFromState(
    lane: VerificationLane,
    state: VerificationState,
    reasonCode: string | null,
    active: boolean,
    evidenceCount: number,
  ): LaneView {
    return {
      lane,
      state,
      reasonCode,
      hasActiveSubmission: active && isOpenSubmission(state),
      evidenceCount,
      stateChangedAt: new Date().toISOString(),
    }
  }

  private async audit(
    transaction: TransactionContext,
    input: LaneInput,
    action: string,
    before: Readonly<Record<string, unknown>>,
    after: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "verification_lane",
      targetId: input.lane,
      beforeSummary: before,
      afterSummary: after,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
    })
  }
}
