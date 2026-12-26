import type { EnvironmentId, PortalId } from "@hivorr/shared"

export interface LogisticsContext {
  readonly audience: PortalId
  readonly environment: EnvironmentId
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
}

export interface LogisticsActor {
  readonly accountId: string
  readonly userId: string
  readonly context: LogisticsContext
}
