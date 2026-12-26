import { Inject, Injectable } from "@nestjs/common"
import { moneyAmountSchema, orderInvoiceSchema, type OrderInvoice } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit, appendOutbox } from "../platform"
import type { MarketActor } from "./actor"
import { isUuid } from "./domain/catalogue"
import { canIssueOrderInvoice, orderInvoiceReference } from "./domain/orders"
import { assertIfMatch } from "./etag"
import { mapMarketError, marketCapabilityDenied } from "./errors"
import { ORDER_COLUMNS, toIso, type OrderRow } from "./orders.service"

/**
 * Server-generated, immutable order invoices/references (EP-04-024).
 *
 * Issuance is seller-lane-gated (`market.invoice.issue`), owner-scoped and
 * derived entirely from the order's server-computed NGN totals. The invoice
 * row is append-only (database trigger) and the order's invoice reference is
 * immutable once set; repeated issue returns the existing invoice with no
 * second audit/outbox event. No ledger or money posting occurs here.
 */
export const INVOICE_AUDIT_ACTIONS = {
  issued: "market.invoice_issued",
} as const

export const INVOICE_COLUMNS = `id, order_id, store_id, seller_account_id, reference,
  currency, item_subtotal, delivery_fee, buyer_payment, issued_at`

export interface OrderInvoiceRow {
  id: string
  order_id: string
  store_id: string
  seller_account_id: string
  reference: string
  currency: string
  item_subtotal: string | number
  delivery_fee: string | number
  buyer_payment: string | number
  issued_at: string | Date
}

export interface IssueOrderInvoiceInput extends MarketActor {
  readonly orderId: string
  readonly ifMatch?: string | undefined
}

export interface ReadOrderInvoiceInput extends MarketActor {
  readonly orderId: string
}

function moneyText(value: string | number): string {
  const text = String(value)
  return moneyAmountSchema.safeParse(text).success ? text : String(Number(text).toFixed(4))
}

export function toOrderInvoice(row: OrderInvoiceRow): OrderInvoice {
  return orderInvoiceSchema.parse({
    id: row.id,
    orderId: row.order_id,
    storeId: row.store_id,
    sellerAccountId: row.seller_account_id,
    reference: row.reference,
    currency: row.currency,
    itemSubtotal: moneyText(row.item_subtotal),
    deliveryFee: moneyText(row.delivery_fee),
    buyerPayment: moneyText(row.buyer_payment),
    issuedAt: toIso(row.issued_at),
  })
}

export async function loadOrderInvoice(
  transaction: TransactionContext,
  orderId: string,
): Promise<OrderInvoice | null> {
  const result = await transaction.query<OrderInvoiceRow>(
    `select ${INVOICE_COLUMNS}
       from market.invoices
      where order_id = $1`,
    [orderId],
  )
  const row = result.rows[0]
  return row ? toOrderInvoice(row) : null
}

function requireInvoiceCapability(
  access: AccessContext,
  allowActivityInactiveContinuation: boolean,
): string | undefined {
  const capability = "market.invoice.issue"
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
    activity: "Activate Sell before issuing or viewing invoices.",
    verification: "Seller verification must be approved before issuing invoices.",
    forbidden: "You do not have permission to issue this invoice.",
  })
}

@Injectable()
export class MarketInvoicesService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Seller-lane-gated, idempotent, server-generated invoice for an owned order. */
  async issue(input: IssueOrderInvoiceInput): Promise<OrderInvoice> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await transaction.query<OrderRow>(
            `select ${ORDER_COLUMNS}
               from market.orders
              where id = $1 and seller_account_id = $2
              for update`,
            [orderId, input.accountId],
          )
          const order = current.rows[0]
          if (!order) throw new ApiError("NOT_FOUND", "The order was not found.", 404)

          const access = await this.loadAccess(transaction, input)
          const capability = requireInvoiceCapability(access, true)
          assertIfMatch(
            input.ifMatch,
            toIso(order.updated_at),
            "The order changed since it was read.",
          )

          const existing = await transaction.query<OrderInvoiceRow>(
            `select ${INVOICE_COLUMNS}
               from market.invoices
              where order_id = $1`,
            [order.id],
          )
          if (existing.rows[0]) return toOrderInvoice(existing.rows[0])

          if (order.invoice_reference !== null) {
            throw new ApiError("CONFLICT", "The order already has an invoice reference.", 409)
          }
          if (!canIssueOrderInvoice(order.status)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "An invoice can only be issued for a paid order.",
              409,
            )
          }

          const reference = orderInvoiceReference(order.id)
          const inserted = await transaction.query<OrderInvoiceRow>(
            `insert into market.invoices
               (order_id, store_id, seller_account_id, reference, currency,
                item_subtotal, delivery_fee, buyer_payment)
             values ($1, $2, $3, $4, $5, $6, $7, $8)
             returning ${INVOICE_COLUMNS}`,
            [
              order.id,
              order.store_id,
              order.seller_account_id,
              reference,
              order.currency,
              order.item_subtotal,
              order.delivery_fee,
              order.buyer_payment,
            ],
          )
          const invoiceRow = inserted.rows[0]
          if (!invoiceRow) {
            throw new ApiError("INTERNAL_ERROR", "The invoice could not be issued.", 500)
          }

          const updated = await transaction.query<{ id: string }>(
            `update market.orders
                set invoice_reference = $3
              where id = $1 and seller_account_id = $2 and invoice_reference is null
              returning id`,
            [order.id, input.accountId, reference],
          )
          if (!updated.rows[0]) {
            throw new ApiError("CONFLICT", "The order invoice reference changed.", 409)
          }

          const invoice = toOrderInvoice(invoiceRow)
          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: INVOICE_AUDIT_ACTIONS.issued,
            targetType: "market_invoice",
            targetId: invoice.id,
            afterSummary: {
              orderId: invoice.orderId,
              storeId: invoice.storeId,
              reference: invoice.reference,
              currency: invoice.currency,
              itemSubtotal: invoice.itemSubtotal,
              deliveryFee: invoice.deliveryFee,
              buyerPayment: invoice.buyerPayment,
              issuedAt: invoice.issuedAt,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
            ...(capability === undefined ? {} : { capability }),
          })
          await appendOutbox(transaction.client, {
            eventType: "market.invoice_issued",
            aggregateType: "market_invoice",
            aggregateId: invoice.id,
            payload: {
              invoiceId: invoice.id,
              orderId: invoice.orderId,
              storeId: invoice.storeId,
              sellerAccountId: invoice.sellerAccountId,
              buyerAccountId: order.buyer_account_id,
              reference: invoice.reference,
              currency: invoice.currency,
              itemSubtotal: invoice.itemSubtotal,
              deliveryFee: invoice.deliveryFee,
              buyerPayment: invoice.buyerPayment,
              issuedAt: invoice.issuedAt,
            },
          })
          return invoice
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  /** Owner-scoped invoice view for the selling store; other callers get not-found. */
  async getInvoice(input: ReadOrderInvoiceInput): Promise<OrderInvoice> {
    const orderId = input.orderId.trim()
    if (!isUuid(orderId)) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const owned = await transaction.query<{ id: string }>(
            `select id from market.orders where id = $1 and seller_account_id = $2`,
            [orderId, input.accountId],
          )
          if (!owned.rows[0]) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          requireInvoiceCapability(access, true)
          const invoice = await loadOrderInvoice(transaction, orderId)
          if (!invoice) {
            throw new ApiError("NOT_FOUND", "The invoice was not found.", 404)
          }
          return invoice
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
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
