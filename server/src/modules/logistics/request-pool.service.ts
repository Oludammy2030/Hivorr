import { Inject, Injectable } from "@nestjs/common"
import {
  requestPoolPageSchema,
  type RequestPoolPage,
  type SharedRequestPoolKind,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import type { AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { listErrandPoolCandidates } from "../errands"
import { listDeliveryRequestPoolCandidates } from "../market"
import type { LogisticsActor } from "./actor"
import {
  comparePoolItems,
  encodeRequestPoolCursor,
  isSharedRequestPoolKind,
  parseRequestPoolCursor,
} from "./domain/logistics"
import { mapLogisticsError } from "./errors"
import { assertProviderPoolVisibility } from "./provider-visibility"

export interface BrowseRequestPoolInput extends LogisticsActor {
  readonly kind?: SharedRequestPoolKind | undefined
  readonly cursor?: string | undefined
  readonly limit?: number | undefined
}

/**
 * Shared provider request-pool read (EP-04-015).
 *
 * Matrix `logistics.pool.browse` remains activity-only; before any item is
 * projected this service additionally enforces D-04-02/TG-03: active
 * `logistics.provide` + identity lane APPROVED + logistics lane APPROVED +
 * KYC `tier_1`+. The pool merges the `market` and `errands` public read
 * interfaces inside one transaction (no cross-schema joins), excludes the
 * viewer's own requests, assigned/ineligible requests and returns only the
 * allowlisted `SharedRequestPoolItem` shape. Acceptance adds the verified
 * payout-destination requirement in EP-04-020 via the provider eligibility
 * helper.
 */
@Injectable()
export class LogisticsRequestPoolService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async browse(input: BrowseRequestPoolInput): Promise<RequestPoolPage> {
    const limit = input.limit ?? 20
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError("VALIDATION_FAILED", "The pagination limit is invalid.", 400)
    }
    if (input.kind !== undefined && !isSharedRequestPoolKind(input.kind)) {
      throw new ApiError("VALIDATION_FAILED", "The request pool kind is invalid.", 400)
    }
    try {
      const cursor = input.cursor !== undefined ? parseRequestPoolCursor(input.cursor) : null
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertProviderPoolVisibility(access)

          const after = cursor ? { createdAt: cursor.createdAt, id: cursor.id } : undefined
          const perSourceLimit = limit + 1
          const deliveryItems =
            input.kind === "errand"
              ? []
              : await listDeliveryRequestPoolCandidates(transaction, {
                  viewerAccountId: input.accountId,
                  limit: perSourceLimit,
                  after,
                })
          const errandItems =
            input.kind === "delivery"
              ? []
              : await listErrandPoolCandidates(transaction, {
                  viewerAccountId: input.accountId,
                  limit: perSourceLimit,
                  after,
                })

          const merged = [...deliveryItems, ...errandItems].sort(comparePoolItems)
          const hasMore = merged.length > limit
          const data = merged.slice(0, limit)
          const last = data[data.length - 1]
          return requestPoolPageSchema.parse({
            data,
            page: {
              hasMore,
              nextCursor:
                hasMore && last
                  ? encodeRequestPoolCursor({ createdAt: last.createdAt, id: last.id })
                  : null,
            },
          })
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: LogisticsActor,
  ): Promise<AccessContext> {
    return loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
  }
}
