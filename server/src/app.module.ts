import { type DynamicModule, Module } from "@nestjs/common"
import { APP_FILTER, APP_GUARD, Reflector } from "@nestjs/core"

import { ApiErrorFilter } from "./common/api-error.filter"
import { AudienceGuard } from "./common/audience"
import { ERROR_TRACKER } from "./common/error-tracker"
import { createErrorTracker } from "./common/sentry-error-tracker"
import { LOGGER, createLogger } from "./common/logger"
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
import { HealthController } from "./health/health.controller"
import {
  OBJECT_STORAGE,
  R2ObjectStorage,
  UnconfiguredObjectStorage,
  type ObjectStorage,
} from "./integrations/storage"
import { WalletController } from "./api/wallet.controller"
import { VerificationLaneController } from "./api/verification-lane.controller"
import { KycController } from "./api/kyc.controller"
import { PaymentsController } from "./api/payments.controller"
import { PaystackWebhookController } from "./api/paystack-webhook.controller"
import { ReconciliationController } from "./api/reconciliation.controller"
import { FinanceTraceController } from "./api/finance-trace.controller"
import { GrantsController } from "./modules/identity/grants/grants.controller"
import { GrantsService } from "./modules/identity/grants/grants.service"
import { IdentityController } from "./modules/identity/identity.controller"
import { IdentityService } from "./modules/identity/identity.service"
import { SessionController } from "./api/session.controller"
import { ActivityController } from "./api/activity.controller"
import { AuditController } from "./api/audit.controller"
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
import { StaffService } from "./modules/admin/staff.service"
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
import { ProfileService } from "./modules/profile/profile.service"
import { VerificationLaneService } from "./modules/profile/verification.service"
import { VerificationEvidenceService } from "./modules/profile/verification-evidence.service"
import { DepositEligibilityService } from "./modules/finance/deposit-eligibility.service"
import { CollectionAccountService } from "./modules/finance/collection-account.service"
import { DepositPostingService } from "./modules/finance/deposit-posting.service"
import { LedgerService } from "./modules/finance/ledger.service"
import { EscrowService } from "./modules/finance/escrow.service"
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
import { PaymentProviderSettingsService } from "./modules/platform/payment-provider-settings.service"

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
        AuditController,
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
        GrantsController,
        WalletController,
        VerificationLaneController,
        KycController,
        PaymentsController,
        PaystackWebhookController,
        ReconciliationController,
        FinanceTraceController,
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
          useFactory: (apiConfig: ApiConfig) => createEmailAdapter(apiConfig.mail),
          inject: [API_CONFIG],
        },
        {
          provide: SMS_ADAPTER,
          useFactory: () => new UnconfiguredSmsAdapter(),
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
        PartnersService,
        PartnerPortalService,
        CasesService,
        EvidenceService,
        VerificationService,
        DisputeService,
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
        PaymentProviderSettingsService,
        LedgerService,
        WalletService,
        EscrowService,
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
