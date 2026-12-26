import { Inject, Injectable } from "@nestjs/common"
import type { Cart, CartItem } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import type { MarketActor } from "./actor"
import { isUuid, publicProductMediaKey } from "./domain/catalogue"
import {
  CART_ITEM_MAX_QUANTITY,
  CART_MAX_ITEMS,
  lineSubtotalAmount,
  sumLineSubtotals,
  totalOrderWeightKg,
} from "./domain/orders"
import { mapMarketError, marketCapabilityDenied } from "./errors"

export interface AddCartItemInput extends MarketActor {
  readonly productId: string
  readonly quantity: number
}

export interface UpdateCartItemInput extends MarketActor {
  readonly itemId: string
  readonly quantity: number
}

export interface RemoveCartItemInput extends MarketActor {
  readonly itemId: string
}

export interface CheckoutCart {
  readonly cartId: string
  readonly storeId: string
  readonly sellerAccountId: string
  readonly items: readonly CartItem[]
  readonly weightKg: string
  readonly itemSubtotal: string
  readonly currency: "NGN"
}

export const CART_AUDIT_ACTIONS = {
  created: "market.cart_created",
  itemAdded: "market.cart_item_added",
  itemUpdated: "market.cart_item_updated",
  itemRemoved: "market.cart_item_removed",
} as const

const CART_COLUMNS = `id, buyer_account_id, store_id, status, created_at, updated_at`

interface CartRow {
  id: string
  buyer_account_id: string
  store_id: string | null
  status: "ACTIVE" | "CHECKED_OUT" | "ABANDONED"
  created_at: string | Date
  updated_at: string | Date
}

interface CartItemRow {
  id: string
  cart_id: string
  product_id: string
  store_id: string
  quantity: number
  product_title: string
  price_amount: string
  currency: string
}

interface ProductForCartRow {
  id: string
  store_id: string
  title: string
  price_amount: string
  currency: string
  weight_kg: string
  status: string
  owner_account_id: string
  store_status: string
  available_quantity: number
}

interface RawCartItemRow {
  id: string
  product_id: string
  quantity: number
  store_id: string
}

interface MediaKeyRow {
  product_id: string
  media_key: string
}

interface ActiveCartItemRow {
  id: string
  cart_id: string
  product_id: string
  quantity: number
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function assertCartCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "market.cart.manage")
  if (decision.allowed) return
  marketCapabilityDenied(decision, {
    activity: "Activate Buy before managing your cart.",
    forbidden: "You do not have permission to manage this cart.",
  })
}

function validQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > CART_ITEM_MAX_QUANTITY) {
    throw new ApiError("VALIDATION_FAILED", "The cart item quantity is invalid.", 400)
  }
}

@Injectable()
export class MarketCartService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Owner's active cart with server-derived current prices and media; null when none. */
  async getCart(input: MarketActor): Promise<Cart | null> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => this.loadCart(transaction, input.accountId),
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async addItem(input: AddCartItemInput): Promise<Cart> {
    const productId = input.productId.trim()
    if (!isUuid(productId)) {
      throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    }
    validQuantity(input.quantity)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertCartCapability(access)
          await this.lockBuyerCart(transaction, input.accountId)

          const existingCart = await this.findActiveCart(transaction, input.accountId, true)
          const product = await this.loadPurchasableProduct(transaction, productId)
          if (product.owner_account_id === input.accountId) {
            throw new ApiError(
              "SELF_DEALING_FORBIDDEN",
              "You cannot add your own product to your cart.",
              403,
            )
          }
          if (
            existingCart &&
            existingCart.store_id !== null &&
            existingCart.store_id !== product.store_id
          ) {
            throw new ApiError(
              "CONFLICT",
              "Your cart can only contain products from one store.",
              409,
            )
          }

          let cart = existingCart
          if (!cart) {
            const insertedCart = await transaction.query<CartRow>(
              `insert into market.carts (buyer_account_id)
               values ($1)
               returning ${CART_COLUMNS}`,
              [input.accountId],
            )
            cart = insertedCart.rows[0]
            if (!cart) throw new ApiError("INTERNAL_ERROR", "The cart could not be created.", 500)
            await this.audit(transaction, input, CART_AUDIT_ACTIONS.created, cart.id, undefined, {
              status: cart.status,
            })
          }

          const existingItem = await transaction.query<ActiveCartItemRow>(
            `select id, cart_id, product_id, quantity
               from market.cart_items
              where cart_id = $1 and product_id = $2
              for update`,
            [cart.id, productId],
          )
          const currentItem = existingItem.rows[0]
          if (currentItem) {
            const nextQuantity = currentItem.quantity + input.quantity
            if (nextQuantity > CART_ITEM_MAX_QUANTITY) {
              throw new ApiError("VALIDATION_FAILED", "Cart item quantity cannot exceed 99.", 400)
            }
            const updated = await transaction.query<{ id: string }>(
              `update market.cart_items
                  set quantity = $2
                where id = $1
                returning id`,
              [currentItem.id, nextQuantity],
            )
            if (!updated.rows[0]) {
              throw new ApiError("NOT_FOUND", "The cart item was not found.", 404)
            }
            await this.audit(
              transaction,
              input,
              CART_AUDIT_ACTIONS.itemAdded,
              currentItem.id,
              { cartId: cart.id, productId, quantity: currentItem.quantity },
              { cartId: cart.id, productId, quantity: nextQuantity },
              "market.cart.manage",
              "market_cart_item",
            )
          } else {
            const count = await transaction.query<{ count: number }>(
              `select count(*)::int as count from market.cart_items where cart_id = $1`,
              [cart.id],
            )
            if ((count.rows[0]?.count ?? 0) >= CART_MAX_ITEMS) {
              throw new ApiError("CONFLICT", "A cart can contain at most 50 items.", 409)
            }
            const inserted = await transaction.query<{ id: string }>(
              `insert into market.cart_items (cart_id, product_id, quantity)
               values ($1, $2, $3)
               returning id`,
              [cart.id, productId, input.quantity],
            )
            const itemId = inserted.rows[0]?.id
            if (!itemId) {
              throw new ApiError("INTERNAL_ERROR", "The cart item could not be added.", 500)
            }
            await this.audit(
              transaction,
              input,
              CART_AUDIT_ACTIONS.itemAdded,
              itemId,
              undefined,
              {
                cartId: cart.id,
                productId,
                quantity: input.quantity,
                storeId: product.store_id,
              },
              "market.cart.manage",
              "market_cart_item",
            )
          }

          await this.touchCart(transaction, cart.id, product.store_id)
          const view = await this.loadCart(transaction, input.accountId)
          if (!view) throw new ApiError("INTERNAL_ERROR", "The cart was not found.", 500)
          return view
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async updateItem(input: UpdateCartItemInput): Promise<Cart> {
    const itemId = input.itemId.trim()
    if (!isUuid(itemId)) {
      throw new ApiError("NOT_FOUND", "The cart item was not found.", 404)
    }
    validQuantity(input.quantity)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertCartCapability(access)
          await this.lockBuyerCart(transaction, input.accountId)

          const current = await transaction.query<{
            id: string
            cart_id: string
            product_id: string
            quantity: number
            store_id: string | null
          }>(
            `select ci.id, ci.cart_id, ci.product_id, ci.quantity, c.store_id
               from market.cart_items ci
               join market.carts c on c.id = ci.cart_id
              where ci.id = $1
                and c.buyer_account_id = $2
                and c.status = 'ACTIVE'
              for update of ci`,
            [itemId, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The cart item was not found.", 404)

          const updated = await transaction.query<{ id: string }>(
            `update market.cart_items
                set quantity = $2
              where id = $1
              returning id`,
            [itemId, input.quantity],
          )
          if (!updated.rows[0]) {
            throw new ApiError("NOT_FOUND", "The cart item was not found.", 404)
          }
          await this.audit(
            transaction,
            input,
            CART_AUDIT_ACTIONS.itemUpdated,
            itemId,
            { cartId: row.cart_id, productId: row.product_id, quantity: row.quantity },
            { cartId: row.cart_id, productId: row.product_id, quantity: input.quantity },
            "market.cart.manage",
            "market_cart_item",
          )
          await this.touchCart(transaction, row.cart_id, row.store_id)
          const view = await this.loadCart(transaction, input.accountId)
          if (!view) throw new ApiError("INTERNAL_ERROR", "The cart was not found.", 500)
          return view
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async removeItem(input: RemoveCartItemInput): Promise<Cart> {
    const itemId = input.itemId.trim()
    if (!isUuid(itemId)) {
      throw new ApiError("NOT_FOUND", "The cart item was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertCartCapability(access)
          await this.lockBuyerCart(transaction, input.accountId)

          const current = await transaction.query<{
            id: string
            cart_id: string
            product_id: string
            quantity: number
            store_id: string | null
          }>(
            `select ci.id, ci.cart_id, ci.product_id, ci.quantity, c.store_id
               from market.cart_items ci
               join market.carts c on c.id = ci.cart_id
              where ci.id = $1
                and c.buyer_account_id = $2
                and c.status = 'ACTIVE'
              for update of ci`,
            [itemId, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The cart item was not found.", 404)

          const deleted = await transaction.query("delete from market.cart_items where id = $1", [
            itemId,
          ])
          if ((deleted.rowCount ?? 0) !== 1) {
            throw new ApiError("NOT_FOUND", "The cart item was not found.", 404)
          }
          const remaining = await transaction.query<{ count: number }>(
            "select count(*)::int as count from market.cart_items where cart_id = $1",
            [row.cart_id],
          )
          const empty = (remaining.rows[0]?.count ?? 0) === 0
          await this.touchCart(transaction, row.cart_id, empty ? null : row.store_id)
          await this.audit(
            transaction,
            input,
            CART_AUDIT_ACTIONS.itemRemoved,
            itemId,
            {
              cartId: row.cart_id,
              productId: row.product_id,
              quantity: row.quantity,
            },
            { removed: true, cartEmpty: empty },
            "market.cart.manage",
            "market_cart_item",
          )
          const view = await this.loadCart(transaction, input.accountId)
          if (!view) throw new ApiError("INTERNAL_ERROR", "The cart was not found.", 500)
          return view
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  /**
   * Locks the buyer's active cart and validates every line against current
   * published products/active store/stock. Used by checkout summary and order
   * placement; no stock reservation/decrement occurs here (EP-04-024 owns it).
   */
  async loadActiveCartForCheckout(
    transaction: TransactionContext,
    accountId: string,
  ): Promise<CheckoutCart> {
    const carts = await transaction.query<CartRow>(
      `select ${CART_COLUMNS}
         from market.carts
        where buyer_account_id = $1 and status = 'ACTIVE'
        for update`,
      [accountId],
    )
    const cart = carts.rows[0]
    if (!cart) {
      throw new ApiError("VALIDATION_FAILED", "Your cart is empty.", 400)
    }

    const rawItems = await transaction.query<RawCartItemRow>(
      `select id, product_id, quantity, store_id
         from market.cart_items
        where cart_id = $1
        order by created_at asc, id asc`,
      [cart.id],
    )
    if (rawItems.rows.length === 0) {
      throw new ApiError("VALIDATION_FAILED", "Your cart is empty.", 400)
    }

    const productIds = rawItems.rows.map((row) => row.product_id)
    const products = await transaction.query<ProductForCartRow>(
      `select p.id, p.store_id, p.title, p.price_amount, p.currency, p.weight_kg,
              p.status, s.owner_account_id, s.status as store_status,
              coalesce(i.available_quantity, 0)::int as available_quantity
         from market.products p
         join market.stores s on s.id = p.store_id
         left join market.inventory i on i.product_id = p.id
        where p.id = any($1::uuid[])
          and p.status = 'PUBLISHED'
          and s.status = 'ACTIVE'
        order by p.id`,
      [productIds],
    )
    const productById = new Map(products.rows.map((row) => [row.id, row]))
    if (productById.size !== rawItems.rows.length) {
      throw new ApiError("CONFLICT", "A product in your cart is no longer available.", 409)
    }

    const first = productById.get(rawItems.rows[0]!.product_id)!
    const storeId = first.store_id
    if (cart.store_id !== null && cart.store_id !== storeId) {
      throw new ApiError("CONFLICT", "Your cart can only contain products from one store.", 409)
    }
    const sellerAccountId = first.owner_account_id
    if (sellerAccountId === accountId) {
      throw new ApiError("SELF_DEALING_FORBIDDEN", "You cannot purchase from your own store.", 403)
    }

    for (const item of rawItems.rows) {
      const product = productById.get(item.product_id)!
      if (product.store_id !== storeId || item.store_id !== storeId) {
        throw new ApiError("CONFLICT", "A cart cannot contain products from two stores.", 409)
      }
      if (product.available_quantity < item.quantity) {
        throw new ApiError(
          "CONFLICT",
          "Insufficient available stock for a product in your cart.",
          409,
        )
      }
    }

    const mediaByProduct = await this.loadMediaKeys(transaction, productIds)
    const items: CartItem[] = rawItems.rows.map((item) => {
      const product = productById.get(item.product_id)!
      return {
        id: item.id,
        cartId: cart.id,
        productId: product.id,
        storeId: product.store_id,
        productTitle: product.title,
        mediaKey: mediaByProduct.get(product.id) ?? null,
        unitPriceAmount: product.price_amount,
        quantity: item.quantity,
        lineSubtotalAmount: lineSubtotalAmount(product.price_amount, item.quantity),
        currency: "NGN",
      }
    })
    const itemSubtotal = sumLineSubtotals(items)
    const weightKg = totalOrderWeightKg(
      rawItems.rows.map((item) => ({
        weightKg: productById.get(item.product_id)!.weight_kg,
        quantity: item.quantity,
      })),
    )

    return {
      cartId: cart.id,
      storeId,
      sellerAccountId,
      items,
      weightKg,
      itemSubtotal,
      currency: "NGN",
    }
  }

  private async loadCart(transaction: TransactionContext, accountId: string): Promise<Cart | null> {
    const carts = await transaction.query<CartRow>(
      `select ${CART_COLUMNS}
         from market.carts
        where buyer_account_id = $1 and status = 'ACTIVE'`,
      [accountId],
    )
    const cart = carts.rows[0]
    if (!cart) return null

    const rows = await transaction.query<CartItemRow>(
      `select ci.id, ci.cart_id, ci.product_id, ci.store_id, ci.quantity,
              p.title as product_title, p.price_amount, p.currency
         from market.cart_items ci
         join market.products p on p.id = ci.product_id
        where ci.cart_id = $1
        order by ci.created_at asc, ci.id asc`,
      [cart.id],
    )
    const mediaByProduct = await this.loadMediaKeys(
      transaction,
      rows.rows.map((row) => row.product_id),
    )
    const items: CartItem[] = rows.rows.map((row) => ({
      id: row.id,
      cartId: row.cart_id,
      productId: row.product_id,
      storeId: row.store_id,
      productTitle: row.product_title,
      mediaKey: mediaByProduct.get(row.product_id) ?? null,
      unitPriceAmount: row.price_amount,
      quantity: row.quantity,
      lineSubtotalAmount: lineSubtotalAmount(row.price_amount, row.quantity),
      currency: "NGN",
    }))
    return {
      id: cart.id,
      buyerAccountId: cart.buyer_account_id,
      storeId: cart.store_id,
      status: cart.status,
      items,
      itemSubtotal: sumLineSubtotals(items),
      currency: "NGN",
      createdAt: toIso(cart.created_at),
      updatedAt: toIso(cart.updated_at),
    }
  }

  private async loadMediaKeys(
    transaction: TransactionContext,
    productIds: readonly string[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>()
    if (productIds.length === 0) return result
    const rows = await transaction.query<MediaKeyRow>(
      `select distinct on (product_id) product_id, media_key
         from market.product_media
        where product_id = any($1::uuid[])
        order by product_id asc, position asc, id asc`,
      [productIds],
    )
    for (const row of rows.rows) {
      const key = publicProductMediaKey(row.media_key)
      if (key) result.set(row.product_id, key)
    }
    return result
  }

  private async findActiveCart(
    transaction: TransactionContext,
    accountId: string,
    forUpdate: boolean,
  ): Promise<CartRow | null> {
    const result = await transaction.query<CartRow>(
      `select ${CART_COLUMNS}
         from market.carts
        where buyer_account_id = $1 and status = 'ACTIVE'
        ${forUpdate ? "for update" : ""}`,
      [accountId],
    )
    return result.rows[0] ?? null
  }

  private async lockBuyerCart(transaction: TransactionContext, accountId: string): Promise<void> {
    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `market.cart:${accountId}`,
    ])
  }

  private async loadPurchasableProduct(
    transaction: TransactionContext,
    productId: string,
  ): Promise<ProductForCartRow> {
    const result = await transaction.query<ProductForCartRow>(
      `select p.id, p.store_id, p.title, p.price_amount, p.currency, p.weight_kg,
              p.status, s.owner_account_id, s.status as store_status,
              coalesce(i.available_quantity, 0)::int as available_quantity
         from market.products p
         join market.stores s on s.id = p.store_id
         left join market.inventory i on i.product_id = p.id
        where p.id = $1 and p.status = 'PUBLISHED' and s.status = 'ACTIVE'`,
      [productId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The product was not found.", 404)
    return row
  }

  private async touchCart(
    transaction: TransactionContext,
    cartId: string,
    storeId: string | null,
  ): Promise<void> {
    await transaction.query(
      "update market.carts set store_id = $2 where id = $1 and status = 'ACTIVE'",
      [cartId, storeId],
    )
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

  private async audit(
    transaction: TransactionContext,
    input: MarketActor,
    action: string,
    targetId: string,
    beforeSummary: Record<string, unknown> | undefined,
    afterSummary: Record<string, unknown>,
    capability = "market.cart.manage",
    targetType = "market_cart",
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType,
      targetId,
      beforeSummary,
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      capability,
    })
  }
}
