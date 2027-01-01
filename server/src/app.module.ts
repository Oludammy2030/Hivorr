import { type DynamicModule, Module } from "@nestjs/common"
import { APP_FILTER, APP_GUARD, Reflector } from "@nestjs/core"

import { ApiErrorFilter } from "./common/api-error.filter"
import { AudienceGuard } from "./common/audience"
import { ERROR_TRACKER } from "./common/error-tracker"
import { createErrorTracker } from "./common/sentry-error-tracker"
import { LOGGER, createLogger, type Logger } from "./common/logger"
import { API_CONFIG, type ApiConfig } from "./config"
import { DatabaseService } from "./db/database.service"
import { EMAIL_ADAPTER } from "./integrations/email/email.adapter"
import { createEmailAdapter } from "./integrations/email/zeptomail.adapter"
import { SMS_ADAPTER, UnconfiguredSmsAdapter } from "./integrations/sms/sms.adapter"
import {
  VFD_ACCOUNT_NAME,
  VFD_AUTH,
  VFD_PAYOUTS,
  VfdAccountNameClient,
  VfdAuthClient,
  VfdPayoutClient,
  VfdSha512TransferSigner,
} from "./integrations/vfd"
import { HealthController } from "./api/health.controller"
import { AI_PROVIDER, UnconfiguredAiProvider } from "./integrations/ai"
import {
  OBJECT_STORAGE,
  R2ObjectStorage,
  UnconfiguredObjectStorage,
  type ObjectStorage,
} from "./integrations/storage"
import { DeterministicGeoProvider, MapboxGeoProvider } from "./integrations/mapbox"
import { WalletController } from "./api/wallet.controller"
import { VerificationLaneController } from "./api/verification-lane.controller"
import { KycController } from "./api/kyc.controller"
import { PaymentsController } from "./api/payments.controller"
import { PaystackWebhookController } from "./api/paystack-webhook.controller"
import { ReconciliationController } from "./api/reconciliation.controller"
import { FinanceTraceController } from "./api/finance-trace.controller"
import { FinanceFeeConfigurationController } from "./api/finance-fee-configuration.controller"
import { FinanceSplitRefundsController } from "./api/finance-split-refunds.controller"
import { MarketEarningsController } from "./api/market-earnings.controller"
import { LogisticsEarningsController } from "./api/logistics-earnings.controller"
import { GrantsController } from "./modules/identity/grants/grants.controller"
import { GrantsService } from "./modules/identity/grants/grants.service"
import { IdentityController } from "./modules/identity/identity.controller"
import { IdentityService } from "./modules/identity/identity.service"
import { SessionController } from "./api/session.controller"
import { ActivityController } from "./api/activity.controller"
import { HubModulesController } from "./api/hub-modules.controller"
import { AuditController } from "./api/audit.controller"
import { EngineeringController } from "./api/engineering.controller"
import { SecurityController } from "./api/security.controller"
import { ControlAuthorityController } from "./api/control-authority.controller"
import { UsersController } from "./api/users.controller"
import { StaffController } from "./api/staff.controller"
import { StaffInviteController } from "./api/staff-invite.controller"
import { RolesController } from "./api/roles.controller"
import { DenialsController } from "./api/denials.controller"
import { AccountGovernanceController } from "./api/account-governance.controller"
import { ApprovalsController } from "./api/approvals.controller"
import { PartnersController } from "./api/partners.controller"
import { PartnerController } from "./api/partner.controller"
import { CasesController } from "./api/cases.controller"
import { EvidenceController } from "./api/evidence.controller"
import { VerificationController } from "./api/verification.controller"
import { TaxonomyController } from "./api/taxonomy.controller"
import { ServicesListingController } from "./api/services-listing.controller"
import { ServicesPortfolioController } from "./api/services-portfolio.controller"
import { MessagingController } from "./api/messaging.controller"
import { NotificationsController } from "./api/notifications.controller"
import { ServicesJobsController } from "./api/services-jobs.controller"
import { ServicesApplicationsController } from "./api/services-applications.controller"
import { ServicesEngagementsController } from "./api/services-engagements.controller"
import { ServicesMilestonesController } from "./api/services-milestones.controller"
import { ServicesReviewsController } from "./api/services-reviews.controller"
import { ServicesAppointmentsController } from "./api/services-appointments.controller"
import { ServicesEscrowController } from "./api/services-escrow.controller"
import { ServicesEarningsController } from "./api/services-earnings.controller"
import { ServicesDisputesController } from "./api/services-disputes.controller"
import { CommerceDisputesController } from "./api/commerce-disputes.controller"
import { CommerceRatingsController } from "./api/commerce-ratings.controller"
import { MarketAnalyticsController } from "./api/market-analytics.controller"
import { LogisticsPerformanceController } from "./api/logistics-performance.controller"
import { MarketStoresController } from "./api/market-stores.controller"
import { MarketProductsController } from "./api/market-products.controller"
import { MarketCatalogueController } from "./api/market-catalogue.controller"
import { MarketCartController } from "./api/market-cart.controller"
import { MarketOrdersController } from "./api/market-orders.controller"
import { MarketSellerOrdersController } from "./api/market-seller-orders.controller"
import { MarketInvoicesController } from "./api/market-invoices.controller"
import { ErrandsController } from "./api/errands.controller"
import { ErrandsLifecycleController } from "./api/errands-lifecycle.controller"
import { LogisticsProviderController } from "./api/logistics-provider.controller"
import { LogisticsPoolController } from "./api/logistics-pool.controller"
import { LogisticsDispatchController } from "./api/logistics-dispatch.controller"
import { LogisticsAssignmentsController } from "./api/logistics-assignments.controller"
import { LogisticsDeliveryController } from "./api/logistics-delivery.controller"
import { LogisticsTrackingStreamController } from "./api/logistics-tracking-stream.controller"
import { StaffService } from "./modules/admin/staff.service"
import { EngineeringService } from "./modules/engineering"
import { SecurityService } from "./modules/security"
import { RolesService } from "./modules/admin/roles.service"
import { DenialsService } from "./modules/admin/denials.service"
import { AccountGovernanceService } from "./modules/admin/account-governance.service"
import { ApprovalsService } from "./modules/admin/approvals.service"
import { PartnersService } from "./modules/admin/partners.service"
import { PartnerPortalService } from "./modules/admin/partner-portal.service"
import { CasesService } from "./modules/admin/cases.service"
import { EvidenceService } from "./modules/admin/evidence.service"
import { VerificationService } from "./modules/admin/verification.service"
import { DisputeService } from "./modules/admin/dispute.service"
import { CommerceDisputeAdminService } from "./modules/admin/commerce-dispute-admin.service"
import { CommerceDisputeService } from "./modules/admin/commerce-dispute.service"
import { ProfileService } from "./modules/profile/profile.service"
import { VerificationLaneService } from "./modules/profile/verification.service"
import { VerificationEvidenceService } from "./modules/profile/verification-evidence.service"
import { DepositEligibilityService } from "./modules/finance/deposit-eligibility.service"
import { CollectionAccountService } from "./modules/finance/collection-account.service"
import { DepositPostingService } from "./modules/finance/deposit-posting.service"
import { FinanceEarningsService } from "./modules/finance/earnings.service"
import { LedgerService } from "./modules/finance/ledger.service"
import { EscrowService } from "./modules/finance/escrow.service"
import { SplitSettlementService } from "./modules/finance/split-settlement.service"
import { CancellationRefundService } from "./modules/finance/cancellation-refund.service"
import { FinanceLimitService } from "./modules/finance/limit.service"
import {
  PayoutAccountService,
  PAYOUT_ACCOUNT_NAME_RESOLVER,
} from "./modules/finance/payout-account.service"
import { PayoutRequestService } from "./modules/finance/payout-request.service"
import { PAYOUT_PROVIDER, PayoutExecutionService } from "./modules/finance/payout-execution.service"
import { PaymentProviderRouter } from "./modules/finance/payment-provider-router.service"
import { ProviderReferenceService } from "./modules/finance/provider-reference.service"
import { WalletService } from "./modules/finance/wallet.service"
import { TaxonomyAdminService } from "./modules/platform/taxonomy.service"
import { ServicesListingService } from "./modules/services"
import { ServicesPortfolioService } from "./modules/services"
import { MessagingService, NotificationsService } from "./modules/messaging"
import { ServicesJobsService } from "./modules/services"
import { ServicesApplicationsService } from "./modules/services"
import { ServicesEngagementsService } from "./modules/services"
import { ServicesMilestonesService } from "./modules/services"
import { ServicesEvidenceService } from "./modules/services"
import { ServicesReviewsService } from "./modules/services"
import { ServicesAppointmentsService } from "./modules/services"
import { ServicesEscrowService } from "./modules/services"
import { ServicesFeesService } from "./modules/services"
import { ServicesDisputesService } from "./modules/services"
import {
  MARKET_DISTANCE_PROVIDER,
  MarketCartService,
  MarketCatalogueService,
  MarketCheckoutService,
  FeeConfigService,
  GeoMarketDistanceProvider,
  MarketInvoicesService,
  MarketMediaService,
  MarketOrdersService,
  MarketProductsService,
  MarketAnalyticsService,
  MarketRatingsService,
  MarketSellerOrdersService,
  MarketStoresService,
} from "./modules/market"
import { ErrandsLifecycleService, ErrandsRatingsService, ErrandsService } from "./modules/errands"
import {
  LogisticsAssignmentService,
  LogisticsDeliveryEvidenceService,
  LogisticsDeliveryService,
  LogisticsDispatchService,
  LogisticsProviderService,
  LogisticsRequestPoolService,
  LogisticsRiderPerformanceService,
  LogisticsTrackingStreamService,
  TRACKING_STREAM_DEFAULTS,
  TRACKING_STREAM_NOTIFIER,
  TRACKING_STREAM_OPTIONS,
} from "./modules/logistics"
import { PaymentProviderSettingsService } from "./modules/platform/payment-provider-settings.service"
import { ModuleRegistryService } from "./modules/platform/module-registry.service"
import { GEO_PROVIDER, GeoService } from "./modules/platform"
import type { GeoProvider } from "./modules/platform"

@Module({})
export class AppModule {
  static register(config: ApiConfig): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        HealthController,
        IdentityController,
        SessionController,
        ActivityController,
        HubModulesController,
        AuditController,
        EngineeringController,
        SecurityController,
        ControlAuthorityController,
        UsersController,
        StaffController,
        StaffInviteController,
        RolesController,
        DenialsController,
        AccountGovernanceController,
        ApprovalsController,
        PartnersController,
        PartnerController,
        CasesController,
        EvidenceController,
        VerificationController,
        TaxonomyController,
        ServicesListingController,
        ServicesPortfolioController,
        MessagingController,
        NotificationsController,
        ServicesJobsController,
        ServicesApplicationsController,
        ServicesEngagementsController,
        ServicesMilestonesController,
        ServicesReviewsController,
        ServicesAppointmentsController,
        ServicesEscrowController,
        ServicesEarningsController,
        ServicesDisputesController,
        CommerceDisputesController,
        CommerceRatingsController,
        MarketAnalyticsController,
        LogisticsPerformanceController,
        MarketStoresController,
        MarketProductsController,
        MarketCatalogueController,
        MarketCartController,
        MarketOrdersController,
        MarketSellerOrdersController,
        MarketInvoicesController,
        ErrandsController,
        ErrandsLifecycleController,
        LogisticsProviderController,
        LogisticsPoolController,
        LogisticsDispatchController,
        LogisticsAssignmentsController,
        LogisticsDeliveryController,
        LogisticsTrackingStreamController,
        GrantsController,
        WalletController,
        VerificationLaneController,
        KycController,
        PaymentsController,
        PaystackWebhookController,
        ReconciliationController,
        FinanceTraceController,
        FinanceFeeConfigurationController,
        FinanceSplitRefundsController,
        MarketEarningsController,
        LogisticsEarningsController,
      ],
      providers: [
        { provide: API_CONFIG, useValue: config },
        {
          provide: APP_GUARD,
          useFactory: (apiConfig: ApiConfig) => new AudienceGuard(new Reflector(), apiConfig),
          inject: [API_CONFIG],
        },
        { provide: APP_FILTER, useClass: ApiErrorFilter },
        {
          provide: LOGGER,
          useFactory: (apiConfig: ApiConfig) =>
            createLogger({
              service: "hivorr-api",
              environment: apiConfig.environment,
              level: apiConfig.logLevel,
            }),
          inject: [API_CONFIG],
        },
        {
          provide: ERROR_TRACKER,
          useFactory: (apiConfig: ApiConfig) =>
            createErrorTracker({
              dsn: apiConfig.sentryDsn,
              environment: apiConfig.environment,
              release: apiConfig.releaseDigest ?? apiConfig.releaseSha,
            }),
          inject: [API_CONFIG],
        },
        {
          provide: EMAIL_ADAPTER,
          useFactory: (apiConfig: ApiConfig) =>
            createEmailAdapter(apiConfig.mail, apiConfig.environment),
          inject: [API_CONFIG],
        },
        {
          provide: SMS_ADAPTER,
          useFactory: () => new UnconfiguredSmsAdapter(),
        },
        {
          provide: AI_PROVIDER,
          useClass: UnconfiguredAiProvider,
        },
        {
          provide: OBJECT_STORAGE,
          useFactory: (apiConfig: ApiConfig): ObjectStorage => {
            const storage = apiConfig.storage
            if (
              !storage.endpoint ||
              !storage.bucket ||
              !storage.accessKeyId ||
              !storage.secretAccessKey
            ) {
              return new UnconfiguredObjectStorage()
            }
            return new R2ObjectStorage({
              endpoint: storage.endpoint,
              bucket: storage.bucket,
              publicBucket: storage.publicBucket,
              publicMediaBaseUrl: storage.publicMediaBaseUrl,
              accessKeyId: storage.accessKeyId,
              secretAccessKey: storage.secretAccessKey,
              requestTimeoutMs: apiConfig.vfd.requestTimeoutMs,
            })
          },
          inject: [API_CONFIG],
        },
        {
          provide: VFD_AUTH,
          useFactory: (apiConfig: ApiConfig) => new VfdAuthClient(apiConfig.vfd),
          inject: [API_CONFIG],
        },
        {
          provide: VFD_ACCOUNT_NAME,
          useFactory: (apiConfig: ApiConfig, auth: VfdAuthClient) =>
            new VfdAccountNameClient(auth, {
              requestTimeoutMs: apiConfig.vfd.requestTimeoutMs,
              maxRetries: apiConfig.vfd.maxRetries,
              retryBaseMs: apiConfig.vfd.retryBaseMs,
            }),
          inject: [API_CONFIG, VFD_AUTH],
        },
        {
          provide: PAYOUT_ACCOUNT_NAME_RESOLVER,
          useExisting: VFD_ACCOUNT_NAME,
        },
        {
          provide: PAYOUT_PROVIDER,
          useFactory: (settings: PaymentProviderSettingsService, apiConfig: ApiConfig) =>
            new PaymentProviderRouter(settings, apiConfig),
          inject: [PaymentProviderSettingsService, API_CONFIG],
        },
        {
          provide: VFD_PAYOUTS,
          useFactory: (
            apiConfig: ApiConfig,
            auth: VfdAuthClient,
            accountNames: VfdAccountNameClient,
          ) =>
            new VfdPayoutClient(auth, accountNames, {
              requestTimeoutMs: apiConfig.vfd.requestTimeoutMs,
              maxRetries: apiConfig.vfd.maxRetries,
              retryBaseMs: apiConfig.vfd.retryBaseMs,
              sourceAccountNumber: apiConfig.vfd.sourceAccount,
              signer: new VfdSha512TransferSigner(),
            }),
          inject: [API_CONFIG, VFD_AUTH, VFD_ACCOUNT_NAME],
        },
        {
          provide: GEO_PROVIDER,
          useFactory: (apiConfig: ApiConfig, logger: Logger): GeoProvider => {
            if (apiConfig.environment === "test") {
              return new DeterministicGeoProvider()
            }
            return new MapboxGeoProvider(
              {
                baseUrl: apiConfig.mapbox.baseUrl,
                accessToken: apiConfig.mapbox.accessToken,
                requestTimeoutMs: apiConfig.mapbox.requestTimeoutMs,
                maxRetries: apiConfig.mapbox.maxRetries,
              },
              { logger },
            )
          },
          inject: [API_CONFIG, LOGGER],
        },
        GeoService,
        DatabaseService,
        IdentityService,
        ProfileService,
        VerificationLaneService,
        VerificationEvidenceService,
        GrantsService,
        StaffService,
        RolesService,
        DenialsService,
        AccountGovernanceService,
        ApprovalsService,
        EngineeringService,
        SecurityService,
        PartnersService,
        PartnerPortalService,
        CasesService,
        EvidenceService,
        VerificationService,
        DisputeService,
        CommerceDisputeAdminService,
        CommerceDisputeService,
        TaxonomyAdminService,
        ServicesListingService,
        ServicesPortfolioService,
        MessagingService,
        NotificationsService,
        ServicesJobsService,
        ServicesApplicationsService,
        ServicesEngagementsService,
        ServicesMilestonesService,
        ServicesEvidenceService,
        ServicesReviewsService,
        ServicesAppointmentsService,
        ServicesEscrowService,
        ServicesFeesService,
        ServicesDisputesService,
        MarketStoresService,
        MarketProductsService,
        MarketMediaService,
        MarketCatalogueService,
        MarketCartService,
        {
          provide: MARKET_DISTANCE_PROVIDER,
          useFactory: (geo: GeoService) => new GeoMarketDistanceProvider(geo),
          inject: [GeoService],
        },
        MarketCheckoutService,
        FeeConfigService,
        MarketOrdersService,
        MarketSellerOrdersService,
        MarketInvoicesService,
        MarketRatingsService,
        MarketAnalyticsService,
        ErrandsService,
        ErrandsLifecycleService,
        ErrandsRatingsService,
        LogisticsRiderPerformanceService,
        LogisticsProviderService,
        LogisticsRequestPoolService,
        LogisticsDispatchService,
        LogisticsAssignmentService,
        LogisticsDeliveryService,
        LogisticsDeliveryEvidenceService,
        LogisticsTrackingStreamService,
        { provide: TRACKING_STREAM_OPTIONS, useValue: TRACKING_STREAM_DEFAULTS },
        { provide: TRACKING_STREAM_NOTIFIER, useExisting: LogisticsTrackingStreamService },
        PaymentProviderSettingsService,
        ModuleRegistryService,
        LedgerService,
        WalletService,
        EscrowService,
        SplitSettlementService,
        CancellationRefundService,
        FinanceEarningsService,
        DepositEligibilityService,
        CollectionAccountService,
        DepositPostingService,
        ProviderReferenceService,
        FinanceLimitService,
        PayoutAccountService,
        PayoutRequestService,
        PayoutExecutionService,
      ],
    }
  }
}
