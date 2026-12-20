import { Inject, Injectable } from "@nestjs/common"
import {
  PaymentProviderError,
  type AccountNameEnquiry,
  type AccountNameEnquiryRequest,
  type PaymentStatus,
  type PaymentStatusQuery,
  type PayoutRequest,
  type PayoutResult,
  type ProviderOperationContext,
} from "../../integrations/payments/payment-provider"
import { PaystackPayoutClient, type PaystackMode } from "../../integrations/paystack"
import { API_CONFIG, type ApiConfig, type PaymentMode } from "../../config"
import { PaymentProviderSettingsService } from "../platform"
import type { PayoutProviderPort } from "./payout-execution.service"

/**
 * Active-provider router (founder decision 2026-11-26; VFD retired 2026-12-20).
 *
 * Paystack is the only provider that can be selected. The router still reads
 * `platform.payment_provider_setting` on every call, and fails closed without
 * constructing or calling a VFD client if a historical row ever names VFD.
 * Secrets are read from configuration only.
 */
@Injectable()
export class PaymentProviderRouter implements PayoutProviderPort {
  /** Not used for routing; the result carries the concrete provider. */
  readonly provider = "router"

  constructor(
    @Inject(PaymentProviderSettingsService)
    private readonly settings: PaymentProviderSettingsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async initiatePayout(
    input: PayoutRequest,
    context: ProviderOperationContext,
  ): Promise<PayoutResult> {
    const active = await this.activeSetting()
    return this.paystack(active.mode).initiatePayout(input, context)
  }

  async getPaymentStatus(query: PaymentStatusQuery): Promise<PaymentStatus> {
    const active = await this.activeSetting()
    return this.paystack(active.mode).getPaymentStatus(query)
  }

  async resolveAccountName(input: AccountNameEnquiryRequest): Promise<AccountNameEnquiry> {
    const active = await this.activeSetting()
    return this.paystack(active.mode).resolveAccountName(input)
  }

  private async activeSetting(): Promise<{ readonly mode: PaymentMode }> {
    const active = await this.settings.activeSetting()
    if (active.provider !== "paystack") {
      throw new PaymentProviderError(
        "PROVIDER_UNAVAILABLE",
        "VFD is retired and cannot be used as a payment provider.",
        { retryable: false },
      )
    }
    return active
  }

  private paystack(mode: PaystackMode): PaystackPayoutClient {
    const paystack = this.config.paystack
    return new PaystackPayoutClient({
      baseUrl: paystack.baseUrl,
      mode,
      secretKey: mode === "live" ? paystack.secretKeyLive : paystack.secretKeyTest,
      requestTimeoutMs: this.config.vfd.requestTimeoutMs,
      maxRetries: this.config.vfd.maxRetries,
      retryBaseMs: this.config.vfd.retryBaseMs,
    })
  }
}
