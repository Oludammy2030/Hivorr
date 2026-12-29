import { Inject, Injectable } from "@nestjs/common"
import { riderPerformanceSummarySchema, type RiderPerformanceSummary } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  AnalyticsValidationError,
  RIDER_ON_TIME_SLA_HOURS,
  combineRatingStats,
  computeOnTimeRate,
  encodeRiderDeliveryCursor,
  normaliseAnalyticsLimit,
  normaliseAnalyticsPeriod,
  parseRiderDeliveryCursor,
  type NormalisedAnalyticsPeriod,
  type RiderDeliveryCursor,
} from "../../domain/analytics"
import { ErrandsRatingsService } from "../errands"
import { FinanceEarningsService } from "../finance"
import { MarketRatingsService } from "../market"
import type { LogisticsActor } from "./actor"
import { mapLogisticsError } from "./errors"

/**
 * Caller-only rider performance read model (EP-04-041).
 *
 * The rider account is always the session account; no target account id is
 * accepted from a query or body. Completed deliveries and on-time rates derive
 * from server-recorded delivery completion and assignment acceptance
 * timestamps (D-04-09/EP-04-041 documented 24-hour SLA rule, no ETA or AI);
 * earnings reconcile to reportable (released and partially refunded) rider
 * split allocations and wallet ledger postings through the public finance
 * interface; ratings combine exact revealed, non-moderated order/errand rating
 * counts and sums through the public ratings interfaces (the current lifetime
 * D-04-09 reputation aggregate, as returned by the existing rating summaries;
 * period scopes deliveries and ledger-reconciled earnings). No address,
 * contact, evidence, proof metadata or
 * other-account data is returned.
 */
export interface RiderPerformanceInput extends LogisticsActor {
  readonly from: string
  readonly to: string
  readonly cursor?: string | undefined
  readonly limit?: number | undefined
}

interface ProviderProfileRow {
  id: string
}

interface DeliveryCountsRow {
  completed_deliveries: number | string
  on_time_deliveries: number | string
}

interface DeliveryRow {
  delivery_id: string
  context_type: "order" | "errand"
  context_id: string
  accepted_at: string | Date
  completed_at: string | Date
  completed_at_key: string
  on_time: boolean
}

function normaliseRiderPerformanceInput(input: RiderPerformanceInput): {
  readonly period: NormalisedAnalyticsPeriod
  readonly limit: number
  readonly cursor: RiderDeliveryCursor | null
} {
  try {
    const period = normaliseAnalyticsPeriod({ from: input.from, to: input.to })
    const limit = normaliseAnalyticsLimit(input.limit)
    const cursor = input.cursor !== undefined ? parseRiderDeliveryCursor(input.cursor) : null
    return { period, limit, cursor }
  } catch (error) {
    if (error instanceof AnalyticsValidationError) {
      throw new ApiError("VALIDATION_FAILED", error.message, 400)
    }
    throw error
  }
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

@Injectable()
export class LogisticsRiderPerformanceService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(FinanceEarningsService) private readonly earnings: FinanceEarningsService,
    @Inject(MarketRatingsService) private readonly marketRatings: MarketRatingsService,
    @Inject(ErrandsRatingsService) private readonly errandRatings: ErrandsRatingsService,
  ) {}

  async getRiderPerformance(input: RiderPerformanceInput): Promise<RiderPerformanceSummary> {
    const { period, limit, cursor } = normaliseRiderPerformanceInput(input)
    try {
      const deliveryData = await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.assertOwnProviderProfile(transaction, input.accountId)
          const counts = await this.loadCompletedDeliveryCounts(
            transaction,
            input.accountId,
            period,
          )
          const page = await this.loadCompletedDeliveries(transaction, {
            accountId: input.accountId,
            period,
            cursor,
            limit,
          })
          const ledger = await this.earnings.readRiderPerformanceEarningsInTransaction(
            transaction,
            {
              accountId: input.accountId,
              from: period.from,
              to: period.to,
            },
          )
          return { counts, page, totalEarnings: ledger.totalEarnings }
        },
      )

      const marketStats = await this.marketRatings.getRiderRatingStats({
        accountId: input.accountId,
        userId: input.userId,
        context: input.context,
        riderAccountId: input.accountId,
      })
      const errandStats = await this.errandRatings.getRiderRatingStats({
        accountId: input.accountId,
        userId: input.userId,
        context: input.context,
        riderAccountId: input.accountId,
      })
      const rating = combineRatingStats([
        { ratingCount: marketStats.ratingCount, ratingSum: marketStats.ratingSum },
        { ratingCount: errandStats.ratingCount, ratingSum: errandStats.ratingSum },
      ])
      const completedDeliveries = Number(deliveryData.counts.completed_deliveries)
      const onTimeDeliveries = Number(deliveryData.counts.on_time_deliveries)
      const onTimeRate = computeOnTimeRate(onTimeDeliveries, completedDeliveries)
      return riderPerformanceSummarySchema.parse({
        riderAccountId: input.accountId,
        from: period.from,
        to: period.to,
        currency: "NGN",
        completedDeliveries,
        onTimeDeliveries,
        onTimeRate,
        ratingCount: rating.ratingCount,
        ratingAverage: rating.ratingAverage,
        totalEarnings: deliveryData.totalEarnings,
        deliveries: deliveryData.page.items,
        nextCursor: deliveryData.page.nextCursor,
      })
    } catch (error) {
      if (error instanceof AnalyticsValidationError) {
        throw new ApiError(
          "INTERNAL_ERROR",
          "The rider performance metrics could not be reconciled.",
          500,
        )
      }
      mapLogisticsError(error)
    }
  }

  private async assertOwnProviderProfile(
    transaction: TransactionContext,
    accountId: string,
  ): Promise<ProviderProfileRow> {
    const result = await transaction.query<ProviderProfileRow>(
      `select id
         from logistics.provider_profiles
        where account_id = $1::uuid
        limit 1`,
      [accountId],
    )
    const row = result.rows[0]
    if (!row) {
      throw new ApiError("NOT_FOUND", "The rider performance record was not found.", 404)
    }
    return row
  }

  private async loadCompletedDeliveryCounts(
    transaction: TransactionContext,
    accountId: string,
    period: NormalisedAnalyticsPeriod,
  ): Promise<DeliveryCountsRow> {
    const result = await transaction.query<DeliveryCountsRow>(
      `select count(*)::int as completed_deliveries,
              count(*) filter (
                where a.accepted_at is not null
                  and d.completed_at is not null
                  and d.completed_at >= a.accepted_at
                  and d.completed_at <= a.accepted_at + make_interval(hours => $4::int)
              )::int as on_time_deliveries
         from logistics.deliveries d
         join logistics.assignments a on a.id = d.assignment_id
        where d.provider_account_id = $1::uuid
          and d.status = 'DELIVERED'
          and d.completed_at >= $2::timestamptz
          and d.completed_at < $3::timestamptz`,
      [accountId, period.from, period.to, RIDER_ON_TIME_SLA_HOURS],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("INTERNAL_ERROR", "The rider delivery counts are missing.", 500)
    return row
  }

  private async loadCompletedDeliveries(
    transaction: TransactionContext,
    input: {
      readonly accountId: string
      readonly period: NormalisedAnalyticsPeriod
      readonly cursor: RiderDeliveryCursor | null
      readonly limit: number
    },
  ): Promise<{
    readonly items: readonly {
      readonly deliveryId: string
      readonly contextType: "order" | "errand"
      readonly contextId: string
      readonly acceptedAt: string
      readonly completedAt: string
      readonly onTime: boolean
    }[]
    readonly nextCursor: string | null
  }> {
    const result = await transaction.query<DeliveryRow>(
      `select d.id as delivery_id,
              d.context_type,
              d.context_id,
              a.accepted_at,
              d.completed_at,
              to_char(
                d.completed_at at time zone 'UTC',
                'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
              ) as completed_at_key,
              (
                a.accepted_at is not null
                and d.completed_at >= a.accepted_at
                and d.completed_at <= a.accepted_at + make_interval(hours => $6::int)
              ) as on_time
         from logistics.deliveries d
         join logistics.assignments a on a.id = d.assignment_id
        where d.provider_account_id = $1::uuid
          and d.status = 'DELIVERED'
          and d.completed_at >= $2::timestamptz
          and d.completed_at < $3::timestamptz
          and (
            $4::timestamptz is null
            or d.completed_at < $4::timestamptz
            or (d.completed_at = $4::timestamptz and d.id < $5::uuid)
          )
        order by d.completed_at desc, d.id desc
        limit $7`,
      [
        input.accountId,
        input.period.from,
        input.period.to,
        input.cursor?.completedAtKey ?? null,
        input.cursor?.deliveryId ?? null,
        RIDER_ON_TIME_SLA_HOURS,
        input.limit + 1,
      ],
    )
    const hasMore = result.rows.length > input.limit
    const pageRows = result.rows.slice(0, input.limit)
    const last = pageRows[pageRows.length - 1]
    return {
      items: pageRows.map((row) => ({
        deliveryId: row.delivery_id,
        contextType: row.context_type,
        contextId: row.context_id,
        acceptedAt: toIso(row.accepted_at),
        completedAt: toIso(row.completed_at),
        onTime: row.on_time,
      })),
      nextCursor:
        hasMore && last
          ? encodeRiderDeliveryCursor({
              completedAtKey: last.completed_at_key,
              deliveryId: last.delivery_id,
            })
          : null,
    }
  }
}
