import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  addProductMediaRequest,
  adjustInventoryRequest,
  createProductRequest,
  productMediaUploadRequest,
  updateProductRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketMediaService, MarketProductsService, entityEtag } from "../modules/market"

/**
 * Seller product, media and inventory API (EP-04-011).
 *
 * Drafts require active `market.sell` and remain private to their owner.
 * Publish/unpublish, edits to published products and inventory mutations
 * re-check the seller-lane capability inside the transaction. The owning
 * account and store come from the session; non-owners receive not-found.
 * Product/media uploads use only public-media keys under the seller's owned
 * upload registry prefix.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("market/products")
@Audience("app")
export class MarketProductsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.products")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketProductsService) private readonly products: MarketProductsService,
    @Inject(MarketMediaService) private readonly media: MarketMediaService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post("media-upload")
  @HttpCode(201)
  async beginMediaUpload(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(productMediaUploadRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.media.beginProductMediaUpload({
      accountId: session.accountId,
      userId: session.userId,
      context,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })
  }

  @Get("mine")
  async listMine(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.products.listMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
    })
  }

  @Post()
  @HttpCode(201)
  async create(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(createProductRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const product = await this.products.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      title: input.title,
      description: input.description,
      categoryId: input.categoryId,
      subcategoryId: input.subcategoryId,
      productTypeId: input.productTypeId,
      attributes: input.attributes,
      priceAmount: input.priceAmount,
      currency: input.currency,
      weightKg: input.weightKg,
      sku: input.sku,
    })
    reply.header("etag", entityEtag(product.updatedAt))
    return product
  }

  @Get(":id")
  async getMine(
    @Param("id") productId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const product = await this.products.getMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
    })
    reply.header("etag", entityEtag(product.updatedAt))
    return product
  }

  @Patch(":id")
  async update(
    @Param("id") productId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updateProductRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const product = await this.products.update({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
      title: input.title,
      description: input.description,
      categoryId: input.categoryId,
      subcategoryId: input.subcategoryId,
      productTypeId: input.productTypeId,
      attributes: input.attributes,
      priceAmount: input.priceAmount,
      currency: input.currency,
      weightKg: input.weightKg,
      sku: input.sku,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(product.updatedAt))
    return product
  }

  @Post(":id/publish")
  @HttpCode(200)
  async publish(
    @Param("id") productId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const product = await this.products.publish({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(product.updatedAt))
    return product
  }

  @Post(":id/pause")
  @HttpCode(200)
  async pause(
    @Param("id") productId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const product = await this.products.pause({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(product.updatedAt))
    return product
  }

  @Post(":id/unpublish")
  @HttpCode(200)
  async unpublish(
    @Param("id") productId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const product = await this.products.unpublish({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(product.updatedAt))
    return product
  }

  @Post(":id/archive")
  @HttpCode(200)
  async archive(
    @Param("id") productId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const product = await this.products.archive({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(product.updatedAt))
    return product
  }

  @Post(":id/media")
  @HttpCode(201)
  async addMedia(
    @Param("id") productId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(addProductMediaRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const result = await this.media.addProductMedia({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
      mediaKey: input.mediaKey,
      position: input.position,
    })
    reply.header("etag", entityEtag(result.productUpdatedAt))
    return result.media
  }

  @Get(":id/inventory")
  async getInventory(
    @Param("id") productId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const inventory = await this.products.getInventory({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
    })
    reply.header("etag", entityEtag(inventory.updatedAt))
    return inventory
  }

  @Post(":id/inventory/adjust")
  @HttpCode(200)
  async adjustInventory(
    @Param("id") productId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(adjustInventoryRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const inventory = await this.products.adjustInventory({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId,
      quantityDelta: input.quantityDelta,
      reason: input.reason,
    })
    reply.header("etag", entityEtag(inventory.updatedAt))
    return inventory
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many product requests. Try again later.", 429, {
        "retry-after": String(result.retryAfterSeconds),
      })
    }
  }

  private async loadSession(request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    return { session, context }
  }
}
