import { minorUnitsToMoney } from "@hivorr/shared"

import { PaymentProviderError, type PaymentProviderErrorCode } from "../payments/payment-provider"
import type {
  SettlementQuery,
  SettlementRecord,
  SettlementSource,
  SettlementStatus,
} from "../payments/settlement"
import type { PaystackPayoutDependencies, PaystackPayoutOptions } from "./payouts"

/**
 * Paystack settlement listing (EP-02-055).
 *
 * Reconciliation reads what Paystack says settled in a window. Collections are
 * listed from `/transaction` and payouts from `/transfer`; each is paged until
 * the provider stops returning rows. The adapter normalises kobo to the
 * `numeric(20,4)` amount the ledger uses and maps vendor statuses to the
 * neutral settlement states.
 *
 * The adapter is read-only. It never creates a transfer, never retries a
 * mutation, and fails closed when the secret key for the active mode is absent.
 * No key, account number or raw payload is logged.
 */
export interface PaystackSettlementOptions extends PaystackPayoutOptions {
  /** Guard against a provider that repeats a page forever. */
  readonly maxPages?: number
}

interface PaystackEnvelope<T> {
  readonly status?: unknown
  readonly message?: unknown
  readonly data?: T
  readonly meta?: {
    readonly page?: unknown
    readonly pageCount?: unknown
  }
}

interface PaystackTransactionRow {
  readonly reference?: unknown
  readonly amount?: unknown
  readonly currency?: unknown
  readonly status?: unknown
  readonly paid_at?: unknown
  readonly created_at?: unknown
}

interface PaystackTransferRow {
  readonly reference?: unknown
  readonly transfer_code?: unknown
  readonly amount?: unknown
  readonly currency?: unknown
  readonly status?: unknown
  readonly transferred_at?: unknown
  readonly created_at?: unknown
}

const DEFAULT_MAX_PAGES = 100
const PAGE_SIZE = 100
const MAXIMUM_RETRY_DELAY_MS = 2_000

function failure(
  code: PaymentProviderErrorCode,
  message: string,
  retryable: boolean,
): PaymentProviderError {
  return new PaymentProviderError(code, message, { retryable })
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function valueOf(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim()
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return null
}

function koboToMoney(value: unknown): string {
  const kobo =
    typeof value === "number" && Number.isFinite(value)
      ? BigInt(Math.trunc(value))
      : typeof value === "string" && /^[0-9]+$/.test(value)
        ? BigInt(value)
        : null
  if (kobo === null) {
    throw failure("PROVIDER_INVALID_PAYLOAD", "Paystack returned an unreadable amount.", false)
  }
  return minorUnitsToMoney(kobo * 100n)
}

function depositStatus(value: unknown): SettlementStatus {
  const status = typeof value === "string" ? value.toLowerCase() : ""
  if (status === "success") return "settled"
  if (status === "reversed") return "reversed"
  if (status === "failed") return "failed"
  return "pending"
}

function transferStatus(value: unknown): SettlementStatus {
  const status = typeof value === "string" ? value.toLowerCase() : ""
  if (status === "success") return "settled"
  if (status === "reversed") return "reversed"
  if (status === "failed") return "failed"
  return "pending"
}

export class PaystackSettlementClient implements SettlementSource {
  readonly provider = "paystack"

  private readonly fetchImpl: typeof fetch
  private readonly sleep: (milliseconds: number) => Promise<void>
  private readonly now: () => number

  constructor(
    private readonly options: PaystackSettlementOptions,
    dependencies: PaystackPayoutDependencies = {},
  ) {
    this.fetchImpl = dependencies.fetchImpl ?? fetch
    this.sleep = dependencies.sleep ?? defaultSleep
    this.now = dependencies.now ?? Date.now
  }

  async listSettlements(query: SettlementQuery): Promise<readonly SettlementRecord[]> {
    const from = Date.parse(query.from)
    const to = Date.parse(query.to)
    if (Number.isNaN(from) || Number.isNaN(to) || to <= from) {
      throw failure("PROVIDER_INVALID_PAYLOAD", "A settlement window is not valid.", false)
    }
    if (!/^[A-Z]{3}$/.test(query.currency)) {
      throw failure("PROVIDER_INVALID_PAYLOAD", "A settlement currency is not valid.", false)
    }

    const deposits = await this.pages<PaystackTransactionRow>("/transaction", query, (row) => {
      const reference = valueOf(row.reference)
      if (!reference) return null
      return {
        providerReference: reference,
        direction: "deposit",
        status: depositStatus(row.status),
        amount: koboToMoney(row.amount),
        currency: valueOf(row.currency) ?? query.currency,
        occurredAt: this.isoOf(row.paid_at ?? row.created_at),
      }
    })

    const payouts = await this.pages<PaystackTransferRow>("/transfer", query, (row) => {
      const reference = valueOf(row.transfer_code) ?? valueOf(row.reference)
      if (!reference) return null
      return {
        providerReference: reference,
        direction: "payout",
        status: transferStatus(row.status),
        amount: koboToMoney(row.amount),
        currency: valueOf(row.currency) ?? query.currency,
        occurredAt: this.isoOf(row.transferred_at ?? row.created_at),
      }
    })

    return [...deposits, ...payouts]
  }

  private async pages<T>(
    path: string,
    query: SettlementQuery,
    map: (row: T) => SettlementRecord | null,
  ): Promise<SettlementRecord[]> {
    const records: SettlementRecord[] = []
    const maxPages = this.options.maxPages ?? DEFAULT_MAX_PAGES

    for (let page = 1; page <= maxPages; page += 1) {
      const envelope = await this.send<T[]>({
        path,
        query: {
          from: query.from,
          to: query.to,
          currency: query.currency,
          perPage: String(PAGE_SIZE),
          page: String(page),
        },
      })

      if (envelope.status !== true || !Array.isArray(envelope.data)) {
        throw failure(
          "PROVIDER_INVALID_PAYLOAD",
          "Paystack returned an unreadable settlement page.",
          false,
        )
      }

      const rows = envelope.data
      for (const row of rows) {
        const record = map(row)
        if (record) records.push(record)
      }

      const pageCount = Number(envelope.meta?.pageCount)
      if (rows.length < PAGE_SIZE) break
      if (Number.isFinite(pageCount) && page >= pageCount) break
      if (page === maxPages) {
        throw failure(
          "PROVIDER_INVALID_PAYLOAD",
          "Paystack returned more settlement pages than the configured limit.",
          false,
        )
      }
    }

    return records
  }

  private isoOf(value: unknown): string {
    if (typeof value === "string" && value.trim()) {
      const parsed = new Date(value)
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
    }
    return new Date(this.now()).toISOString()
  }

  private async send<T>(request: {
    readonly path: string
    readonly query: Readonly<Record<string, string>>
  }): Promise<PaystackEnvelope<T>> {
    const key = this.options.secretKey
    if (!key) {
      throw failure(
        "PROVIDER_AUTH_FAILED",
        "Paystack is not configured for the active mode.",
        false,
      )
    }

    const url = new URL(`${this.options.baseUrl}${request.path}`)
    for (const [name, value] of Object.entries(request.query)) {
      url.searchParams.set(name, value)
    }

    let lastError: PaymentProviderError | null = null

    for (let attempt = 0; attempt <= this.options.maxRetries; attempt += 1) {
      if (attempt > 0) {
        const delay = Math.min(
          this.options.retryBaseMs * 2 ** (attempt - 1),
          MAXIMUM_RETRY_DELAY_MS,
        )
        await this.sleep(delay)
      }

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), this.options.requestTimeoutMs)

      try {
        const response = await this.fetchImpl(url, {
          method: "GET",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${key}`,
          },
          signal: controller.signal,
        })

        if (response.status === 401 || response.status === 403) {
          throw failure("PROVIDER_AUTH_FAILED", "Paystack rejected the secret key.", false)
        }
        if (response.status === 429 || response.status >= 500) {
          lastError = failure("PROVIDER_UNAVAILABLE", "Paystack is unavailable.", true)
          continue
        }
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as PaystackEnvelope<T> | null
          const message = typeof payload?.message === "string" ? payload.message : undefined
          throw failure(
            "PROVIDER_REJECTED",
            message ?? "Paystack rejected the settlement read.",
            false,
          )
        }

        const payload = (await response.json().catch(() => null)) as PaystackEnvelope<T> | null
        if (!payload) {
          throw failure(
            "PROVIDER_INVALID_PAYLOAD",
            "Paystack returned an unreadable response.",
            false,
          )
        }
        return payload
      } catch (error) {
        if (error instanceof PaymentProviderError) {
          if (!error.retryable) throw error
          lastError = error
          continue
        }
        if (controller.signal.aborted) {
          lastError = failure("PROVIDER_TIMEOUT", "Paystack did not answer in time.", true)
          continue
        }
        lastError = failure("PROVIDER_UNAVAILABLE", "The Paystack settlement read failed.", true)
      } finally {
        clearTimeout(timer)
      }
    }

    throw lastError ?? failure("PROVIDER_UNAVAILABLE", "Paystack is unavailable.", true)
  }
}
