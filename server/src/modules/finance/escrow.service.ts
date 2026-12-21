import { Inject, Injectable } from "@nestjs/common"
import { currencyCodeSchema, evaluateEscrowTransition, type EscrowState } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { appendAudit } from "../platform"
import type { LedgerPostingContext } from "./ledger.service"

/**
 * Escrow reservation lifecycle (EP-02-033; BD-D03 release enabled by EP-03-030).
 *
 * Opening a reservation creates its escrow ledger account and its metadata in
 * one transaction. BD-D03 approves `held -> released`; that transition is
 * enabled by EP-03-030. Refund, cancellation and dispute-outcome transitions
 * remain disabled until the task that implements them (EP-03-032); the service
 * refuses them, and the database trigger refuses them again.
 *
 * This service owns the reservation metadata and its ledger account; the
 * funding/release service posts the balanced ledger entries through
 * `LedgerService` in the same transaction.
 */
export type EscrowWriteContext = LedgerPostingContext

export interface OpenEscrowInput {
  readonly activityId: string
  readonly activityRef: string
  readonly currency: string
}

export interface EscrowTransitionInput {
  readonly escrowId: string
  readonly toState: string
  readonly reason?: string
}

export interface EscrowView {
  readonly id: string
  readonly ledgerAccountId: string
  readonly payerAccountId: string
  readonly activityId: string
  readonly activityRef: string
  readonly currency: string
  readonly state: EscrowState
  readonly createdAt: string
  readonly updatedAt: string
  readonly resolvedAt: string | null
}

/** Ledger-derived escrow figures for one activity reference. */
export interface EscrowActivitySummary {
  readonly activityRef: string
  readonly escrowId: string
  readonly state: EscrowState
  readonly currency: string
  readonly escrowIn: string
  readonly held: string
  readonly released: string
  readonly refunded: string
  readonly platformFee: string
}

interface EscrowActivitySummaryRow {
  activity_ref: string
  escrow_id: string
  state: string
  currency: string
  escrow_in: string
  held: string
  released: string
  refunded: string
  fee_amount: string
}

const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"

interface EscrowRow {
  id: string
  ledger_account_id: string
  payer_account_id: string
  activity_id: string
  activity_ref: string
  currency: string
  state: string
  created_at: string | Date
  updated_at: string | Date
  resolved_at: string | Date | null
}

export const ESCROW_ACTIVITIES = ["market.buy", "services.hire", "errands.request"] as const

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const TERMINAL_STATES = new Set(["released", "refunded", "cancelled"])

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function messageOf(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined
}

function toView(row: EscrowRow): EscrowView {
  return {
    id: row.id,
    ledgerAccountId: row.ledger_account_id,
    payerAccountId: row.payer_account_id,
    activityId: row.activity_id,
    activityRef: row.activity_ref,
    currency: row.currency,
    state: row.state as EscrowState,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    resolvedAt: row.resolved_at === null ? null : toIso(row.resolved_at),
  }
}

function validateOpenInput(input: OpenEscrowInput): OpenEscrowInput {
  if (!(ESCROW_ACTIVITIES as readonly string[]).includes(input.activityId)) {
    throw new ApiError("VALIDATION_FAILED", "Escrow is reserved against Buy, Hire or Errand.", 400)
  }
  if (!UUID_PATTERN.test(input.activityRef)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "An escrow reference must name the activity record.",
      400,
    )
  }
  if (!currencyCodeSchema.safeParse(input.currency).success) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "An escrow currency must be an ISO-4217-shaped code.",
      400,
    )
  }
  return input
}

function mapEscrowError(error: unknown): never {
  const message = messageOf(error)
  if (message?.includes("escrow_transition_disabled")) {
    throw new ApiError(
      "CONFLICT",
      "That escrow transition is not enabled by the recorded BD-D03 policy.",
      409,
    )
  }
  if (message?.includes("escrow_transition_invalid")) {
    throw new ApiError("VALIDATION_FAILED", "That escrow state transition is not defined.", 400)
  }
  switch (codeOf(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to change this escrow.", 403)
    case "23505":
      throw new ApiError(
        "CONFLICT",
        "An escrow reservation already exists for this activity and currency.",
        409,
      )
    case "23514":
      throw new ApiError(
        "VALIDATION_FAILED",
        "The escrow change is not valid for this reservation.",
        400,
      )
    case "23503":
      throw new ApiError("VALIDATION_FAILED", "The account or activity record does not exist.", 400)
    default:
      throw error instanceof Error ? error : new Error("The escrow operation failed.")
  }
}

@Injectable()
export class EscrowService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Creates the escrow ledger account and its held reservation together. */
  async openEscrow(input: OpenEscrowInput, context: EscrowWriteContext): Promise<EscrowView> {
    const validated = validateOpenInput(input)

    try {
      return await this.database.withTransaction(
        {
          identity: {
            accountId: context.accountId,
            userId: context.userId,
          },
        },
        async (transaction) => this.openEscrowInTransaction(transaction, validated, context),
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapEscrowError(error)
    }
  }

  /** Opens a reservation on the caller's transaction (EP-03-030 funding). */
  async openEscrowInTransaction(
    transaction: TransactionContext,
    input: OpenEscrowInput,
    context: EscrowWriteContext,
  ): Promise<EscrowView> {
    const validated = validateOpenInput(input)

    // The ledger account is inserted with an explicit id and no RETURNING: the
    // select policy hides an escrow account until its reservation row exists,
    // so a returning clause would fail its own read check. The id is still the
    // platform UUIDv7 generator.
    const generated = await transaction.query<{ id: string }>("select platform.uuidv7() as id")
    const ledgerAccountId = generated.rows[0]?.id
    if (!ledgerAccountId) {
      throw new Error("The escrow identifier was not generated.")
    }

    await transaction.query(
      `insert into finance.ledger_accounts
         (id, kind, owner_type, owner_id, currency)
       values ($1, 'escrow', 'activity', $2, $3)`,
      [ledgerAccountId, validated.activityRef, validated.currency],
    )

    const escrow = await transaction.query<EscrowRow>(
      `insert into finance.escrow_accounts
         (ledger_account_id, payer_account_id, activity_id,
          activity_ref, currency)
       values ($1, $2, $3, $4, $5)
       returning id, ledger_account_id, payer_account_id, activity_id,
                 activity_ref, currency, state, created_at, updated_at,
                 resolved_at`,
      [
        ledgerAccountId,
        context.accountId,
        validated.activityId,
        validated.activityRef,
        validated.currency,
      ],
    )
    const row = escrow.rows[0]
    if (!row) {
      throw new Error("The escrow insert returned no row.")
    }

    const view = toView(row)
    const system = context.system === true
    await appendAudit(transaction.client, {
      actorType: system ? "system" : "user",
      actorId: system ? SYSTEM_ACTOR_ID : context.userId,
      actorAudience: system ? "system" : context.audience,
      environment: context.environment,
      action: "finance.escrow_opened",
      targetType: "escrow_account",
      targetId: view.id,
      afterSummary: {
        activityId: view.activityId,
        activityRef: view.activityRef,
        currency: view.currency,
        state: view.state,
      },
      ip: context.ip,
      userAgent: context.userAgent,
      correlationId: context.correlationId,
    })
    return view
  }

  /**
   * Applies one defined transition. A disabled transition is a conflict, not a
   * validation error: the request is well formed but the policy has not enabled
   * it for this reservation.
   */
  async transition(input: EscrowTransitionInput, context: EscrowWriteContext): Promise<EscrowView> {
    if (!UUID_PATTERN.test(input.escrowId)) {
      throw new ApiError("VALIDATION_FAILED", "The escrow reservation was not found.", 400)
    }

    try {
      return await this.database.withTransaction(
        {
          identity: {
            accountId: context.accountId,
            userId: context.userId,
          },
        },
        async (transaction) => this.transitionInTransaction(transaction, input, context),
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapEscrowError(error)
    }
  }

  /** Applies one transition on the caller's transaction (EP-03-030 release). */
  async transitionInTransaction(
    transaction: TransactionContext,
    input: EscrowTransitionInput,
    context: EscrowWriteContext,
  ): Promise<EscrowView> {
    if (!UUID_PATTERN.test(input.escrowId)) {
      throw new ApiError("VALIDATION_FAILED", "The escrow reservation was not found.", 400)
    }

    const current = await transaction.query<EscrowRow>(
      `select id, ledger_account_id, payer_account_id, activity_id,
              activity_ref, currency, state, created_at, updated_at,
              resolved_at
         from finance.escrow_accounts
        where id = $1
        for update`,
      [input.escrowId],
    )
    const existing = current.rows[0]
    if (!existing) {
      throw new ApiError("NOT_FOUND", "The escrow reservation was not found.", 404)
    }

    const evaluation = evaluateEscrowTransition(existing.state, input.toState)
    if (evaluation.status === "disabled") {
      throw new ApiError(
        "CONFLICT",
        "That escrow transition is not enabled by the recorded BD-D03 policy.",
        409,
      )
    }
    if (evaluation.status === "invalid") {
      throw new ApiError("VALIDATION_FAILED", "That escrow state transition is not defined.", 400)
    }

    const updated = await transaction.query<EscrowRow>(
      `update finance.escrow_accounts
          set state = $2,
              resolved_at = case
                when $2 = any (array['released', 'refunded', 'cancelled'])
                  then now()
                else resolved_at
              end
        where id = $1
        returning id, ledger_account_id, payer_account_id, activity_id,
                  activity_ref, currency, state, created_at, updated_at,
                  resolved_at`,
      [input.escrowId, input.toState],
    )
    const row = updated.rows[0]
    if (!row) {
      throw new Error("The escrow update returned no row.")
    }

    const view = toView(row)
    const system = context.system === true
    await appendAudit(transaction.client, {
      actorType: system ? "system" : "user",
      actorId: system ? SYSTEM_ACTOR_ID : context.userId,
      actorAudience: system ? "system" : context.audience,
      environment: context.environment,
      action: "finance.escrow_state_changed",
      targetType: "escrow_account",
      targetId: view.id,
      beforeSummary: { state: existing.state },
      afterSummary: {
        state: view.state,
        terminal: TERMINAL_STATES.has(view.state),
      },
      reason: input.reason,
      ip: context.ip,
      userAgent: context.userAgent,
      correlationId: context.correlationId,
    })
    return view
  }

  /** Resolves one activity reference's reservation under the caller's RLS. */
  async findActivityEscrowInTransaction(
    transaction: TransactionContext,
    activityId: string,
    activityRef: string,
    currency: string,
  ): Promise<EscrowView | null> {
    const result = await transaction.query<EscrowRow>(
      `select id, ledger_account_id, payer_account_id, activity_id,
              activity_ref, currency, state, created_at, updated_at,
              resolved_at
         from finance.escrow_accounts
        where activity_id = $1 and activity_ref = $2 and currency = $3`,
      [activityId, activityRef, currency],
    )
    const row = result.rows[0]
    return row ? toView(row) : null
  }

  /** Ledger-derived held amount for one reservation, in decimal units. */
  async escrowHeldAmountInTransaction(
    transaction: TransactionContext,
    escrowId: string,
  ): Promise<string> {
    const result = await transaction.query<{ amount: string }>(
      "select finance.escrow_held_amount($1::uuid)::text as amount",
      [escrowId],
    )
    return result.rows[0]?.amount ?? "0.0000"
  }

  /**
   * Loads a services escrow reservation for a party or authorised control
   * operator through the narrow finance helper (the caller's RLS alone cannot
   * see the client-owned reservation when the professional or control opens or
   * resolves a dispute).
   */
  async loadDisputeEscrowInTransaction(
    transaction: TransactionContext,
    escrowId: string,
  ): Promise<EscrowView | null> {
    const result = await transaction.query<EscrowRow>(
      `select id, ledger_account_id, payer_account_id, activity_id,
              activity_ref, currency, state, created_at, updated_at,
              resolved_at
         from finance.dispute_escrow_view($1::uuid)`,
      [escrowId],
    )
    const row = result.rows[0]
    return row ? toView(row) : null
  }

  /**
   * Applies one BD-D03 dispute/refund/cancellation transition to a services
   * escrow reservation for a party or authorised control operator, writing the
   * finance escrow audit in the same transaction.
   */
  async applyDisputeTransitionInTransaction(
    transaction: TransactionContext,
    input: {
      readonly escrowId: string
      readonly activityId: string
      readonly activityRef: string
      readonly toState: string
      readonly reason?: string
    },
    context: EscrowWriteContext,
  ): Promise<EscrowView> {
    const before = await this.loadDisputeEscrowInTransaction(transaction, input.escrowId)
    if (!before) {
      throw new ApiError("NOT_FOUND", "The escrow reservation was not found.", 404)
    }

    try {
      const result = await transaction.query<EscrowRow>(
        `select id, ledger_account_id, payer_account_id, activity_id,
                activity_ref, currency, state, created_at, updated_at,
                resolved_at
           from finance.apply_dispute_escrow_transition(
             $1::uuid, $2, $3::uuid, $4, $5
           )`,
        [input.escrowId, input.activityId, input.activityRef, input.toState, input.reason ?? null],
      )
      const row = result.rows[0]
      if (!row) {
        throw new ApiError("NOT_FOUND", "The escrow reservation was not found.", 404)
      }
      const view = toView(row)
      const system = context.system === true
      await appendAudit(transaction.client, {
        actorType: system ? "system" : "user",
        actorId: system ? SYSTEM_ACTOR_ID : context.userId,
        actorAudience: system ? "system" : context.audience,
        environment: context.environment,
        action: "finance.escrow_state_changed",
        targetType: "escrow_account",
        targetId: view.id,
        beforeSummary: { state: before.state },
        afterSummary: {
          state: view.state,
          terminal: TERMINAL_STATES.has(view.state),
        },
        reason: input.reason,
        ip: context.ip,
        userAgent: context.userAgent,
        correlationId: context.correlationId,
      })
      return view
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapEscrowError(error)
    }
  }

  /** Ledger-derived reconciliation figures for a set of activity references. */
  async activitySummariesInTransaction(
    transaction: TransactionContext,
    activityId: string,
    activityRefs: readonly string[],
  ): Promise<readonly EscrowActivitySummary[]> {
    if (activityRefs.length === 0) return []
    const result = await transaction.query<EscrowActivitySummaryRow>(
      `select activity_ref, escrow_id, state, currency,
              escrow_in::text as escrow_in, held::text as held,
              released::text as released, refunded::text as refunded,
              fee_amount::text as fee_amount
         from finance.activity_escrow_summary($1, $2::uuid[])`,
      [activityId, activityRefs],
    )
    return result.rows.map((row) => ({
      activityRef: row.activity_ref,
      escrowId: row.escrow_id,
      state: row.state as EscrowState,
      currency: row.currency,
      escrowIn: row.escrow_in,
      held: row.held,
      released: row.released,
      refunded: row.refunded,
      platformFee: row.fee_amount,
    }))
  }
}
