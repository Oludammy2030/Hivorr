import { PaymentProviderError } from "../integrations/payments/payment-provider"
import type { DepositPostingService } from "../modules/finance/deposit-posting.service"
import type { WebhookInboxEvent, WebhookInboxRepository } from "./webhook-inbox-repository"
import type { WebhookProcessOutcome, WebhookProcessor } from "./webhook-processing-worker"

function extractEventType(rawBody: Buffer): string | null {
  try {
    const parsed: unknown = JSON.parse(rawBody.toString("utf8"))
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const event = (parsed as { event?: unknown }).event
      if (typeof event === "string" && event.trim().length > 0) {
        return event.trim().slice(0, 200)
      }
    }
  } catch {
    // Malformed signed bodies are stored and then ignored by processing.
  }
  return null
}

/**
 * Adapts a stored Paystack webhook event to the existing deposit posting path.
 * The active provider setting is read for every event so a provider switch
 * stops processing at the next attempt; the original raw body is passed
 * unchanged to the normaliser and provider verification.
 */
export class PaystackWebhookProcessor implements WebhookProcessor {
  constructor(
    private readonly repository: WebhookInboxRepository,
    private readonly deposits: DepositPostingService,
  ) {}

  async process(event: WebhookInboxEvent): Promise<WebhookProcessOutcome> {
    if (event.provider !== "paystack") {
      throw new PaymentProviderError(
        "PROVIDER_INVALID_PAYLOAD",
        "That stored webhook provider is not supported.",
        { retryable: false },
      )
    }
    const active = await this.repository.activeProvider()
    if (active.provider !== "paystack") {
      // A provider switch is a temporary operational state, not a terminal
      // outcome: keep the stored event retryable instead of silently dropping
      // a real Paystack delivery that arrived around the switch.
      throw new PaymentProviderError(
        "PROVIDER_UNAVAILABLE",
        "Paystack is paused for webhook processing.",
        { retryable: true },
      )
    }
    const result = await this.deposits.processPaystackWebhook(event.rawBody, active, event.id)
    const eventType = extractEventType(event.rawBody)
    if (result.posted) {
      return { status: "completed", resultCode: "posted", eventType }
    }
    if (result.reason === "not_verified" || result.reason === "collection_not_found") {
      // Provider verification lag or a collection mapping gap can clear on a
      // later attempt; retry/dead-letter visibly instead of silently ignoring
      // a potentially paid deposit. Replays remain idempotent by reference.
      throw new PaymentProviderError(
        "PROVIDER_UNAVAILABLE",
        `Paystack webhook is recoverable: ${result.reason}.`,
        { retryable: true },
      )
    }
    return {
      status: "ignored",
      resultCode: result.reason ?? (result.accepted ? "ignored" : "rejected"),
      eventType,
    }
  }
}
