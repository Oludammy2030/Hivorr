/**
 * Shared AI foundation provider-neutral seam (FND-003).
 *
 * This is not a live AI provider integration. No provider SDK, network call,
 * credential, model routing, prompt runtime or user-facing AI exists here:
 * the only implementation fails closed. A future provider adapter requires a
 * separate founder-approved provider/data-processing decision (and EP-06 entry
 * gate or an approved re-scope). Existing HSI investigation seam in `index.ts`
 * is preserved unchanged.
 */
export const AI_MODALITIES = ["text.generate", "image.generate", "image.edit"] as const
export type AiModality = (typeof AI_MODALITIES)[number]

export const AI_AGENT_IDENTITIES = ["imo", "lab", "grow", "ogbon", "oye"] as const
export type AiAgentIdentity = (typeof AI_AGENT_IDENTITIES)[number]

export interface AiFoundationProviderStatus {
  readonly provider: string
  readonly configured: boolean
  readonly executionAvailable: boolean
  readonly modalities: readonly AiModality[]
  readonly reason: string | null
}

export interface AiGenerationRequest {
  readonly modality: AiModality
  readonly agentIdentity: AiAgentIdentity
  readonly accountId: string
  readonly contextRef: string
}

export interface AiGenerationResult {
  readonly provider: string
  readonly modality: AiModality
  readonly output: unknown
  readonly usageUnits: number
}

export interface AiFoundationProvider {
  readonly provider: string
  readonly configured: boolean
  status(): AiFoundationProviderStatus
  generate(request: AiGenerationRequest): Promise<AiGenerationResult>
}

export class AiFoundationUnavailableError extends Error {
  constructor(readonly code: "not_configured" | "not_implemented" = "not_configured") {
    super(
      code === "not_configured"
        ? "No approved AI provider or data-processing decision is configured; AI execution is disabled."
        : "AI execution is not implemented in the shared AI foundation.",
    )
    this.name = "AiFoundationUnavailableError"
  }
}

export class UnconfiguredAiFoundationProvider implements AiFoundationProvider {
  readonly provider = "unconfigured"
  readonly configured = false

  status(): AiFoundationProviderStatus {
    return {
      provider: this.provider,
      configured: false,
      executionAvailable: false,
      modalities: [],
      reason:
        "No approved AI provider/model or data-processing decision is configured; external AI invocation is disabled.",
    }
  }

  async generate(_request: AiGenerationRequest): Promise<AiGenerationResult> {
    throw new AiFoundationUnavailableError("not_configured")
  }
}

/**
 * Tool allowlist is empty by default (deny-by-default). A measurement, policy
 * and founder-approved task are required before any tool can be added.
 */
export const AI_TOOL_POLICY: readonly string[] = Object.freeze([])

export class AiToolNotAllowedError extends Error {
  constructor(readonly tool: string) {
    super(`AI tool "${tool}" is not allowed by the deny-by-default tool policy.`)
    this.name = "AiToolNotAllowedError"
  }
}

export function isAiToolAllowed(tool: string): boolean {
  return AI_TOOL_POLICY.includes(tool)
}

export function assertAiToolAllowed(tool: string): void {
  if (!isAiToolAllowed(tool)) {
    throw new AiToolNotAllowedError(tool)
  }
}
