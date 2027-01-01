import { Inject, Injectable } from "@nestjs/common"

import { DatabaseService } from "../../db/database.service"
import { appendAudit } from "../platform"
import {
  payoutRequestToView,
  type PayoutRequestRow,
  type PayoutRequestView,
} from "./payout-request.service"

/**
 * System expiry of REQUESTED payout requests (EP-02 L-02).
 *
 * A payout request does not reserve funds, so a REQUESTED row past its
 * trigger-managed `expires_at` deadline can be moved to EXPIRED with no ledger
 * movement. The worker-only security-definer function locks and re-checks the
 * row (`REQUESTED` and due) before updating it; this service records the
 * system audit event in the same transaction.
 */
export const PAYOUT_SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"

export interface ExpirePayoutInput {
  readonly requestId: string
  readonly environment: string
}

@Injectable()
export class PayoutExpiryService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /**
   * Expires one due REQUESTED payout. Returns null when the request is missing,
   * no longer REQUESTED (for example a concurrent cancellation/execution) or
   * not yet past its deadline.
   */
  async expireRequest(input: ExpirePayoutInput): Promise<PayoutRequestView | null> {
    return this.database.withTransaction({}, async (transaction) => {
      const result = await transaction.query<PayoutRequestRow>(
        `select request_id as id, request_reference as reference,
                payout_account_id, account_number_last4, amount, currency,
                request_status as status, provider, provider_reference,
                failure_code, created_at, completed_at, expires_at
           from finance.expire_payout_request($1::uuid)`,
        [input.requestId],
      )
      const row = result.rows[0]
      if (!row) return null

      const view = payoutRequestToView(row)
      await appendAudit(transaction.client, {
        actorType: "system",
        actorId: PAYOUT_SYSTEM_ACTOR_ID,
        actorAudience: "system",
        environment: input.environment,
        action: "finance.payout_expired",
        targetType: "payout_request",
        targetId: view.id,
        beforeSummary: { status: "REQUESTED" },
        afterSummary: {
          reference: view.reference,
          payoutAccountId: view.payoutAccountId,
          accountNumberLast4: view.accountNumberLast4,
          amount: view.amount,
          currency: view.currency,
          status: view.status,
          completedAt: view.completedAt,
          expiresAt: view.expiresAt,
        },
      })
      return view
    })
  }
}
