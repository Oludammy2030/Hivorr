import { Inject, Injectable } from "@nestjs/common"
import {
  merchantSalesSummarySchema,
  moneyToMinorUnits,
  type MerchantBestSeller,
  type MerchantSalesSummary,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  AnalyticsValidationError,
  buildOrderStatusCounts,
  encodeMerchantBestSellerCursor,
  normaliseAnalyticsLimit,
  normaliseAnalyticsPeriod,
  parseMerchantBestSellerCursor,
  type MerchantBestSellerCursor,
  type NormalisedAnalyticsPeriod,
} from "../../domain/analytics"
import { FinanceEarningsService } from "../finance"
import type { MarketActor } from "./actor"
import { mapMarketError } from "./errors"

/**
 * Seller-only merchant sales analytics (EP-04-041).
 *
 * Caller-scoped by session account: the store is resolved from the caller's
 * own `market.stores` row (one store per seller), and every order/order-item
 * query includes explicit store/seller predicates in addition to forced RLS.
 * Financial totals are reconciled to reportable (released or partially
 * refunded) seller split allocations and wallet release ledger postings through
 * the public finance interface on a realized net-of-refund basis (released item
 * subtotal / seller commission / seller payout; partial payout / zero
 * commission / payout, windowed by `released_at`). Best sellers derive from the
 * reportable orders' immutable original order-item snapshots, so their gross
 * value can exceed the realized summary gross after a partial refund. No client
 * calculation, cross-schema joins, addresses, contacts or other account data
 * are exposed.
 */
export interface MerchantAnalyticsInput extends MarketActor {
  readonly from: string
  readonly to: string
  readonly cursor?: string | undefined
  readonly limit?: number | undefined
}

interface StoreRow {
  id: string
}

interface OrderStatusRow {
  status: string
  count: number | string
}

interface BestSellerRow {
  product_id: string
  title: string
  units_sold: string
  gross_sales: string
}

interface OrderItemTotalsRow {
  order_count: number | string
  item_total: string
}

function normaliseAnalyticsInput(input: MerchantAnalyticsInput): {
  readonly period: NormalisedAnalyticsPeriod
  readonly limit: number
  readonly cursor: MerchantBestSellerCursor | null
} {
  try {
    const period = normaliseAnalyticsPeriod({ from: input.from, to: input.to })
    const limit = normaliseAnalyticsLimit(input.limit)
    const cursor = input.cursor !== undefined ? parseMerchantBestSellerCursor(input.cursor) : null
    return { period, limit, cursor }
  } catch (error) {
    if (error instanceof AnalyticsValidationError) {
      throw new ApiError("VALIDATION_FAILED", error.message, 400)
    }
    throw error
  }
}

@Injectable()
export class MarketAnalyticsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(FinanceEarningsService) private readonly earnings: FinanceEarningsService,
  ) {}

  async getMerchantSalesAnalytics(input: MerchantAnalyticsInput): Promise<MerchantSalesSummary> {
    const { period, limit, cursor } = normaliseAnalyticsInput(input)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const store = await this.loadOwnedStore(transaction, input.accountId)
          const statusCounts = await this.loadOrderStatusCounts(
            transaction,
            store.id,
            input.accountId,
            period,
          )
          const orderStatusCounts = buildOrderStatusCounts(statusCounts)
          const orderCount = Object.values(orderStatusCounts).reduce(
            (total, count) => total + count,
            0,
          )
          const ledger = await this.earnings.readSellerAnalyticsSummaryInTransaction(transaction, {
            accountId: input.accountId,
            from: period.from,
            to: period.to,
          })
          const bestSellers = await this.loadBestSellers(transaction, {
            storeId: store.id,
            orderIds: ledger.orderIds,
            orderItemGross: ledger.orderItemGross,
            cursor,
            limit,
          })
          return merchantSalesSummarySchema.parse({
            storeId: store.id,
            from: period.from,
            to: period.to,
            currency: "NGN",
            orderCount,
            orderStatusCounts,
            grossSales: ledger.grossSales,
            sellerFees: ledger.sellerFees,
            netPayout: ledger.netPayout,
            bestSellers: bestSellers.items,
            nextCursor: bestSellers.nextCursor,
          })
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  private async loadOwnedStore(
    transaction: TransactionContext,
    accountId: string,
  ): Promise<StoreRow> {
    const result = await transaction.query<StoreRow>(
      `select id
         from market.stores
        where owner_account_id = $1::uuid
        limit 1`,
      [accountId],
    )
    const row = result.rows[0]
    if (!row) {
      throw new ApiError("NOT_FOUND", "The merchant analytics record was not found.", 404)
    }
    return row
  }

  private async loadOrderStatusCounts(
    transaction: TransactionContext,
    storeId: string,
    accountId: string,
    period: NormalisedAnalyticsPeriod,
  ): Promise<OrderStatusRow[]> {
    const result = await transaction.query<OrderStatusRow>(
      `select status, count(*)::int as count
         from market.orders
        where store_id = $1::uuid
          and seller_account_id = $2::uuid
          and placed_at >= $3::timestamptz
          and placed_at < $4::timestamptz
        group by status
        order by status asc`,
      [storeId, accountId, period.from, period.to],
    )
    return result.rows
  }

  private async loadBestSellers(
    transaction: TransactionContext,
    input: {
      readonly storeId: string
      readonly orderIds: readonly string[]
      readonly orderItemGross: string
      readonly cursor: MerchantBestSellerCursor | null
      readonly limit: number
    },
  ): Promise<{ readonly items: MerchantBestSeller[]; readonly nextCursor: string | null }> {
    if (input.orderIds.length === 0) return { items: [], nextCursor: null }

    const totals = await transaction.query<OrderItemTotalsRow>(
      `select count(distinct oi.order_id)::int as order_count,
              coalesce(sum(oi.line_subtotal), 0)::numeric(20, 4)::text as item_total
         from market.order_items oi
        where oi.store_id = $1::uuid
          and oi.order_id = any($2::uuid[])`,
      [input.storeId, input.orderIds],
    )
    // Best-seller gross is the immutable original order-item snapshot total for
    // every reportable settlement order; it is reconciled separately from the
    // realized summary gross because a partial refund can reduce seller payout
    // below the original item subtotal.
    const totalRow = totals.rows[0]
    const expectedOrderGross = moneyToMinorUnits(input.orderItemGross)
    const orderGross = moneyToMinorUnits(totalRow?.item_total ?? "")
    if (
      !totalRow ||
      expectedOrderGross === null ||
      orderGross === null ||
      orderGross !== expectedOrderGross ||
      Number(totalRow.order_count) !== input.orderIds.length
    ) {
      throw new ApiError(
        "INTERNAL_ERROR",
        "Merchant analytics could not be reconciled to the order records.",
        500,
      )
    }

    const result = await transaction.query<BestSellerRow>(
      `select oi.product_id,
              max(oi.product_title) as title,
              sum(oi.quantity)::bigint::text as units_sold,
              coalesce(sum(oi.line_subtotal), 0)::numeric(20, 4)::text as gross_sales
         from market.order_items oi
        where oi.store_id = $1::uuid
          and oi.order_id = any($2::uuid[])
        group by oi.product_id
       having (
         $3::bigint is null
         or sum(oi.quantity) < $3::bigint
         or (
           sum(oi.quantity) = $3::bigint
           and (
             sum(oi.line_subtotal) < $4::numeric(20, 4)
             or (
               sum(oi.line_subtotal) = $4::numeric(20, 4)
               and oi.product_id > $5::uuid
             )
           )
         )
       )
       order by sum(oi.quantity) desc,
                sum(oi.line_subtotal) desc,
                oi.product_id asc
       limit $6`,
      [
        input.storeId,
        input.orderIds,
        input.cursor?.unitsSold ?? null,
        input.cursor?.grossSales ?? null,
        input.cursor?.productId ?? null,
        input.limit + 1,
      ],
    )
    const hasMore = result.rows.length > input.limit
    const pageRows = result.rows.slice(0, input.limit)
    const last = pageRows[pageRows.length - 1]
    const nextCursor =
      hasMore && last
        ? encodeMerchantBestSellerCursor({
            unitsSold: last.units_sold,
            grossSales: last.gross_sales,
            productId: last.product_id,
          })
        : null
    return {
      items: pageRows.map((row) => ({
        productId: row.product_id,
        title: row.title,
        unitsSold: Number(row.units_sold),
        grossSales: row.gross_sales,
      })),
      nextCursor,
    }
  }
}
