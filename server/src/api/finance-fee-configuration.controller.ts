import { Body, Controller, Get, HttpCode, Inject, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  createDeliveryFeeConfigurationRequest,
  createSellerCommissionConfigurationRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { FeeConfigService } from "../modules/market"

/**
 * Control-portal fee configuration administration (EP-04-031, D-04-05).
 *
 * The app portal has no fee/split write endpoint: buyers, sellers and riders
 * receive server-derived quotes. These control endpoints read configuration
 * history and append effective-dated NGN rows with a reason through
 * `FeeConfigService`; the service/database require `admin.configuration.read`
 * or `admin.configuration.write` and append audit in the same transaction.
 * No currency, split, total, rate default or actor is accepted from the body.
 */
@Controller("control/finance/fee-configurations")
@Audience("control")
export class FinanceFeeConfigurationController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(FeeConfigService) private readonly fees: FeeConfigService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  private async session(request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    return { context, session }
  }

  @Get()
  async list(@Req() request: FastifyRequest) {
    const { session } = await this.session(request)
    return this.fees.listConfigurations({
      accountId: session.accountId,
      userId: session.userId,
    })
  }

  @Post("delivery-fee")
  @HttpCode(201)
  async createDeliveryFee(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(createDeliveryFeeConfigurationRequest, body)
    const { context, session } = await this.session(request)
    return this.fees.createDeliveryFeeConfiguration({
      accountId: session.accountId,
      userId: session.userId,
      baseFee: input.baseFee,
      includedKm: input.includedKm,
      perKmFee: input.perKmFee,
      includedKg: input.includedKg,
      perKgFee: input.perKgFee,
      riderShareBps: input.riderShareBps,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo ?? null,
      reason: input.reason,
      context: { ...context, sessionId: session.sessionId },
    })
  }

  @Post("seller-commission")
  @HttpCode(201)
  async createSellerCommission(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(createSellerCommissionConfigurationRequest, body)
    const { context, session } = await this.session(request)
    return this.fees.createSellerCommissionConfiguration({
      accountId: session.accountId,
      userId: session.userId,
      sellerCommissionBps: input.sellerCommissionBps,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo ?? null,
      reason: input.reason,
      context: { ...context, sessionId: session.sessionId },
    })
  }
}
