import { Inject, Injectable } from "@nestjs/common"
import {
  NGN_CURRENCY,
  distanceKmSchema,
  type CheckoutSummary,
  type DeliveryFeeConfiguration,
  type PostalAddress,
  type SellerCommissionConfiguration,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { Ep04PricingError, quoteDeliveryOrder, type Ep04OrderQuote } from "../../domain/ep04-split"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import type { MarketActor } from "./actor"
import { MarketCartService, type CheckoutCart } from "./cart.service"
import { MARKET_DISTANCE_PROVIDER, type MarketDistanceProvider } from "./delivery-distance"
import { normaliseDeliveryAddress } from "./domain/orders"
import { mapMarketError, marketCapabilityDenied, marketValidationError } from "./errors"
import { loadDeliveryFeeConfigurations, loadSellerCommissionConfigurations } from "./pricing-config"

export interface CheckoutSummaryInput extends MarketActor {
  readonly deliveryAddress: PostalAddress
}

export interface PreparedCheckout {
  readonly cart: CheckoutCart
  readonly distanceKm: string
  readonly at: string
  readonly quote: Ep04OrderQuote
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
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

@Injectable()
export class MarketCheckoutService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(MarketCartService) private readonly carts: MarketCartService,
    @Inject(MARKET_DISTANCE_PROVIDER) private readonly distance: MarketDistanceProvider,
  ) {}

  /** Server-computed checkout quote; no money moves and no order is created. */
  async getSummary(input: CheckoutSummaryInput): Promise<CheckoutSummary> {
    let deliveryAddress: PostalAddress
    try {
      deliveryAddress = normaliseDeliveryAddress(input.deliveryAddress)
    } catch (error) {
      marketValidationError(error)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOrderPlaceCapability(access)
          const prepared = await this.prepareInTransaction(transaction, {
            accountId: input.accountId,
            deliveryAddress,
          })
          return {
            cartId: prepared.cart.cartId,
            storeId: prepared.cart.storeId,
            items: [...prepared.cart.items],
            itemSubtotal: prepared.quote.breakdown.itemSubtotal,
            deliveryFee: prepared.quote.breakdown.deliveryFee,
            buyerPayment: prepared.quote.breakdown.buyerPayment,
            currency: NGN_CURRENCY,
          }
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  /**
   * Validates the locked cart and computes the server-quoted fee split inside
   * the caller's transaction. Missing/ambiguous/malformed fee configuration or
   * an unavailable distance provider fails closed.
   */
  async prepareInTransaction(
    transaction: TransactionContext,
    input: {
      readonly accountId: string
      readonly deliveryAddress: PostalAddress
    },
  ): Promise<PreparedCheckout> {
    const cart = await this.carts.loadActiveCartForCheckout(transaction, input.accountId)

    const pickupResult = await transaction.query<{
      address_line1: string
      address_line2: string | null
      city: string
      state: string
      country: string
      postal_code: string | null
    }>(
      `select address_line1, address_line2, city, state, country, postal_code
         from market.store_pickup_address($1)`,
      [cart.storeId],
    )
    const pickup = pickupResult.rows[0]

    let distanceValue: unknown
    try {
      const resolved = await this.distance.resolveDistance({
        storeId: cart.storeId,
        deliveryAddress: input.deliveryAddress,
        ...(pickup
          ? {
              pickupAddress: {
                addressLine1: pickup.address_line1,
                ...(pickup.address_line2 ? { addressLine2: pickup.address_line2 } : {}),
                city: pickup.city,
                state: pickup.state,
                country: pickup.country,
                ...(pickup.postal_code ? { postalCode: pickup.postal_code } : {}),
              },
            }
          : {}),
      })
      distanceValue = resolved?.distanceKm
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(
        "GEO_PROVIDER_UNAVAILABLE",
        "Delivery distance could not be resolved.",
        503,
      )
    }
    const distance = distanceKmSchema.safeParse(distanceValue)
    if (!distance.success) {
      throw new ApiError(
        "GEO_PROVIDER_UNAVAILABLE",
        "Delivery distance could not be resolved.",
        503,
      )
    }

    const now = await transaction.query<{ at: string | Date }>("select now() as at")
    const atRaw = now.rows[0]?.at
    if (!atRaw) {
      throw new ApiError("INTERNAL_ERROR", "The pricing clock could not be resolved.", 500)
    }
    const at = toIso(atRaw)

    const feeConfigurations: readonly DeliveryFeeConfiguration[] =
      await loadDeliveryFeeConfigurations(transaction)
    const commissionConfigurations: readonly SellerCommissionConfiguration[] =
      await loadSellerCommissionConfigurations(transaction)

    let quote: Ep04OrderQuote
    try {
      quote = quoteDeliveryOrder({
        itemSubtotal: cart.itemSubtotal,
        distanceKm: distance.data,
        weightKg: cart.weightKg,
        at,
        feeConfigurations,
        commissionConfigurations,
      })
    } catch (error) {
      if (error instanceof Ep04PricingError) {
        if (error.code === "CONFIGURATION_MISSING") {
          throw new ApiError("CONFIGURATION_MISSING", error.message, 409)
        }
        throw new ApiError("VALIDATION_FAILED", error.message, 400)
      }
      throw error
    }

    return { cart, distanceKm: distance.data, at, quote }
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
