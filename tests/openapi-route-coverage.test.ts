import { describe, expect, it } from "vitest"

import { HealthController } from "../server/src/api/health.controller"
import { GrantsController } from "../server/src/modules/identity/grants/grants.controller"
import { IdentityController } from "../server/src/modules/identity/identity.controller"
import { SessionController } from "../server/src/api/session.controller"
import { ActivityController } from "../server/src/api/activity.controller"
import { HubModulesController } from "../server/src/api/hub-modules.controller"
import { AuditController } from "../server/src/api/audit.controller"
import { EngineeringController } from "../server/src/api/engineering.controller"
import { SecurityController } from "../server/src/api/security.controller"
import { ControlAuthorityController } from "../server/src/api/control-authority.controller"
import { UsersController } from "../server/src/api/users.controller"
import { StaffController } from "../server/src/api/staff.controller"
import { StaffInviteController } from "../server/src/api/staff-invite.controller"
import { RolesController } from "../server/src/api/roles.controller"
import { DenialsController } from "../server/src/api/denials.controller"
import { AccountGovernanceController } from "../server/src/api/account-governance.controller"
import { ApprovalsController } from "../server/src/api/approvals.controller"
import { PartnersController } from "../server/src/api/partners.controller"
import { PartnerController } from "../server/src/api/partner.controller"
import { CasesController } from "../server/src/api/cases.controller"
import { EvidenceController } from "../server/src/api/evidence.controller"
import { VerificationController } from "../server/src/api/verification.controller"
import { VerificationLaneController } from "../server/src/api/verification-lane.controller"
import { TaxonomyController } from "../server/src/api/taxonomy.controller"
import { WalletController } from "../server/src/api/wallet.controller"
import { KycController } from "../server/src/api/kyc.controller"
import { PaymentsController } from "../server/src/api/payments.controller"
import { PaystackWebhookController } from "../server/src/api/paystack-webhook.controller"
import { ReconciliationController } from "../server/src/api/reconciliation.controller"
import { FinanceTraceController } from "../server/src/api/finance-trace.controller"
import { FinanceFeeConfigurationController } from "../server/src/api/finance-fee-configuration.controller"
import { FinanceSplitRefundsController } from "../server/src/api/finance-split-refunds.controller"
import { ServicesListingController } from "../server/src/api/services-listing.controller"
import { ServicesPortfolioController } from "../server/src/api/services-portfolio.controller"
import { MessagingController } from "../server/src/api/messaging.controller"
import { NotificationsController } from "../server/src/api/notifications.controller"
import { ServicesJobsController } from "../server/src/api/services-jobs.controller"
import { ServicesApplicationsController } from "../server/src/api/services-applications.controller"
import { ServicesEngagementsController } from "../server/src/api/services-engagements.controller"
import { ServicesMilestonesController } from "../server/src/api/services-milestones.controller"
import { ServicesReviewsController } from "../server/src/api/services-reviews.controller"
import { ServicesAppointmentsController } from "../server/src/api/services-appointments.controller"
import { ServicesEscrowController } from "../server/src/api/services-escrow.controller"
import { ServicesEarningsController } from "../server/src/api/services-earnings.controller"
import { ServicesDisputesController } from "../server/src/api/services-disputes.controller"
import { CommerceDisputesController } from "../server/src/api/commerce-disputes.controller"
import { CommerceRatingsController } from "../server/src/api/commerce-ratings.controller"
import { MarketAnalyticsController } from "../server/src/api/market-analytics.controller"
import { LogisticsPerformanceController } from "../server/src/api/logistics-performance.controller"
import { MarketStoresController } from "../server/src/api/market-stores.controller"
import { MarketProductsController } from "../server/src/api/market-products.controller"
import { MarketCatalogueController } from "../server/src/api/market-catalogue.controller"
import { MarketCartController } from "../server/src/api/market-cart.controller"
import { MarketOrdersController } from "../server/src/api/market-orders.controller"
import { MarketSellerOrdersController } from "../server/src/api/market-seller-orders.controller"
import { MarketInvoicesController } from "../server/src/api/market-invoices.controller"
import { MarketEarningsController } from "../server/src/api/market-earnings.controller"
import { LogisticsEarningsController } from "../server/src/api/logistics-earnings.controller"
import { ErrandsController } from "../server/src/api/errands.controller"
import { ErrandsLifecycleController } from "../server/src/api/errands-lifecycle.controller"
import { LogisticsProviderController } from "../server/src/api/logistics-provider.controller"
import { LogisticsPoolController } from "../server/src/api/logistics-pool.controller"
import { LogisticsDispatchController } from "../server/src/api/logistics-dispatch.controller"
import { LogisticsAssignmentsController } from "../server/src/api/logistics-assignments.controller"
import { LogisticsDeliveryController } from "../server/src/api/logistics-delivery.controller"
import { LogisticsTrackingStreamController } from "../server/src/api/logistics-tracking-stream.controller"
import { buildDocument } from "../server/src/openapi/build"
import { scanControllerRoutes } from "../server/src/openapi/scan"

/**
 * The contract and the controllers must describe the same surface. This test
 * imports the controllers, so it runs on Linux where the argon2 binding loads.
 */
describe("OpenAPI route coverage", () => {
  it("documents every controller route and nothing else", () => {
    const scanned = [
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
      VerificationLaneController,
      TaxonomyController,
      GrantsController,
      WalletController,
      KycController,
      PaymentsController,
      PaystackWebhookController,
      ReconciliationController,
      FinanceTraceController,
      FinanceFeeConfigurationController,
      FinanceSplitRefundsController,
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
      MarketEarningsController,
      ErrandsController,
      ErrandsLifecycleController,
      LogisticsProviderController,
      LogisticsPoolController,
      LogisticsDispatchController,
      LogisticsAssignmentsController,
      LogisticsDeliveryController,
      LogisticsTrackingStreamController,
      LogisticsEarningsController,
    ]
      .flatMap((controller) => scanControllerRoutes(controller))
      .map((route) => `${route.method} ${route.path}`)
      .sort()

    const document = buildDocument()
    const documented = Object.entries(document.paths)
      .flatMap(([operationPath, pathItem]) =>
        Object.keys(pathItem).map((method) => `${method} ${operationPath}`),
      )
      .sort()

    expect(documented).toEqual(scanned)
  })
})
