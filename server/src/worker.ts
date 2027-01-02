import { ConfigurationError, loadConfig } from "./config"
import { createLogger } from "./common/logger"
import type { DatabaseService } from "./db/database.service"
import { createDatabasePool } from "./db/pool"
import { withTransaction, type TransactionContext, type TransactionOptions } from "./db/transaction"
import { createEmailAdapter } from "./integrations/email/zeptomail.adapter"
import { PaystackSettlementClient } from "./integrations/paystack"
import {
  ClamAvScanner,
  UnconfiguredMalwareScanner,
  type MalwareScanner,
} from "./integrations/scanner"
import { UnconfiguredSmsAdapter } from "./integrations/sms/sms.adapter"
import {
  R2ObjectStorage,
  UnconfiguredObjectStorage,
  type ObjectStorage,
} from "./integrations/storage"
import { HttpGitHubClient, HttpGitHubRemediationClient } from "./integrations/github"
import { HttpTelegramClient } from "./integrations/telegram"
import {
  DepositEligibilityService,
  DepositPostingService,
  EscrowService,
  FinanceLimitService,
  LedgerService,
  PayoutExpiryService,
  SplitSettlementService,
  WalletService,
} from "./modules/finance"
import type { PaymentProviderSettingsService } from "./modules/platform"
import {
  ReconciliationService,
  type ReconciliationDatabase,
} from "./modules/finance/reconciliation.service"
import { IdentityService } from "./modules/identity"
import { ServicesEscrowService, ServicesFeesService } from "./modules/services"
import { MarketOrdersService } from "./modules/market"
import { ErrandsService } from "./modules/errands"
import { AutoReleaseRepository } from "./worker/auto-release-repository"
import { AutoReleaseWorker } from "./worker/auto-release-worker"
import { EvidenceScanRepository } from "./worker/evidence-scan-repository"
import { EvidenceScanWorker } from "./worker/evidence-scan-worker"
import type { OutboxLogger } from "./worker/outbox"
import { OutboxRepository } from "./worker/outbox-repository"
import { EngineeringMonitorRepository } from "./worker/engineering-monitor-repository"
import { EngineeringMonitorWorker } from "./worker/engineering-monitor-worker"
import { EngineeringTelegramRepository } from "./worker/engineering-telegram-repository"
import {
  EngineeringTelegramWorker,
  telegramDeliveryLeaseMs,
} from "./worker/engineering-telegram-worker"
import { EngineeringReleaseEvidenceRepository } from "./worker/engineering-release-evidence-repository"
import {
  EngineeringReleaseEvidenceWorker,
  releaseEvidenceLeaseMs,
} from "./worker/engineering-release-evidence-worker"
import { SecurityRemediationRepository } from "./worker/security-remediation-repository"
import { SecurityRemediationWorker } from "./worker/security-remediation-worker"
import { OutboxWorker } from "./worker/outbox-worker"
import { PayoutExpiryRepository } from "./worker/payout-expiry-repository"
import { PayoutExpiryWorker } from "./worker/payout-expiry-worker"
import { RateLimitCleanupRepository } from "./worker/rate-limit-cleanup-repository"
import {
  RATE_LIMIT_CLEANUP_BATCH_SIZE,
  RATE_LIMIT_CLEANUP_INTERVAL_MS,
  RateLimitCleanupWorker,
} from "./worker/rate-limit-cleanup-worker"
import { PaystackWebhookProcessor } from "./worker/paystack-webhook-processor"
import { WebhookInboxRepository } from "./worker/webhook-inbox-repository"
import { WebhookProcessingWorker } from "./worker/webhook-processing-worker"
import { NotificationDispatcher } from "./worker/notification-dispatcher"
import { createHandlerRegistry } from "./worker/handler-registry"
import { LogisticsAssignmentExpiryService } from "./modules/logistics"
import { ReconciliationRepository } from "./worker/reconciliation-repository"
import {
  ReconciliationWorker,
  type ResolvedReconciliationRunner,
} from "./worker/reconciliation-worker"
import { ServicesReleaseRepository } from "./worker/services-release-repository"
import { ServicesReleaseWorker } from "./worker/services-release-worker"
import { startWorkerHealthServer, stopWorkerHealthServer } from "./worker/health"

/**
 * Evidence scanning is optional and fails closed in two ways: without storage or
 * without an engine the loop is not started at all, so evidence stays `PENDING`
 * and unusable rather than being wrongly decided.
 */
export function createStorage(config: ReturnType<typeof loadConfig>): ObjectStorage {
  const storage = config.storage
  if (!storage.endpoint || !storage.bucket || !storage.accessKeyId || !storage.secretAccessKey) {
    return new UnconfiguredObjectStorage()
  }
  return new R2ObjectStorage({
    endpoint: storage.endpoint,
    bucket: storage.bucket,
    publicBucket: storage.publicBucket,
    publicMediaBaseUrl: storage.publicMediaBaseUrl,
    accessKeyId: storage.accessKeyId,
    secretAccessKey: storage.secretAccessKey,
    requestTimeoutMs: config.vfd.requestTimeoutMs,
  })
}

export function createScanner(config: ReturnType<typeof loadConfig>): MalwareScanner {
  if (!config.scanner.host) return new UnconfiguredMalwareScanner()
  return new ClamAvScanner({
    host: config.scanner.host,
    port: config.scanner.port,
    timeoutMs: config.scanner.timeoutMs,
  })
}

function outboxLoggerFor(logger: ReturnType<typeof createLogger>): OutboxLogger {
  const event = (fallback: string, entry: Record<string, unknown>): string =>
    typeof entry.message === "string" ? entry.message : fallback

  return {
    info: (entry) => logger.info(event("worker.event", entry), entry),
    warn: (entry) => logger.warn(event("worker.event", entry), entry),
    error: (entry) => logger.error(event("worker.event", entry), entry),
  }
}

/**
 * Worker entry point.
 *
 * Every EP-03 service notification event type and EP-04 commerce, errand,
 * logistics, settlement and rating event type is registered on the existing
 * outbox handler registry (plus the internal logistics timeout/reassignment
 * signals). An event of an unregistered type is dead-lettered with a clear
 * error rather than silently dropped.
 */
async function bootstrap(): Promise<void> {
  // The worker never holds the API-only POD confirmation key.
  const config = loadConfig({ role: "worker" })
  if (!config.worker.databaseUrl) {
    throw new ConfigurationError(
      "WORKER_DATABASE_URL is required for the worker (DATABASE_URL fallback is local/test only)",
    )
  }

  const logger = createLogger({
    service: "hivorr-worker",
    environment: config.environment,
    level: config.logLevel,
  })
  const outboxLogger = outboxLoggerFor(logger)

  const pool = createDatabasePool(config, {
    applicationName: `hivorr-worker-${config.environment}`,
    databaseUrl: config.worker.databaseUrl,
  })
  const repository = new OutboxRepository(pool, {
    workerId: config.worker.workerId,
    leaseMs: config.worker.leaseMs,
    maxAttempts: config.worker.maxAttempts,
    retryBaseMs: config.worker.retryBaseMs,
  })
  const emailAdapter = createEmailAdapter(config.mail, config.environment)
  const smsAdapter = new UnconfiguredSmsAdapter()
  const notifications = new NotificationDispatcher({
    pool,
    emailAdapter,
    smsAdapter,
  })
  const workerDatabase = {
    withTransaction: <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ) => withTransaction(pool, options, work),
  } as unknown as DatabaseService
  const expiry = new LogisticsAssignmentExpiryService(workerDatabase)
  const worker = new OutboxWorker(
    repository,
    createHandlerRegistry(notifications, expiry, config.environment),
    {
      batchSize: config.worker.batchSize,
      pollIntervalMs: config.worker.pollIntervalMs,
      logger: outboxLogger,
    },
  )

  const engineeringMonitor = new EngineeringMonitorWorker(
    new EngineeringMonitorRepository(pool, config.worker.workerId, 30 * 60 * 1000),
    {
      pollIntervalMs: config.worker.pollIntervalMs,
      logger: outboxLogger,
    },
  )

  const engineeringTelegram =
    config.engineeringTelegram.enabled &&
    config.engineeringTelegram.token &&
    config.engineeringTelegram.chatId
      ? new EngineeringTelegramWorker(
          new EngineeringTelegramRepository(
            pool,
            config.worker.workerId,
            telegramDeliveryLeaseMs({
              workerLeaseMs: config.worker.leaseMs,
              pollIntervalMs: config.engineeringTelegram.pollIntervalMs,
              batchSize: config.worker.batchSize,
              requestTimeoutMs: config.engineeringTelegram.requestTimeoutMs,
            }),
          ),
          new HttpTelegramClient({
            token: config.engineeringTelegram.token,
            chatId: config.engineeringTelegram.chatId,
            timeoutMs: config.engineeringTelegram.requestTimeoutMs,
          }),
          {
            pollIntervalMs: config.engineeringTelegram.pollIntervalMs,
            batchSize: config.worker.batchSize,
            maxAttempts: config.engineeringTelegram.maxAttempts,
            retryBaseMs: config.worker.retryBaseMs,
            quietStartHour: config.engineeringTelegram.quietStartHour,
            quietEndHour: config.engineeringTelegram.quietEndHour,
            digestHour: config.engineeringTelegram.digestHour,
            logger: outboxLogger,
          },
        )
      : undefined

  const engineeringGithub =
    config.engineeringGithub.enabled &&
    config.engineeringGithub.repository &&
    config.engineeringGithub.token &&
    config.engineeringGithub.founderLogin
      ? new EngineeringReleaseEvidenceWorker(
          new EngineeringReleaseEvidenceRepository(
            pool,
            config.worker.workerId,
            releaseEvidenceLeaseMs({
              workerLeaseMs: config.worker.leaseMs,
              pollIntervalMs: config.engineeringGithub.pollIntervalMs,
              requestTimeoutMs: config.engineeringGithub.requestTimeoutMs,
              runsLimit: config.engineeringGithub.runsLimit,
            }),
          ),
          new HttpGitHubClient({
            token: config.engineeringGithub.token,
            repository: config.engineeringGithub.repository,
            timeoutMs: config.engineeringGithub.requestTimeoutMs,
          }),
          {
            pollIntervalMs: config.engineeringGithub.pollIntervalMs,
            runsLimit: config.engineeringGithub.runsLimit,
            repository: config.engineeringGithub.repository,
            founderLogin: config.engineeringGithub.founderLogin,
            logger: outboxLogger,
          },
        )
      : undefined

  const webhookInbox = new WebhookInboxRepository(pool)
  const webhookIdentity = new IdentityService(workerDatabase, config)
  const webhookLimits = new FinanceLimitService(workerDatabase)
  const webhookEligibility = new DepositEligibilityService(
    workerDatabase,
    webhookLimits,
    webhookIdentity,
  )
  const webhookDeposits = new DepositPostingService(
    workerDatabase,
    config,
    webhookIdentity,
    webhookEligibility,
    new LedgerService(workerDatabase),
    {
      activeSetting: async () => {
        throw new Error("Worker webhook processing receives the active provider setting directly.")
      },
    } as unknown as PaymentProviderSettingsService,
  )
  const webhookWorker = new WebhookProcessingWorker(
    webhookInbox,
    new PaystackWebhookProcessor(webhookInbox, webhookDeposits),
    {
      workerId: config.worker.workerId,
      batchSize: config.worker.batchSize,
      pollIntervalMs: config.worker.pollIntervalMs,
      leaseMs: config.worker.leaseMs,
      maxAttempts: config.worker.maxAttempts,
      retryBaseMs: config.worker.retryBaseMs,
      logger: outboxLogger,
    },
  )

  const securityRemediation =
    config.securityGithub.enabled && config.securityGithub.repository && config.securityGithub.token
      ? new SecurityRemediationWorker(
          new SecurityRemediationRepository(pool, config.worker.workerId),
          new HttpGitHubRemediationClient({
            token: config.securityGithub.token,
            repository: config.securityGithub.repository,
            timeoutMs: config.securityGithub.requestTimeoutMs,
          }),
          {
            pollIntervalMs: config.securityGithub.pollIntervalMs,
            leaseSeconds: Math.max(
              60,
              Math.ceil((config.securityGithub.requestTimeoutMs * 7 + 30_000) / 1000),
            ),
            logger: outboxLogger,
          },
        )
      : undefined

  const health = await startWorkerHealthServer({
    repository,
    webhookInbox,
    workerId: config.worker.workerId,
    releaseSha: config.releaseSha,
    environment: config.environment,
    host: config.worker.healthHost,
    port: config.worker.healthPort,
    logger: outboxLogger,
  })

  const storage = createStorage(config)
  const scanner = createScanner(config)
  const evidenceScan =
    storage.configured && scanner.configured
      ? new EvidenceScanWorker(
          new EvidenceScanRepository(pool, config.worker.workerId, config.scanner.leaseMs),
          storage,
          scanner,
          {
            batchSize: config.worker.batchSize,
            pollIntervalMs: config.worker.pollIntervalMs,
            maxAttempts: config.scanner.maxAttempts,
            logger: outboxLogger,
          },
        )
      : undefined

  const reconciliationRepository = new ReconciliationRepository(pool)
  const reconciliationDatabase: ReconciliationDatabase = {
    withTransaction: (options, work) => withTransaction(pool, options, work),
  }

  const reconciliation = config.reconciliation.enabled
    ? new ReconciliationWorker(
        {
          resolveRunner: async (): Promise<ResolvedReconciliationRunner | null> => {
            const active = await reconciliationRepository.activeProvider()
            if (active.provider !== "paystack") return null
            const secretKey =
              active.mode === "live" ? config.paystack.secretKeyLive : config.paystack.secretKeyTest
            if (!secretKey) return null
            return {
              provider: "paystack",
              runner: new ReconciliationService(
                reconciliationDatabase,
                reconciliationRepository,
                new PaystackSettlementClient({
                  baseUrl: config.paystack.baseUrl,
                  mode: active.mode,
                  secretKey,
                  requestTimeoutMs: config.vfd.requestTimeoutMs,
                  maxRetries: config.vfd.maxRetries,
                  retryBaseMs: config.vfd.retryBaseMs,
                }),
                outboxLogger,
              ),
            }
          },
        },
        {
          intervalMs: config.reconciliation.intervalMs,
          windowMs: config.reconciliation.windowMs,
          currency: config.reconciliation.currency,
          ownerUserId: config.reconciliation.ownerUserId ?? null,
          initialDelayMs: config.reconciliation.initialDelayMs,
          environment: config.environment,
          logger: outboxLogger,
        },
      )
    : undefined

  const servicesReleaseDatabase = {
    withTransaction: <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ) => withTransaction(pool, options, work),
  } as unknown as DatabaseService
  const servicesEscrow = new ServicesEscrowService(
    servicesReleaseDatabase,
    new LedgerService(servicesReleaseDatabase),
    new EscrowService(servicesReleaseDatabase),
    new WalletService(servicesReleaseDatabase),
    {
      readFinancialHoldInTransaction: async () => null,
    } as unknown as IdentityService,
    new ServicesFeesService(servicesReleaseDatabase),
  )
  const servicesRelease = new ServicesReleaseWorker(
    new ServicesReleaseRepository(pool),
    {
      releaseDue: (input) => servicesEscrow.releaseDueMilestoneAsSystem(input),
    },
    {
      intervalMs: config.worker.pollIntervalMs,
      batchSize: config.worker.batchSize,
      retryBaseMs: config.worker.retryBaseMs,
      environment: config.environment,
      logger: outboxLogger,
    },
  )

  const autoReleaseSplit = new SplitSettlementService(
    servicesReleaseDatabase,
    new LedgerService(servicesReleaseDatabase),
    new EscrowService(servicesReleaseDatabase),
    new WalletService(servicesReleaseDatabase),
  )
  // Release-only worker instances never receive a checkout/geo dependency;
  // both services require them only on non-release paths.
  const autoReleaseOrders = new MarketOrdersService(
    servicesReleaseDatabase,
    undefined,
    autoReleaseSplit,
  )
  const autoReleaseErrands = new ErrandsService(
    servicesReleaseDatabase,
    undefined,
    autoReleaseSplit,
  )
  const autoRelease = new AutoReleaseWorker(
    new AutoReleaseRepository(pool, config.worker.workerId, config.worker.leaseMs),
    {
      releaseDue: (input) =>
        input.activityId === "market.buy"
          ? autoReleaseOrders.releaseOrderAsSystem({
              orderId: input.activityRef,
              buyerAccountId: input.buyerAccountId,
              environment: input.environment,
            })
          : autoReleaseErrands.releaseErrandAsSystem({
              errandId: input.activityRef,
              requesterAccountId: input.buyerAccountId,
              environment: input.environment,
            }),
    },
    {
      intervalMs: config.worker.pollIntervalMs,
      batchSize: config.worker.batchSize,
      retryBaseMs: config.worker.retryBaseMs,
      environment: config.environment,
      logger: outboxLogger,
    },
  )

  const payoutExpiry = new PayoutExpiryWorker(
    new PayoutExpiryRepository(pool),
    new PayoutExpiryService(workerDatabase),
    {
      intervalMs: config.worker.pollIntervalMs,
      batchSize: config.worker.batchSize,
      environment: config.environment,
      logger: outboxLogger,
    },
  )

  const rateLimitCleanup = new RateLimitCleanupWorker(new RateLimitCleanupRepository(pool), {
    intervalMs: RATE_LIMIT_CLEANUP_INTERVAL_MS,
    batchSize: RATE_LIMIT_CLEANUP_BATCH_SIZE,
    logger: outboxLogger,
  })

  worker.start()
  evidenceScan?.start()
  reconciliation?.start()
  servicesRelease.start()
  autoRelease.start()
  payoutExpiry.start()
  rateLimitCleanup.start()
  webhookWorker.start()
  engineeringMonitor.start()
  engineeringTelegram?.start()
  engineeringGithub?.start()
  securityRemediation?.start()
  if (!evidenceScan) {
    logger.warn("worker.evidence_scan_disabled", {
      storage: storage.configured,
      scanner: scanner.configured,
    })
  }
  if (!reconciliation) {
    logger.warn("worker.reconciliation_disabled", { reason: "RECONCILIATION_ENABLED=false" })
  }
  if (!engineeringTelegram) {
    logger.warn("worker.engineering_telegram_disabled", {
      reason: "ENGINEERING_TELEGRAM_CONFIGURATION_UNSET_OR_INVALID",
    })
  }
  if (!engineeringGithub) {
    logger.warn("worker.engineering_github_disabled", {
      reason: "ENGINEERING_GITHUB_CONFIGURATION_UNSET_OR_INVALID",
    })
  }
  if (!config.paystack.secretKeyTest && !config.paystack.secretKeyLive) {
    logger.warn("worker.webhook_paystack_key_missing", {
      reason: "PAYSTACK_SECRET_KEY_TEST_OR_LIVE_UNSET",
      webhookWorker: true,
    })
  }
  if (!securityRemediation) {
    logger.warn("worker.security_remediation_disabled", {
      reason: "SECURITY_GITHUB_CONFIGURATION_UNSET_OR_INVALID",
    })
  }
  logger.info("worker.started", {
    environment: config.environment,
    workerId: config.worker.workerId,
    releaseSha: config.releaseSha,
    paystackKeyTestConfigured: Boolean(config.paystack.secretKeyTest),
    paystackKeyLiveConfigured: Boolean(config.paystack.secretKeyLive),
    health: health.url,
    evidenceScan: evidenceScan !== undefined,
    reconciliation: reconciliation !== undefined,
    servicesRelease: true,
    autoRelease: true,
    payoutExpiry: true,
    rateLimitCleanup: true,
    webhookWorker: true,
    engineeringMonitor: true,
    engineeringTelegram: engineeringTelegram !== undefined,
    engineeringGithub: engineeringGithub !== undefined,
    securityRemediation: securityRemediation !== undefined,
    notifications: true,
    smsConfigured: smsAdapter.configured,
  })

  const shutdown = async (signal: string): Promise<void> => {
    logger.info("worker.stopping", { signal })
    await worker.stop()
    await evidenceScan?.stop()
    await reconciliation?.stop()
    await servicesRelease.stop()
    await autoRelease.stop()
    await payoutExpiry.stop()
    await rateLimitCleanup.stop()
    await webhookWorker.stop()
    await engineeringMonitor.stop()
    await engineeringTelegram?.stop()
    await engineeringGithub?.stop()
    await securityRemediation?.stop()
    await stopWorkerHealthServer(health.server, outboxLogger)
    await pool.end()
    process.exit(0)
  }

  process.once("SIGTERM", () => void shutdown("SIGTERM"))
  process.once("SIGINT", () => void shutdown("SIGINT"))
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown startup failure"
  console.error(`hivorr-worker: failed to start: ${message}`)
  process.exit(1)
})
