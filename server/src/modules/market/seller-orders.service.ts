import { Inject, Injectable, Optional } from "@nestjs/common"
import {
  isOrderStatus,
  sellerOrderDetailSchema,
  type Order,
  type OrderEvent,
  type OrderStatus,
  type SellerOrderDetail,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { CancellationRefundService } from "../finance"
import { loadAccessContext } from "../identity"
import { appendAudit, appendOutbox } from "../platform"
import type { MarketActor } from "./actor"
import { isUuid } from "./domain/catalogue"
import {
  canSellerAcceptOrder,
  canSellerCancelOrder,
  encodeOrderListCursor,
  normaliseOrderCancelReason,
  parseOrderListCursor,
} from "./domain/orders"
import { assertIfMatch } from "./etag"
import { mapMarketError, marketCapabilityDenied, marketValidationError } from "./errors"
import {
  acceptOrderFulfilment,
  cancelOrderFulfilment,
  loadLatestFulfilment,
  markOrderFulfilmentReady,
  toFulfilment,
} from "./fulfilment.service"
import {
  commitOrderInventory,
  releaseOrderInventory,
  reserveOrderInventory,
} from "./inventory.service"
import { loadOrderInvoice } from "./invoices.service"
import {
  ORDER_COLUMNS,
  ORDER_ITEM_COLUMNS,
  toIso,
  toIsoNullable,
  toOrder,
  toOrderDetail,
  toOrderEvent,
  type OrderEventRow,
  type OrderItemRow,
  type OrderRow,
} from "./orders.service"

/**
 * Seller order operations over the owning store (EP-04-024).
 *
 * Owner/seller-lane gated (`market.order.fulfil`): incoming own-store orders
 * with deterministic pagination, detail with fulfilment/invoice, append-only
 * order events, accept (atomic stock reservation + fulfilment ACCEPTED),
 * mark ready for dispatch (reserved stock commitment + dispatch-ready outbox
 * signal; rider assignment remains owned by EP-04-020) and pre-dispatch
 * cancellation (stock release + FULL_REFUND obligation recorded without any
 * ledger posting). No seller path creates a rider assignment.
 */
export const SELLER_ORDER_AUDIT_ACTIONS = {
  accepted: "market.order_accepted",
  readyForDispatch: "market.order_ready_for_dispatch",
  cancelled: "market.order_cancelled",
} as const

export interface ListSellerOrdersInput extends MarketActor {
  readonly status?: OrderStatus | undefined
  readonly cursor?: string | undefined
  readonly limit?: number | undefined
}

export interface SellerOrderReadInput extends MarketActor {
  readonly orderId: string
}

export interface SellerOrderActionInput extends SellerOrderReadInput {
  readonly ifMatch?: string | undefined
}

export interface CancelSellerOrderInput extends SellerOrderActionInput {
  readonly reason: string
}

export interface SellerOrderPage {
  readonly data: readonly Order[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

function normaliseOrderId(value: string): string {
  const orderId = value.trim()
  if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
  return orderId
}

function requireOrderFulfilCapability(
  access: AccessContext,
  allowActivityInactiveContinuation: boolean,
): string | undefined {
  const capability = "market.order.fulfil"
  const decision = evaluateCapability(access, capability)
  if (decision.allowed) return capability
  if (allowActivityInactiveContinuation && decision.reason === "ACTIVITY_INACTIVE") {
    const laneCheck = evaluateCapability(
      {
        ...access,
        activities: [...(access.activities ?? []), "market.sell"],
      },
      capability,
    )
    if (laneCheck.allowed) return undefined
  }
  marketCapabilityDenied(decision, {
    activity: "Activate Sell before managing seller orders.",
    verification: "Seller verification must be approved before managing orders.",
    forbidden: "You do not have permission to manage seller orders.",
  })
}

@Injectable()
export class MarketSellerOrdersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Optional()
    @Inject(CancellationRefundService)
    private readonly cancellationRefund?: CancellationRefundService,
  ) {}

  async listMine(input: ListSellerOrdersInput): Promise<SellerOrderPage> {
    const limit = input.limit ?? 20
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError("VALIDATION_FAILED", "The pagination limit is invalid.", 400)
    }
    if (input.status !== undefined && !isOrderStatus(input.status)) {
      throw new ApiError("VALIDATION_FAILED", "The order status filter is invalid.", 400)
    }
    let cursor: { placedAtKey: string; id: string } | null = null
    try {
      cursor = input.cursor ? parseOrderListCursor(input.cursor) : null
    } catch (error) {
      marketValidationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          requireOrderFulfilCapability(access, true)
          const rows = await transaction.query<OrderRow>(
            `select ${ORDER_COLUMNS},
                    to_char(
                      placed_at at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                    ) as placed_at_key
               from market.orders
              where seller_account_id = $1
                and ($2::text is null or status = $2)
                and (
                  $3::timestamptz is null
                  or placed_at < $3::timestamptz
                  or (placed_at = $3::timestamptz and id < $4::uuid)
                )
              order by placed_at desc, id desc
              limit $5`,
            [
              input.accountId,
              input.status ?? null,
              cursor?.placedAtKey ?? null,
              cursor?.id ?? null,
              limit + 1,
            ],
          )
          const hasMore = rows.rows.length > limit
          const pageRows = rows.rows.slice(0, limit)
          const last = pageRows[pageRows.length - 1]
          return {
            data: pageRows.map(toOrder),
            page: {
              hasMore,
              nextCursor:
                hasMore && last && last.placed_at_key
                  ? encodeOrderListCursor({ placedAtKey: last.placed_at_key, id: last.id })
                  : null,
            },
          }
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async getOrder(input: SellerOrderReadInput): Promise<SellerOrderDetail> {
    const orderId = normaliseOrderId(input.orderId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await this.loadSellerOrder(transaction, orderId, input.accountId, {
            lock: false,
            includeAddress: true,
          })
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          requireOrderFulfilCapability(access, true)
          return this.loadSellerDetail(transaction, order)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async listEvents(input: SellerOrderReadInput): Promise<readonly OrderEvent[]> {
    const orderId = normaliseOrderId(input.orderId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await this.loadSellerOrder(transaction, orderId, input.accountId, {
            lock: false,
            includeAddress: false,
          })
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          requireOrderFulfilCapability(access, true)
          const events = await transaction.query<OrderEventRow>(
            `select id, order_id, status, summary, occurred_at
               from market.order_events
              where order_id = $1
              order by occurred_at asc, id asc`,
            [orderId],
          )
          return events.rows.map(toOrderEvent)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async accept(input: SellerOrderActionInput): Promise<SellerOrderDetail> {
    const orderId = normaliseOrderId(input.orderId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await this.loadSellerOrder(transaction, orderId, input.accountId, {
            lock: true,
            includeAddress: true,
          })
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          const capability = requireOrderFulfilCapability(access, false)
          assertIfMatch(
            input.ifMatch,
            toIso(order.updated_at),
            "The order changed since it was read.",
          )
          if (order.status === "ACCEPTED") return this.loadSellerDetail(transaction, order)
          if (!canSellerAcceptOrder(order.status)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a paid order can be accepted.",
              409,
            )
          }

          const store = await transaction.query<{ status: string }>(
            `select status from market.stores where id = $1 and owner_account_id = $2`,
            [order.store_id, input.accountId],
          )
          if (store.rows[0]?.status !== "ACTIVE") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Suspended or closed stores cannot accept new orders.",
              409,
            )
          }

          const itemRows = await this.loadItems(transaction, order.id)
          if (itemRows.length === 0) {
            throw new ApiError("INTERNAL_ERROR", "The order has no items.", 500)
          }
          const reserved = await reserveOrderInventory(transaction, {
            orderId: order.id,
            storeId: order.store_id,
            items: itemRows.map((item) => ({
              productId: item.product_id,
              quantity: item.quantity,
            })),
            actorAccountId: input.accountId,
          })
          const fulfilment = await acceptOrderFulfilment(transaction, order.id)

          const updated = await transaction.query<OrderRow>(
            `update market.orders
                set status = 'ACCEPTED'
              where id = $1 and seller_account_id = $2 and status = 'PAID'
              returning ${ORDER_COLUMNS}`,
            [order.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("CONFLICT", "The order changed during acceptance.", 409)
          const orderView = toOrder(next)

          await transaction.query(
            `insert into market.order_events (order_id, status, summary, actor_account_id)
             values ($1, 'ACCEPTED', 'Order accepted by seller', $2)`,
            [order.id, input.accountId],
          )

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: SELLER_ORDER_AUDIT_ACTIONS.accepted,
            targetType: "market_order",
            targetId: order.id,
            beforeSummary: { status: order.status },
            afterSummary: {
              status: next.status,
              fulfilmentStatus: fulfilment.status,
              storeId: order.store_id,
              itemCount: itemRows.length,
              reservedUnits: reserved.units,
              currency: orderView.currency,
              itemSubtotal: orderView.itemSubtotal,
              deliveryFee: orderView.deliveryFee,
              buyerPayment: orderView.buyerPayment,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            ...(capability === undefined ? {} : { capability }),
          })
          await appendOutbox(transaction.client, {
            eventType: "market.order_accepted",
            aggregateType: "market_order",
            aggregateId: order.id,
            payload: {
              orderId: order.id,
              buyerAccountId: order.buyer_account_id,
              sellerAccountId: order.seller_account_id,
              storeId: order.store_id,
              status: next.status,
              fulfilmentStatus: fulfilment.status,
              itemCount: itemRows.length,
              reservedUnits: reserved.units,
              acceptedAt: toIsoNullable(next.accepted_at),
              currency: orderView.currency,
              itemSubtotal: orderView.itemSubtotal,
              deliveryFee: orderView.deliveryFee,
              buyerPayment: orderView.buyerPayment,
            },
          })

          return this.loadSellerDetail(transaction, {
            ...next,
            delivery_address: order.delivery_address,
          })
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async markReady(input: SellerOrderActionInput): Promise<SellerOrderDetail> {
    const orderId = normaliseOrderId(input.orderId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await this.loadSellerOrder(transaction, orderId, input.accountId, {
            lock: true,
            includeAddress: true,
          })
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          const capability = requireOrderFulfilCapability(access, true)
          assertIfMatch(
            input.ifMatch,
            toIso(order.updated_at),
            "The order changed since it was read.",
          )
          if (order.status === "READY_FOR_DISPATCH") {
            return this.loadSellerDetail(transaction, order)
          }
          if (order.status !== "ACCEPTED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only an accepted order can be marked ready for dispatch.",
              409,
            )
          }

          const itemRows = await this.loadItems(transaction, order.id)
          if (itemRows.length === 0) {
            throw new ApiError("INTERNAL_ERROR", "The order has no items.", 500)
          }
          const committed = await commitOrderInventory(transaction, {
            orderId: order.id,
            storeId: order.store_id,
            items: itemRows.map((item) => ({
              productId: item.product_id,
              quantity: item.quantity,
            })),
            actorAccountId: input.accountId,
          })
          const fulfilment = await markOrderFulfilmentReady(transaction, order.id)

          const updated = await transaction.query<OrderRow>(
            `update market.orders
                set status = 'READY_FOR_DISPATCH'
              where id = $1 and seller_account_id = $2 and status = 'ACCEPTED'
              returning ${ORDER_COLUMNS}`,
            [order.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) {
            throw new ApiError("CONFLICT", "The order changed before dispatch readiness.", 409)
          }

          await transaction.query(
            `insert into market.order_events (order_id, status, summary, actor_account_id)
             values ($1, 'READY_FOR_DISPATCH', 'Order ready for dispatch', $2)`,
            [order.id, input.accountId],
          )

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: SELLER_ORDER_AUDIT_ACTIONS.readyForDispatch,
            targetType: "market_order",
            targetId: order.id,
            beforeSummary: { status: order.status },
            afterSummary: {
              status: next.status,
              fulfilmentStatus: fulfilment.status,
              storeId: order.store_id,
              itemCount: itemRows.length,
              committedUnits: committed.units,
              dispatchReady: true,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            ...(capability === undefined ? {} : { capability }),
          })
          await appendOutbox(transaction.client, {
            eventType: "market.order_ready_for_dispatch",
            aggregateType: "market_order",
            aggregateId: order.id,
            payload: {
              orderId: order.id,
              buyerAccountId: order.buyer_account_id,
              sellerAccountId: order.seller_account_id,
              storeId: order.store_id,
              status: next.status,
              fulfilmentStatus: fulfilment.status,
              committedUnits: committed.units,
              dispatchReady: true,
              readyForDispatchAt: toIsoNullable(fulfilment.ready_for_dispatch_at),
            },
          })

          return this.loadSellerDetail(transaction, {
            ...next,
            delivery_address: order.delivery_address,
          })
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async cancel(input: CancelSellerOrderInput): Promise<SellerOrderDetail> {
    const orderId = normaliseOrderId(input.orderId)
    let reason: string
    try {
      reason = normaliseOrderCancelReason(input.reason)
    } catch (error) {
      marketValidationError(error)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await this.loadSellerOrder(transaction, orderId, input.accountId, {
            lock: true,
            includeAddress: true,
          })
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          const capability = requireOrderFulfilCapability(access, true)
          assertIfMatch(
            input.ifMatch,
            toIso(order.updated_at),
            "The order changed since it was read.",
          )
          if (order.status === "CANCELLED") {
            return this.loadSellerDetail(transaction, order)
          }
          if (!canSellerCancelOrder(order.status)) {
            throw new ApiError(
              "CANCELLATION_NOT_PERMITTED",
              "Only a pre-dispatch order can be cancelled by the seller; use the dispute route after dispatch.",
              409,
            )
          }

          const updated = await transaction.query<OrderRow>(
            `update market.orders
                set status = 'CANCELLED'
              where id = $1 and seller_account_id = $2 and status = $3
              returning ${ORDER_COLUMNS}`,
            [order.id, input.accountId, order.status],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("CONFLICT", "The order changed during cancellation.", 409)

          const fulfilment = await cancelOrderFulfilment(transaction, order.id)
          const stockRelease = await releaseOrderInventory(transaction, { orderId: order.id })

          await transaction.query(
            `insert into market.order_events (order_id, status, summary, actor_account_id)
             values ($1, 'CANCELLED', 'Order cancelled by seller', $2)`,
            [order.id, input.accountId],
          )

          const refund = this.cancellationRefund
            ? await this.cancellationRefund.refundPreDispatchInTransaction(transaction, {
                activityId: "market.buy",
                activityRef: order.id,
                buyerAccountId: order.buyer_account_id,
                actor: {
                  accountId: input.accountId,
                  userId: input.userId,
                  audience: input.context.audience,
                  environment: input.context.environment,
                  ip: input.context.ip,
                  userAgent: input.context.userAgent,
                  correlationId: input.context.correlationId,
                  ...(capability === undefined ? {} : { capability }),
                },
                reason,
                escrowToState: "cancelled",
              })
            : null
          if (this.cancellationRefund) {
            // The finance refund runs under the buyer's RLS identity; restore
            // the seller's identity before reading seller order detail.
            await transaction.setIdentity({ accountId: input.accountId, userId: input.userId })
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: SELLER_ORDER_AUDIT_ACTIONS.cancelled,
            targetType: "market_order",
            targetId: order.id,
            beforeSummary: { status: order.status },
            afterSummary: {
              status: next.status,
              cancelledBy: "seller",
              beforeDispatch: true,
              refundRoute: "FULL_REFUND",
              fulfilmentStatus: fulfilment?.status ?? null,
              stockReleasedUnits: stockRelease.units,
              stockReleased: stockRelease.units > 0,
              refundId: refund?.refund.id ?? null,
              refundEntryId: refund?.refund.refundEntryId ?? null,
              refundedAmount: refund?.refund.buyerRefund ?? null,
              settlementStatus: refund?.settlementStatus ?? null,
            },
            reason,
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            ...(capability === undefined ? {} : { capability }),
          })
          await appendOutbox(transaction.client, {
            eventType: "market.order_cancelled",
            aggregateType: "market_order",
            aggregateId: order.id,
            payload: {
              orderId: order.id,
              buyerAccountId: order.buyer_account_id,
              sellerAccountId: order.seller_account_id,
              storeId: order.store_id,
              previousStatus: order.status,
              status: next.status,
              cancelledBy: "seller",
              beforeDispatch: true,
              refundRoute: "FULL_REFUND",
              fulfilmentStatus: fulfilment?.status ?? null,
              stockReleasedUnits: stockRelease.units,
              refundId: refund?.refund.id ?? null,
              refundEntryId: refund?.refund.refundEntryId ?? null,
              refundedAmount: refund?.refund.buyerRefund ?? null,
              settlementStatus: refund?.settlementStatus ?? null,
              cancelledAt: toIsoNullable(next.cancelled_at),
            },
          })

          return this.loadSellerDetail(transaction, {
            ...next,
            delivery_address: order.delivery_address,
          })
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  private async loadSellerOrder(
    transaction: TransactionContext,
    orderId: string,
    sellerAccountId: string,
    options: { readonly lock: boolean; readonly includeAddress: boolean },
  ): Promise<OrderRow | null> {
    const result = await transaction.query<OrderRow>(
      `select ${ORDER_COLUMNS}${options.includeAddress ? ", delivery_address" : ""}
         from market.orders
        where id = $1 and seller_account_id = $2
        ${options.lock ? "for update" : ""}`,
      [orderId, sellerAccountId],
    )
    return result.rows[0] ?? null
  }

  private async loadItems(
    transaction: TransactionContext,
    orderId: string,
  ): Promise<readonly OrderItemRow[]> {
    const result = await transaction.query<OrderItemRow>(
      `select ${ORDER_ITEM_COLUMNS}
         from market.order_items
        where order_id = $1
        order by created_at asc, id asc`,
      [orderId],
    )
    return result.rows
  }

  private async loadSellerDetail(
    transaction: TransactionContext,
    order: OrderRow,
  ): Promise<SellerOrderDetail> {
    const items = await this.loadItems(transaction, order.id)
    const fulfilment = await loadLatestFulfilment(transaction, order.id)
    const invoice = await loadOrderInvoice(transaction, order.id)
    return sellerOrderDetailSchema.parse({
      ...toOrderDetail(order, items),
      fulfilment: fulfilment ? toFulfilment(fulfilment) : null,
      invoice,
    })
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: MarketActor,
  ): Promise<AccessContext> {
    return loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
  }
}
