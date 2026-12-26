import type { EnvironmentId, PortalId } from "@hivorr/shared"

export interface MarketContext {
  readonly audience: PortalId
  readonly environment: EnvironmentId
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
}

export interface MarketActor {
  readonly accountId: string
  readonly userId: string
  readonly context: MarketContext
}
