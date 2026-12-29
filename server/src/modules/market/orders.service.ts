import { Inject, Injectable, Optional } from "@nestjs/common"
import {
  isOrderStatus,
  moneyAmountSchema,
  postalAddressSchema,
  type Order,
  type OrderDetail,
  type OrderEvent,
  type OrderItem,
  type OrderStatus,
  type PostalAddress,
  type SplitSettlement,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { IDEMPOTENCY_KEY_TTL_MS } from "../../common/idempotency"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import {
  CancellationRefundService,
  SplitSettlementDenialError,
  SplitSettlementService,
  type SplitActor,
} from "../finance"
import { loadAccessContext } from "../identity"
import { appendAudit, appendOutbox, claimIdempotency, completeIdempotency } from "../platform"
import type { MarketActor } from "./actor"
import { MarketCheckoutService, type PreparedCheckout } from "./checkout.service"
import { isUuid } from "./domain/catalogue"
import {
  canBuyerCancelOrder,
  encodeOrderListCursor,
  normaliseDeliveryAddress,
  normaliseOrderCancelReason,
  parseOrderListCursor,
} from "./domain/orders"
import { assertIfMatch } from "./etag"
import { mapMarketError, marketCapabilityDenied, marketValidationError } from "./errors"
import { releaseOrderInventory } from "./inventory.service"
import { loadDeliveryFeeConfigurations, loadSellerCommissionConfigurations } from "./pricing-config"

export interface PlaceOrderInput extends MarketActor {
  readonly deliveryAddress: PostalAddress
  readonly idempotencyKey: string
  readonly requestHash: string
}

export interface OrderReadInput extends MarketActor {
  readonly orderId: string
}

export interface ListOrdersInput extends MarketActor {
  readonly status?: OrderStatus | undefined
  readonly cursor?: string | undefined
  readonly limit?: number | undefined
}

export interface CancelOrderInput extends OrderReadInput {
  readonly reason: string
  readonly ifMatch?: string | undefined
}

export interface FundOrderInput extends MarketActor {
  readonly orderId: string
  readonly idempotencyKey: string
  readonly requestHash: string
}

export interface ConfirmOrderInput extends OrderReadInput {
  readonly ifMatch?: string | undefined
}

export interface SettlementOrderInput extends OrderReadInput {}

export interface SystemOrderReleaseInput {
  readonly orderId: string
  readonly buyerAccountId: string
  readonly environment: string
}

export interface SystemOrderReleaseResult {
  readonly released: boolean
  readonly reasonCode: string | null
}

export interface OrderPage {
  readonly data: readonly Order[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

export const ORDER_AUDIT_ACTIONS = {
  placed: "market.order_placed",
  cancelled: "market.order_cancelled",
  funded: "market.order_funded",
  completed: "market.order_completed",
  autoReleased: "market.order_auto_released",
} as const

const IDEMPOTENCY_SCOPE = "market.order.place"
const ORDER_FUND_IDEMPOTENCY_SCOPE = "market.order.fund"
const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"

export const ORDER_COLUMNS = `id, buyer_account_id, seller_account_id, store_id, rider_account_id,
  status, item_subtotal, delivery_fee, buyer_payment, currency, invoice_reference,
  placed_at, paid_at, accepted_at, dispatched_at, delivered_at, completed_at,
  cancelled_at, created_at, updated_at`

export const ORDER_ITEM_COLUMNS = `id, order_id, product_id, store_id, product_title, sku,
  unit_price_amount, quantity, line_subtotal, currency, created_at`

export interface OrderRow {
  id: string
  buyer_account_id: string
  seller_account_id: string
  store_id: string
  rider_account_id: string | null
  status: OrderStatus
  item_subtotal: string | number
  delivery_fee: string | number
  buyer_payment: string | number
  currency: string
  invoice_reference: string | null
  placed_at: string | Date
  paid_at: string | Date | null
  accepted_at: string | Date | null
  dispatched_at: string | Date | null
  delivered_at: string | Date | null
  completed_at: string | Date | null
  cancelled_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
  delivery_address?: unknown
  placed_at_key?: string | null
}

export interface OrderItemRow {
  id: string
  order_id: string
  product_id: string
  store_id: string
  product_title: string
  sku: string | null
  unit_price_amount: string | number
  quantity: number
  line_subtotal: string | number
  currency: string
  created_at: string | Date
}

export interface OrderEventRow {
  id: string
  order_id: string
  status: OrderStatus
  summary: string
  occurred_at: string | Date
}

export function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

export function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function moneyText(value: string | number): string {
  const text = String(value)
  return moneyAmountSchema.safeParse(text).success ? text : String(Number(text).toFixed(4))
}

export function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    buyerAccountId: row.buyer_account_id,
    sellerAccountId: row.seller_account_id,
    storeId: row.store_id,
    riderAccountId: row.rider_account_id,
    status: row.status,
    itemSubtotal: moneyText(row.item_subtotal),
    deliveryFee: moneyText(row.delivery_fee),
    buyerPayment: moneyText(row.buyer_payment),
    currency: row.currency as Order["currency"],
    invoiceReference: row.invoice_reference,
    placedAt: toIso(row.placed_at),
    paidAt: toIsoNullable(row.paid_at),
    acceptedAt: toIsoNullable(row.accepted_at),
    dispatchedAt: toIsoNullable(row.dispatched_at),
    deliveredAt: toIsoNullable(row.delivered_at),
    completedAt: toIsoNullable(row.completed_at),
    cancelledAt: toIsoNullable(row.cancelled_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

export function toOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    productId: row.product_id,
    storeId: row.store_id,
    productTitle: row.product_title,
    sku: row.sku,
    unitPriceAmount: moneyText(row.unit_price_amount),
    quantity: row.quantity,
    lineSubtotalAmount: moneyText(row.line_subtotal),
    currency: row.currency as OrderItem["currency"],
  }
}

export function parseStoredAddress(value: unknown): PostalAddress {
  let parsedValue = value
  if (typeof value === "string") {
    try {
      parsedValue = JSON.parse(value)
    } catch {
      throw new ApiError("INTERNAL_ERROR", "The stored order address is unreadable.", 500)
    }
  }
  const parsed = postalAddressSchema.safeParse(parsedValue)
  if (!parsed.success) {
    throw new ApiError("INTERNAL_ERROR", "The stored order address is invalid.", 500)
  }
  return parsed.data
}

export function toOrderDetail(row: OrderRow, items: readonly OrderItemRow[]): OrderDetail {
  return {
    ...toOrder(row),
    deliveryAddress: parseStoredAddress(row.delivery_address),
    items: items.map(toOrderItem),
  }
}

export function toOrderEvent(row: OrderEventRow): OrderEvent {
  return {
    id: row.id,
    orderId: row.order_id,
    status: row.status,
    summary: row.summary,
    occurredAt: toIso(row.occurred_at),
  }
}

function assertOrderPlaceCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "market.order.place")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: "Activate Buy before checkout or placing an order.",
    kyc: "Verify your identity to KYC tier 1 before placing an order.",
    forbidden: "You do not have permission to place an order.",
  })
}

function assertOrderCancelCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "market.order.cancel")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: "Activate Buy before cancelling an order.",
    forbidden: "You do not have permission to cancel this order.",
  })
}

function assertOrderPlaceCapabilityOrContinuation(access: AccessContext): string {
  const capability = "market.order.place"
  const decision = evaluateCapability(access, capability)
  if (decision.allowed) return capability
  if (decision.reason === "ACTIVITY_INACTIVE") {
    const continuation = evaluateCapability(
      {
        ...access,
        activities: [...(access.activities ?? []), "market.buy"],
      },
      capability,
    )
    if (continuation.allowed) return capability
  }
  marketCapabilityDenied(decision, {
    activity: "Activate Buy before funding or confirming an order.",
    kyc: "Verify your identity to KYC tier 1 before funding or confirming an order.",
    forbidden: "You do not have permission to fund or confirm this order.",
  })
}

function splitActorFor(input: MarketActor, capability: string): SplitActor {
  return {
    accountId: input.accountId,
    userId: input.userId,
    audience: input.context.audience,
    environment: input.context.environment,
    ip: input.context.ip,
    userAgent: input.context.userAgent,
    correlationId: input.context.correlationId,
    capability,
  }
}

@Injectable()
export class MarketOrdersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    // Required by Nest DI for API routes (provider always registered); typed
    // as possibly undefined only so the worker can construct a release-only
    // instance without a checkout dependency.
    @Inject(MarketCheckoutService)
    private readonly checkout: MarketCheckoutService | undefined,
    @Optional()
    @Inject(SplitSettlementService)
    private readonly splitSettlement?: SplitSettlementService,
    @Optional()
    @Inject(CancellationRefundService)
    private readonly cancellationRefund?: CancellationRefundService,
  ) {}

  private requireCheckout(): MarketCheckoutService {
    if (!this.checkout) {
      throw new ApiError(
        "INTERNAL_ERROR",
        "Checkout is not configured for this market order service instance.",
        500,
      )
    }
    return this.checkout
  }

  async placeOrder(input: PlaceOrderInput): Promise<OrderDetail> {
    let deliveryAddress: PostalAddress
    try {
      deliveryAddress = normaliseDeliveryAddress(input.deliveryAddress)
    } catch (error) {
      marketValidationError(error)
    }
    const rawKey = input.idempotencyKey.trim()
    if (rawKey.length === 0) {
      throw new ApiError("VALIDATION_FAILED", "An Idempotency-Key header is required.", 400)
    }
    const idempotencyKey = `${IDEMPOTENCY_SCOPE}:${input.accountId}:${rawKey}`

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const claim = await claimIdempotency(transaction.client, {
            key: idempotencyKey,
            scope: IDEMPOTENCY_SCOPE,
            requestHash: input.requestHash,
            expiresAt: new Date(Date.now() + IDEMPOTENCY_KEY_TTL_MS).toISOString(),
          })
          if (claim.status === "conflict") {
            throw new ApiError(
              "CONFLICT",
              "That idempotency key was used for a different request.",
              409,
            )
          }
          if (claim.status === "replay") {
            return claim.responseBody as OrderDetail
          }

          const access = await this.loadAccess(transaction, input)
          assertOrderPlaceCapability(access)

          const prepared: PreparedCheckout = await this.requireCheckout().prepareInTransaction(
            transaction,
            {
              accountId: input.accountId,
              deliveryAddress,
            },
          )
          const breakdown = prepared.quote.breakdown

          const store = await transaction.query<{ name: string }>(
            `select name
               from market.stores
              where id = $1 and owner_account_id = $2`,
            [prepared.cart.storeId, prepared.cart.sellerAccountId],
          )
          const pickupArea = store.rows[0]?.name?.trim()
          if (!pickupArea) {
            throw new ApiError("INTERNAL_ERROR", "The pickup area could not be resolved.", 500)
          }

          const inserted = await transaction.query<OrderRow>(
            `insert into market.orders
               (buyer_account_id, store_id, cart_id, item_subtotal, delivery_fee,
                buyer_payment, currency, delivery_address,
                delivery_distance_km, delivery_weight_kg, pickup_area, quoted_rider_payout)
             values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12)
             returning ${ORDER_COLUMNS}`,
            [
              input.accountId,
              prepared.cart.storeId,
              prepared.cart.cartId,
              breakdown.itemSubtotal,
              breakdown.deliveryFee,
              breakdown.buyerPayment,
              breakdown.currency,
              JSON.stringify(deliveryAddress),
              prepared.distanceKm,
              prepared.cart.weightKg,
              pickupArea,
              breakdown.riderPayout,
            ],
          )
          const order = inserted.rows[0]
          if (!order) {
            throw new ApiError("INTERNAL_ERROR", "The order could not be created.", 500)
          }

          const itemRows: OrderItemRow[] = []
          for (const item of prepared.cart.items) {
            const insertedItem = await transaction.query<OrderItemRow>(
              `insert into market.order_items (order_id, product_id, quantity)
               values ($1, $2, $3)
               returning ${ORDER_ITEM_COLUMNS}`,
              [order.id, item.productId, item.quantity],
            )
            const row = insertedItem.rows[0]
            if (!row) {
              throw new ApiError("INTERNAL_ERROR", "The order item could not be created.", 500)
            }
            itemRows.push(row)
          }

          await transaction.query(
            `insert into market.order_events (order_id, status, summary, actor_account_id)
             values ($1, 'PENDING_PAYMENT', 'Order placed', $2)`,
            [order.id, input.accountId],
          )

          const checkedOut = await transaction.query<{ id: string }>(
            `update market.carts
                set status = 'CHECKED_OUT'
              where id = $1 and buyer_account_id = $2 and status = 'ACTIVE'
              returning id`,
            [prepared.cart.cartId, input.accountId],
          )
          if (!checkedOut.rows[0]) {
            throw new ApiError("CONFLICT", "The cart changed during checkout.", 409)
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: ORDER_AUDIT_ACTIONS.placed,
            targetType: "market_order",
            targetId: order.id,
            afterSummary: {
              status: order.status,
              storeId: order.store_id,
              sellerAccountId: order.seller_account_id,
              itemCount: itemRows.length,
              itemSubtotal: breakdown.itemSubtotal,
              deliveryFee: breakdown.deliveryFee,
              buyerPayment: breakdown.buyerPayment,
              currency: breakdown.currency,
              hasDeliveryAddress: true,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            capability: "market.order.place",
          })

          await appendOutbox(transaction.client, {
            eventType: "market.order_placed",
            aggregateType: "market_order",
            aggregateId: order.id,
            payload: {
              orderId: order.id,
              buyerAccountId: order.buyer_account_id,
              sellerAccountId: order.seller_account_id,
              storeId: order.store_id,
              status: order.status,
              placedAt: toIso(order.placed_at),
            },
          })

          const detail = toOrderDetail(
            {
              ...order,
              delivery_address: deliveryAddress,
            },
            itemRows,
          )
          await completeIdempotency(transaction.client, {
            key: idempotencyKey,
            responseStatus: 201,
            responseBody: detail,
          })
          return detail
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  /**
   * Funds one order into the EP-02 escrow account from the buyer's wallet and
   * moves PENDING_PAYMENT -> PAID in the same transaction. Idempotent replay of
   * the same key returns the original settlement statement; no client amount,
   * split or payee is accepted.
   */
  async fundOrder(input: FundOrderInput): Promise<SplitSettlement> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    const rawKey = input.idempotencyKey.trim()
    if (rawKey.length === 0) {
      throw new ApiError("VALIDATION_FAILED", "An Idempotency-Key header is required.", 400)
    }
    const idempotencyKey = `${ORDER_FUND_IDEMPOTENCY_SCOPE}:${input.accountId}:${rawKey}`
    const split = this.requireSplitSettlement()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const claim = await claimIdempotency(transaction.client, {
            key: idempotencyKey,
            scope: ORDER_FUND_IDEMPOTENCY_SCOPE,
            requestHash: input.requestHash,
            expiresAt: new Date(Date.now() + IDEMPOTENCY_KEY_TTL_MS).toISOString(),
          })
          if (claim.status === "conflict") {
            throw new ApiError(
              "CONFLICT",
              "That idempotency key was used for a different request.",
              409,
            )
          }
          if (claim.status === "replay") {
            return claim.responseBody as SplitSettlement
          }

          const access = await this.loadAccess(transaction, input)
          const capability = assertOrderPlaceCapabilityOrContinuation(access)
          const result = await transaction.query<OrderRow>(
            `select ${ORDER_COLUMNS}
               from market.orders
              where id = $1 and buyer_account_id = $2
              for update`,
            [orderId, input.accountId],
          )
          const order = result.rows[0]
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          if (order.status !== "PENDING_PAYMENT") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only an order awaiting payment can be funded.",
              409,
            )
          }

          const feeConfigurations = await loadDeliveryFeeConfigurations(transaction)
          const commissionConfigurations = await loadSellerCommissionConfigurations(transaction)
          const clock = await transaction.query<{ at: string | Date }>("select now() as at")
          const atRaw = clock.rows[0]?.at
          if (!atRaw) {
            throw new ApiError("INTERNAL_ERROR", "The funding clock could not be resolved.", 500)
          }
          const at = toIso(atRaw)

          const view = await split.fundInTransaction(transaction, {
            activity: {
              activityId: "market.buy",
              activityRef: order.id,
              buyerAccountId: order.buyer_account_id,
              sellerAccountId: order.seller_account_id,
              riderAccountId: order.rider_account_id,
              currency: order.currency,
              itemSubtotal: moneyText(order.item_subtotal),
              deliveryFee: moneyText(order.delivery_fee),
              buyerPayment: moneyText(order.buyer_payment),
            },
            feeConfigurations,
            commissionConfigurations,
            at,
            actor: splitActorFor(input, capability),
          })

          const updated = await transaction.query<OrderRow>(
            `update market.orders
                set status = 'PAID'
              where id = $1 and buyer_account_id = $2 and status = 'PENDING_PAYMENT'
              returning ${ORDER_COLUMNS}`,
            [order.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("CONFLICT", "The order changed while funding.", 409)

          await transaction.query(
            `insert into market.order_events (order_id, status, summary, actor_account_id)
             values ($1, 'PAID', 'Order funded into escrow', $2)`,
            [order.id, input.accountId],
          )
          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: ORDER_AUDIT_ACTIONS.funded,
            targetType: "market_order",
            targetId: order.id,
            beforeSummary: { status: order.status },
            afterSummary: {
              status: next.status,
              settlementId: view.id,
              escrowId: view.escrowId,
              fundingEntryId: view.fundingEntryId,
              buyerPayment: view.buyerPayment,
              escrowIn: view.escrowIn,
              held: view.held,
              currency: view.currency,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            capability,
          })
          await appendOutbox(transaction.client, {
            eventType: "market.order_paid",
            aggregateType: "market_order",
            aggregateId: order.id,
            payload: {
              orderId: order.id,
              buyerAccountId: next.buyer_account_id,
              sellerAccountId: next.seller_account_id,
              storeId: next.store_id,
              status: next.status,
              paidAt: toIsoNullable(next.paid_at),
            },
          })
          await completeIdempotency(transaction.client, {
            key: idempotencyKey,
            responseStatus: 201,
            responseBody: view,
          })
          return view
        },
      )
    } catch (error) {
      if (error instanceof SplitSettlementDenialError) {
        await split.recordDenial(error.denial)
      }
      mapMarketError(error)
    }
  }

  /**
   * Buyer confirmation of a delivered order: releases the funded split
   * immediately (D-04-06) and completes the order atomically. Replay on an
   * already completed order returns the order detail without new postings.
   */
  async confirmOrder(input: ConfirmOrderInput): Promise<OrderDetail> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    const split = this.requireSplitSettlement()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          const capability = assertOrderPlaceCapabilityOrContinuation(access)
          const result = await transaction.query<OrderRow>(
            `select ${ORDER_COLUMNS}, delivery_address
               from market.orders
              where id = $1 and buyer_account_id = $2
              for update`,
            [orderId, input.accountId],
          )
          const order = result.rows[0]
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(order.updated_at),
            "The order changed since it was read.",
          )
          if (order.status === "COMPLETED") {
            const items = await this.loadItems(transaction, order.id)
            return toOrderDetail(order, items)
          }

          const clock = await transaction.query<{ at: string | Date }>("select now() as at")
          const atRaw = clock.rows[0]?.at
          if (!atRaw) {
            throw new ApiError(
              "INTERNAL_ERROR",
              "The confirmation clock could not be resolved.",
              500,
            )
          }
          const at = toIso(atRaw)
          const actor = splitActorFor(input, capability)

          if (order.status === "DISPUTED") {
            if (await split.hasSettlementInTransaction(transaction, "market.buy", order.id)) {
              await this.releaseOrderInTransaction(transaction, order, actor, {
                confirmedAt: at,
                disputeOpen: true,
                at,
              })
            }
            throw new ApiError(
              "RELEASE_NOT_PERMITTED",
              "An open dispute blocks escrow release.",
              409,
            )
          }
          if (order.status !== "DELIVERED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "An order can only be confirmed after delivery.",
              409,
            )
          }

          const settlement = await this.releaseOrderInTransaction(transaction, order, actor, {
            confirmedAt: at,
            disputeOpen: false,
            at,
          })

          const updated = await transaction.query<OrderRow>(
            `update market.orders
                set status = 'COMPLETED'
              where id = $1 and buyer_account_id = $2 and status = 'DELIVERED'
              returning ${ORDER_COLUMNS}`,
            [order.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("CONFLICT", "The order changed while confirming.", 409)

          await transaction.query(
            `insert into market.order_events (order_id, status, summary, actor_account_id)
             values ($1, 'COMPLETED', 'Buyer confirmed order completion', $2)`,
            [order.id, input.accountId],
          )
          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: ORDER_AUDIT_ACTIONS.completed,
            targetType: "market_order",
            targetId: order.id,
            beforeSummary: { status: order.status },
            afterSummary: {
              status: next.status,
              settlementId: settlement.id,
              releaseEntryId: settlement.releaseEntryId,
              releaseTrigger: settlement.releaseTrigger,
              buyerPayment: settlement.buyerPayment,
              sellerPayout: settlement.sellerPayout,
              riderPayout: settlement.riderPayout,
              platformFee: settlement.platformFee,
              currency: settlement.currency,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            capability,
          })
          await appendOutbox(transaction.client, {
            eventType: "market.order_completed",
            aggregateType: "market_order",
            aggregateId: order.id,
            payload: {
              orderId: order.id,
              buyerAccountId: order.buyer_account_id,
              sellerAccountId: order.seller_account_id,
              riderAccountId: order.rider_account_id,
              status: next.status,
              completedAt: toIsoNullable(next.completed_at),
              settlementId: settlement.id,
              releaseEntryId: settlement.releaseEntryId,
              releaseTrigger: settlement.releaseTrigger,
              releaseRoute: "IMMEDIATE",
            },
          })

          const items = await this.loadItems(transaction, order.id)
          return toOrderDetail({ ...next, delivery_address: order.delivery_address }, items)
        },
      )
    } catch (error) {
      if (error instanceof SplitSettlementDenialError) {
        await split.recordDenial(error.denial)
      }
      mapMarketError(error)
    }
  }

  /** Participant-only ledger-derived settlement statement for one order. */
  async getOrderSettlement(input: SettlementOrderInput): Promise<SplitSettlement> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    const split = this.requireSplitSettlement()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await transaction.query<{ id: string }>(
            `select id
               from market.orders
              where id = $1
                and (
                  buyer_account_id = $2
                  or seller_account_id = $2
                  or rider_account_id = $2
                )`,
            [orderId, input.accountId],
          )
          if (!order.rows[0]) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          const view = await split.statementInTransaction(transaction, "market.buy", orderId)
          if (!view) {
            throw new ApiError("NOT_FOUND", "No escrow settlement exists for this order.", 404)
          }
          return view
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  /**
   * Worker/service seam for the D-04-06 48-hour auto-release (worker execution
   * is EP-04-033). Re-reads the locked order, requires a due delivered order
   * with no open dispute and revalidates payees/config before releasing. The
   * order remains DELIVERED; buyer confirmation can still complete it later
   * without a second posting.
   */
  async releaseOrderAsSystem(input: SystemOrderReleaseInput): Promise<SystemOrderReleaseResult> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) return { released: false, reasonCode: "ORDER_NOT_FOUND" }
    const split = this.requireSplitSettlement()
    try {
      const result = await this.database.withTransaction(
        {
          identity: { accountId: input.buyerAccountId, userId: SYSTEM_ACTOR_ID },
        },
        async (transaction) => {
          const loaded = await transaction.query<OrderRow>(
            `select ${ORDER_COLUMNS}
               from market.order_release_context($1::uuid, $2::uuid)`,
            [orderId, input.buyerAccountId],
          )
          const order = loaded.rows[0]
          if (!order) return { released: false, reasonCode: "ORDER_NOT_FOUND" }
          if (order.status === "COMPLETED") {
            return { released: false, reasonCode: "ALREADY_TERMINAL" }
          }
          if (order.status !== "DELIVERED") {
            return { released: false, reasonCode: "AWAITING_COMPLETION" }
          }
          if (!(await split.hasSettlementInTransaction(transaction, "market.buy", order.id))) {
            return { released: false, reasonCode: "NOT_FUNDED" }
          }
          const clock = await transaction.query<{ at: string | Date }>("select now() as at")
          const atRaw = clock.rows[0]?.at
          if (!atRaw) {
            throw new ApiError("INTERNAL_ERROR", "The release clock could not be resolved.", 500)
          }
          const at = toIso(atRaw)
          const actor: SplitActor = {
            accountId: order.buyer_account_id,
            userId: SYSTEM_ACTOR_ID,
            audience: "system",
            environment: input.environment,
            system: true,
          }
          const settlement = await this.releaseOrderInTransaction(transaction, order, actor, {
            confirmedAt: null,
            disputeOpen: false,
            at,
          })
          await appendAudit(transaction.client, {
            actorType: "system",
            actorId: SYSTEM_ACTOR_ID,
            actorAudience: "system",
            environment: input.environment,
            action: ORDER_AUDIT_ACTIONS.autoReleased,
            targetType: "market_order",
            targetId: order.id,
            beforeSummary: { status: order.status },
            afterSummary: {
              status: order.status,
              settlementId: settlement.id,
              releaseEntryId: settlement.releaseEntryId,
              releaseTrigger: settlement.releaseTrigger,
              buyerPayment: settlement.buyerPayment,
              sellerPayout: settlement.sellerPayout,
              riderPayout: settlement.riderPayout,
              platformFee: settlement.platformFee,
              currency: settlement.currency,
            },
          })
          return { released: true, reasonCode: settlement.releaseTrigger }
        },
      )
      return result
    } catch (error) {
      if (error instanceof SplitSettlementDenialError) {
        if (
          error.denial.reasonCode === "AWAITING_WINDOW" ||
          error.denial.reasonCode === "AWAITING_COMPLETION"
        ) {
          return { released: false, reasonCode: error.denial.reasonCode }
        }
        await split.recordDenial(error.denial)
        return { released: false, reasonCode: error.denial.reasonCode }
      }
      mapMarketError(error)
    }
  }

  private async releaseOrderInTransaction(
    transaction: TransactionContext,
    order: OrderRow,
    actor: SplitActor,
    options: {
      readonly confirmedAt: string | null
      readonly disputeOpen: boolean
      readonly at: string
    },
  ): Promise<SplitSettlement> {
    const split = this.requireSplitSettlement()
    const feeConfigurations = await loadDeliveryFeeConfigurations(transaction)
    const commissionConfigurations = await loadSellerCommissionConfigurations(transaction)
    return split.releaseInTransaction(transaction, {
      activity: {
        activityId: "market.buy",
        activityRef: order.id,
        buyerAccountId: order.buyer_account_id,
        sellerAccountId: order.seller_account_id,
        riderAccountId: order.rider_account_id,
        currency: order.currency,
        itemSubtotal: moneyText(order.item_subtotal),
        deliveryFee: moneyText(order.delivery_fee),
        buyerPayment: moneyText(order.buyer_payment),
      },
      feeConfigurations,
      commissionConfigurations,
      deliveredAt: toIsoNullable(order.delivered_at),
      confirmedAt: options.confirmedAt,
      disputeOpen: options.disputeOpen,
      at: options.at,
      actor,
    })
  }

  /**
   * Owner-side status transition for a party-opened order dispute, called in
   * the caller's transaction after the admin case/dispute rows are created.
   * The caller sets the RLS identity to the buyer for the finance/escrow
   * updates; the event records the actual acting party account.
   */
  async markOrderDisputedInTransaction(
    transaction: TransactionContext,
    input: {
      readonly orderId: string
      readonly actorAccountId: string
      readonly actorUserId: string
    },
  ): Promise<{ readonly id: string; readonly status: string }> {
    const updated = await transaction.query<{ id: string; status: string }>(
      `update market.orders
          set status = 'DISPUTED'
        where id = $1
          and status in ('PAID', 'ACCEPTED', 'READY_FOR_DISPATCH', 'DISPATCHED', 'DELIVERED')
        returning id, status`,
      [input.orderId],
    )
    const row = updated.rows[0]
    if (!row) {
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The order cannot be disputed in its current state.",
        409,
      )
    }
    await transaction.query(
      `insert into market.order_events (order_id, status, summary, actor_account_id)
       values ($1, 'DISPUTED', 'Order dispute opened', $2)`,
      [input.orderId, input.actorAccountId],
    )
    return row
  }

  /** Completes or refunds an order atomically after an approved dispute outcome. */
  async resolveOrderDisputeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly orderId: string
      readonly resolution: "COMPLETED" | "REFUNDED"
      readonly outcome: string
      readonly actorAccountId: string
      readonly actorUserId: string
    },
  ): Promise<{ readonly id: string; readonly status: string }> {
    const updated = await transaction.query<{ id: string; status: string }>(
      `update market.orders
          set status = $2
        where id = $1 and status = 'DISPUTED'
        returning id, status`,
      [input.orderId, input.resolution],
    )
    const row = updated.rows[0]
    if (!row) {
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The order is not disputed for this outcome.",
        409,
      )
    }
    await transaction.query(
      `insert into market.order_events (order_id, status, summary, actor_account_id)
       values ($1, $2, $3, $4)`,
      [
        input.orderId,
        input.resolution,
        input.resolution === "REFUNDED"
          ? "Dispute resolved: full refund"
          : `Dispute resolved: ${input.outcome}`,
        input.actorAccountId,
      ],
    )
    return row
  }

  private requireSplitSettlement(): SplitSettlementService {
    if (!this.splitSettlement) {
      throw new ApiError("INTERNAL_ERROR", "Split settlement is not available.", 500)
    }
    return this.splitSettlement
  }

  async listMine(input: ListOrdersInput): Promise<OrderPage> {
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
          const rows = await transaction.query<OrderRow>(
            `select ${ORDER_COLUMNS},
                    to_char(
                      placed_at at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
                    ) as placed_at_key
               from market.orders
              where buyer_account_id = $1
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

  async getDetail(input: OrderReadInput): Promise<OrderDetail> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => this.loadOwnedDetail(transaction, orderId, input.accountId),
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async listEvents(input: OrderReadInput): Promise<readonly OrderEvent[]> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const owned = await transaction.query<{ id: string }>(
            `select id from market.orders where id = $1 and buyer_account_id = $2`,
            [orderId, input.accountId],
          )
          if (!owned.rows[0]) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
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

  async cancel(input: CancelOrderInput): Promise<OrderDetail> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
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
          const access = await this.loadAccess(transaction, input)
          assertOrderCancelCapability(access)

          const current = await transaction.query<OrderRow>(
            `select ${ORDER_COLUMNS}, delivery_address
               from market.orders
              where id = $1 and buyer_account_id = $2
              for update`,
            [orderId, input.accountId],
          )
          const order = current.rows[0]
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(order.updated_at),
            "The order changed since it was read.",
          )

          if (order.status === "CANCELLED") {
            const items = await this.loadItems(transaction, order.id)
            return toOrderDetail(order, items)
          }
          if (!canBuyerCancelOrder(order.status)) {
            throw new ApiError(
              "CANCELLATION_NOT_PERMITTED",
              "Only a pre-dispatch order can be cancelled by the buyer; use the dispute route after dispatch.",
              409,
            )
          }

          const updated = await transaction.query<OrderRow>(
            `update market.orders
                set status = 'CANCELLED'
              where id = $1 and buyer_account_id = $2
              returning ${ORDER_COLUMNS}`,
            [order.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The order was not found.", 404)

          await transaction.query(
            `insert into market.order_events (order_id, status, summary, actor_account_id)
             values ($1, 'CANCELLED', 'Order cancelled by buyer', $2)`,
            [order.id, input.accountId],
          )

          const stockRelease = await releaseOrderInventory(transaction, { orderId: order.id })
          const refund = this.cancellationRefund
            ? await this.cancellationRefund.refundPreDispatchInTransaction(transaction, {
                activityId: "market.buy",
                activityRef: order.id,
                buyerAccountId: order.buyer_account_id,
                actor: splitActorFor(input, "market.order.cancel"),
                reason,
                escrowToState: "cancelled",
              })
            : null
          const refundRoute =
            order.status === "PENDING_PAYMENT" && refund === null ? "NOT_REQUIRED" : "FULL_REFUND"

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: ORDER_AUDIT_ACTIONS.cancelled,
            targetType: "market_order",
            targetId: order.id,
            beforeSummary: { status: order.status },
            afterSummary: {
              status: next.status,
              reasonRecorded: true,
              cancelledBy: "buyer",
              beforeDispatch: true,
              refundRoute,
              stockReleasedUnits: stockRelease.units,
              refundId: refund?.refund.id ?? null,
              refundEntryId: refund?.refund.refundEntryId ?? null,
              refundedAmount: refund?.refund.buyerRefund ?? null,
              settlementStatus: refund?.settlementStatus ?? null,
            },
            reason,
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            capability: "market.order.cancel",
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
              status: "CANCELLED",
              cancelledBy: "buyer",
              beforeDispatch: true,
              refundRoute,
              stockReleasedUnits: stockRelease.units,
              refundId: refund?.refund.id ?? null,
              refundEntryId: refund?.refund.refundEntryId ?? null,
              refundedAmount: refund?.refund.buyerRefund ?? null,
              settlementStatus: refund?.settlementStatus ?? null,
              cancelledAt: toIsoNullable(next.cancelled_at),
            },
          })

          const items = await this.loadItems(transaction, order.id)
          return toOrderDetail({ ...next, delivery_address: order.delivery_address }, items)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  private async loadOwnedDetail(
    transaction: TransactionContext,
    orderId: string,
    accountId: string,
  ): Promise<OrderDetail> {
    const result = await transaction.query<OrderRow>(
      `select ${ORDER_COLUMNS}, delivery_address
         from market.orders
        where id = $1 and buyer_account_id = $2`,
      [orderId, accountId],
    )
    const order = result.rows[0]
    if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    const items = await this.loadItems(transaction, order.id)
    return toOrderDetail(order, items)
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
