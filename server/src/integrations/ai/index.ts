/**
 * AI Integration Module seam (HSI Phase 4 foundation).
 *
 * Provider-neutral server-side interface for a future approved AI provider.
 * No provider SDK, network call, credential or model is configured in this
 * foundation; `UnconfiguredAiProvider` fails closed and reports its truthful
 * state. Any future provider adapter must be separately founder-approved,
 * must accept only bounded/minimised evidence context and must never access
 * Hivorr databases/internal services directly.
 */
export const AI_PROVIDER = "HIVORR_AI_PROVIDER" as const

export type AiProviderKind = "unconfigured" | "approved"

export interface AiProviderStatus {
  readonly provider: string
  readonly configured: boolean
  readonly executionAvailable: boolean
  readonly reason: string | null
}

export interface AiInvestigationInput {
  readonly runId: string
  readonly agentIdentity: "ogbon"
  readonly eventIds: readonly string[]
  readonly evidenceIds: readonly string[]
}

export interface AiInvestigationOutput {
  readonly report: unknown
}

export interface AiProvider {
  readonly provider: string
  readonly configured: boolean
  status(): AiProviderStatus
  investigate(input: AiInvestigationInput): Promise<AiInvestigationOutput>
}

export class AiProviderUnavailableError extends Error {
  constructor(readonly code: "not_configured" | "not_implemented") {
    super(
      code === "not_configured"
        ? "No approved AI provider is configured for HSI investigation."
        : "AI investigation execution is not enabled in the HSI Phase 4 foundation.",
    )
    this.name = "AiProviderUnavailableError"
  }
}

export class UnconfiguredAiProvider implements AiProvider {
  readonly provider = "unconfigured"
  readonly configured = false

  status(): AiProviderStatus {
    return {
      provider: this.provider,
      configured: false,
      executionAvailable: false,
      reason:
        "No approved AI provider/model or data-processing decision is configured; external AI invocation is disabled.",
    }
  }

  async investigate(_input: AiInvestigationInput): Promise<AiInvestigationOutput> {
    throw new AiProviderUnavailableError("not_configured")
  }
}

export {
  AI_AGENT_IDENTITIES,
  AI_MODALITIES,
  AI_TOOL_POLICY,
  AiFoundationUnavailableError,
  AiToolNotAllowedError,
  UnconfiguredAiFoundationProvider,
  assertAiToolAllowed,
  isAiToolAllowed,
} from "./foundation"
export type {
  AiAgentIdentity,
  AiFoundationProvider,
  AiFoundationProviderStatus,
  AiGenerationRequest,
  AiGenerationResult,
  AiModality,
} from "./foundation"
