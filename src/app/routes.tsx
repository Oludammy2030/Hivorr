import { lazy, Suspense, type ComponentType, type ReactNode } from "react"
import { BrowserRouter, Navigate, Route, Routes } from "react-router"

import { NotFound } from "./not-found"
import {
  CLIENT_ROUTES,
  ERRAND_ROUTES,
  LOGISTICS_ROUTES,
  MARKET_ROUTES,
  PROFESSIONAL_ROUTES,
  SELLER_ROUTES,
  SLICE_ROUTES,
  type ClientRouteId,
  type ErrandRouteId,
  type LogisticsRouteId,
  type MarketRouteId,
  type ProfessionalRouteId,
  type SellerRouteId,
  type SliceRouteId,
} from "./route-manifest"

import { SessionBootstrap } from "../features/identity"

function lazyNamed<M extends object, K extends keyof M>(loader: () => Promise<M>, name: K) {
  return lazy(async () => {
    const module = await loader()
    const component = module[name]
    if (typeof component !== "function") throw new Error(`Route screen ${String(name)} is missing`)
    return { default: component as unknown as ComponentType }
  })
}

const WalletScreen = lazyNamed(() => import("../features/finance"), "WalletScreen")
const ForgotPasswordScreen = lazyNamed(() => import("../features/identity"), "ForgotPasswordScreen")
const RegisterScreen = lazyNamed(() => import("../features/identity"), "RegisterScreen")
const ResetPasswordScreen = lazyNamed(() => import("../features/identity"), "ResetPasswordScreen")
const SignInScreen = lazyNamed(() => import("../features/identity"), "SignInScreen")
const VerifyEmailScreen = lazyNamed(() => import("../features/identity"), "VerifyEmailScreen")
const ActivitySwitcher = lazyNamed(() => import("../features/profile"), "ActivitySwitcher")
const VerificationScreen = lazyNamed(() => import("../features/profile"), "VerificationScreen")
const ClientApplicationsScreen = lazyNamed(
  () => import("../features/services"),
  "ClientApplicationsScreen",
)
const ClientContractsScreen = lazyNamed(
  () => import("../features/services"),
  "ClientContractsScreen",
)
const ClientDashboardScreen = lazyNamed(
  () => import("../features/services"),
  "ClientDashboardScreen",
)
const ClientDiscoverScreen = lazyNamed(() => import("../features/services"), "ClientDiscoverScreen")
const ClientJobsScreen = lazyNamed(() => import("../features/services"), "ClientJobsScreen")
const ClientMessagesScreen = lazyNamed(() => import("../features/services"), "ClientMessagesScreen")
const ClientPaymentsScreen = lazyNamed(() => import("../features/services"), "ClientPaymentsScreen")
const ClientPostJobScreen = lazyNamed(() => import("../features/services"), "ClientPostJobScreen")
const ClientProfileScreen = lazyNamed(() => import("../features/services"), "ClientProfileScreen")
const ProAnalysisScreen = lazyNamed(() => import("../features/services"), "ProAnalysisScreen")
const ProDashboardScreen = lazyNamed(() => import("../features/services"), "ProDashboardScreen")
const ProDiscoverScreen = lazyNamed(() => import("../features/services"), "ProDiscoverScreen")
const ProEarningsScreen = lazyNamed(() => import("../features/services"), "ProEarningsScreen")
const ProJobsScreen = lazyNamed(() => import("../features/services"), "ProJobsScreen")
const ProMessagesScreen = lazyNamed(() => import("../features/services"), "ProMessagesScreen")
const ProProfileScreen = lazyNamed(() => import("../features/services"), "ProProfileScreen")
const ProfessionalContractsScreen = lazyNamed(
  () => import("../features/services"),
  "ProfessionalContractsScreen",
)
const MarketBrowseScreen = lazyNamed(() => import("../features/market"), "MarketBrowseScreen")
const MarketCartScreen = lazyNamed(() => import("../features/market"), "MarketCartScreen")
const MarketCheckoutScreen = lazyNamed(() => import("../features/market"), "MarketCheckoutScreen")
const MarketHomeScreen = lazyNamed(() => import("../features/market"), "MarketHomeScreen")
const MarketOrderConfirmationScreen = lazyNamed(
  () => import("../features/market"),
  "MarketOrderConfirmationScreen",
)
const MarketOrderDetailScreen = lazyNamed(
  () => import("../features/market"),
  "MarketOrderDetailScreen",
)
const MarketOrdersScreen = lazyNamed(() => import("../features/market"), "MarketOrdersScreen")
const MarketPaymentsScreen = lazyNamed(() => import("../features/market"), "MarketPaymentsScreen")
const MarketProductScreen = lazyNamed(() => import("../features/market"), "MarketProductScreen")
const MarketProfileScreen = lazyNamed(() => import("../features/market"), "MarketProfileScreen")
const MarketSavedScreen = lazyNamed(() => import("../features/market"), "MarketSavedScreen")
const ErrandCreateScreen = lazyNamed(() => import("../features/errands"), "ErrandCreateScreen")
const ErrandHistoryScreen = lazyNamed(() => import("../features/errands"), "ErrandHistoryScreen")
const ErrandHomeScreen = lazyNamed(() => import("../features/errands"), "ErrandHomeScreen")
const ErrandPaymentsScreen = lazyNamed(() => import("../features/errands"), "ErrandPaymentsScreen")
const ErrandProfileScreen = lazyNamed(() => import("../features/errands"), "ErrandProfileScreen")
const ErrandReviewScreen = lazyNamed(() => import("../features/errands"), "ErrandReviewScreen")
const ErrandTrackingDetailScreen = lazyNamed(
  () => import("../features/errands"),
  "ErrandTrackingDetailScreen",
)
const ErrandTrackingScreen = lazyNamed(() => import("../features/errands"), "ErrandTrackingScreen")
const SellerAddProductScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerAddProductScreen",
)
const SellerAnalyticsScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerAnalyticsScreen",
)
const SellerEarningsScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerEarningsScreen",
)
const SellerInventoryScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerInventoryScreen",
)
const SellerInvoicesScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerInvoicesScreen",
)
const SellerOrdersScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerOrdersScreen",
)
const SellerOverviewScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerOverviewScreen",
)
const SellerProductsScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerProductsScreen",
)
const SellerProfileScreen = lazyNamed(
  () => import("../features/market/seller"),
  "SellerProfileScreen",
)
const LogisticsActiveScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsActiveScreen",
)
const LogisticsAnalysisScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsAnalysisScreen",
)
const LogisticsDeliveryDetailScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsDeliveryDetailScreen",
)
const LogisticsEarningsScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsEarningsScreen",
)
const LogisticsHistoryScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsHistoryScreen",
)
const LogisticsOverviewScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsOverviewScreen",
)
const LogisticsProfileScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsProfileScreen",
)
const LogisticsProviderDetailsScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsProviderDetailsScreen",
)
const LogisticsRequestsScreen = lazyNamed(
  () => import("../features/logistics"),
  "LogisticsRequestsScreen",
)

export type SliceScreens = Readonly<
  Partial<
    Record<
      | SliceRouteId
      | ClientRouteId
      | ProfessionalRouteId
      | MarketRouteId
      | ErrandRouteId
      | SellerRouteId
      | LogisticsRouteId,
      ReactNode
    >
  >
>

/**
 * The reachable route table: the EP-01 slice plus the Client (Hire),
 * Professional (Offer services), Local Market (Buy), Errand requester,
 * Seller (Sell) and Logistics provider (including the delivery-detail history
 * route) screens registered in EP-03-050/051, EP-04-050, EP-04-052, EP-04-051
 * and EP-04-053/054. A route without a screen is deliberately not registered,
 * so it resolves to the 404 instead of rendering a blank page. Every other
 * approved route family is absent and therefore unreachable until its own
 * phase.
 */
export function SliceRoutes({ screens }: { readonly screens: SliceScreens }) {
  return (
    <Suspense
      fallback={
        <main
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            background: "var(--background)",
          }}
        >
          <p role="status" style={{ color: "var(--muted-foreground)" }}>
            Loading…
          </p>
        </main>
      }
    >
      <Routes>
        {SLICE_ROUTES.map((route) => {
          const screen = screens[route.id as SliceRouteId]
          return screen ? <Route key={route.id} path={route.path} element={screen} /> : null
        })}
        {CLIENT_ROUTES.map((route) => {
          const screen = screens[route.id]
          return screen ? <Route key={route.id} path={route.path} element={screen} /> : null
        })}
        {PROFESSIONAL_ROUTES.map((route) => {
          const screen = screens[route.id]
          return screen ? <Route key={route.id} path={route.path} element={screen} /> : null
        })}
        {MARKET_ROUTES.map((route) => {
          const screen = screens[route.id]
          return screen ? <Route key={route.id} path={route.path} element={screen} /> : null
        })}
        {ERRAND_ROUTES.map((route) => {
          const screen = screens[route.id]
          return screen ? <Route key={route.id} path={route.path} element={screen} /> : null
        })}
        {SELLER_ROUTES.map((route) => {
          const screen = screens[route.id]
          return screen ? <Route key={route.id} path={route.path} element={screen} /> : null
        })}
        {LOGISTICS_ROUTES.map((route) => {
          const screen = screens[route.id]
          return screen ? <Route key={route.id} path={route.path} element={screen} /> : null
        })}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}

export function SliceBrowserRouter({ screens }: { readonly screens: SliceScreens }) {
  return (
    <BrowserRouter>
      <SliceRoutes screens={screens} />
    </BrowserRouter>
  )
}

/**
 * The main application's route table (ARCHITECTURE.md §8.6, §14.1).
 *
 * This module maps each reachable route id to the screen exported by its
 * owning feature module. A route without a screen resolves to the 404 instead
 * of rendering a blank page.
 */
export const APP_SCREENS: SliceScreens = {
  home: <SessionBootstrap />,
  login: <SignInScreen />,
  signup: <RegisterScreen />,
  onboarding: <Navigate to="/login" replace />,
  "forgot-password": <ForgotPasswordScreen />,
  "reset-password": <ResetPasswordScreen />,
  "verify-email": <VerifyEmailScreen />,
  activities: <ActivitySwitcher />,
  verification: <VerificationScreen />,
  wallet: <WalletScreen />,
  "client-dashboard": <ClientDashboardScreen />,
  "client-discover": <ClientDiscoverScreen />,
  "client-post-job": <ClientPostJobScreen />,
  "client-jobs": <ClientJobsScreen />,
  "client-applications": <ClientApplicationsScreen />,
  "client-messages": <ClientMessagesScreen />,
  "client-payments": <ClientPaymentsScreen />,
  "client-profile": <ClientProfileScreen />,
  "client-contracts": <ClientContractsScreen />,
  "pro-dashboard": <ProDashboardScreen />,
  "pro-discover": <ProDiscoverScreen />,
  "pro-jobs": <ProJobsScreen />,
  "pro-messages": <ProMessagesScreen />,
  "pro-earnings": <ProEarningsScreen />,
  "pro-analysis": <ProAnalysisScreen />,
  "pro-profile": <ProProfileScreen />,
  "pro-contracts": <ProfessionalContractsScreen />,
  "market-home": <MarketHomeScreen />,
  "market-browse": <MarketBrowseScreen />,
  "market-saved": <MarketSavedScreen />,
  "market-product": <MarketProductScreen />,
  "market-cart": <MarketCartScreen />,
  "market-checkout": <MarketCheckoutScreen />,
  "market-order-confirmation": <MarketOrderConfirmationScreen />,
  "market-orders": <MarketOrdersScreen />,
  "market-order-detail": <MarketOrderDetailScreen />,
  "market-payments": <MarketPaymentsScreen />,
  "market-profile": <MarketProfileScreen />,
  "errand-home": <ErrandHomeScreen />,
  "errand-create": <ErrandCreateScreen />,
  "errand-review": <ErrandReviewScreen />,
  "errand-history": <ErrandHistoryScreen />,
  "errand-tracking": <ErrandTrackingScreen />,
  "errand-tracking-detail": <ErrandTrackingDetailScreen />,
  "errand-payments": <ErrandPaymentsScreen />,
  "errand-profile": <ErrandProfileScreen />,
  "seller-home": <SellerOverviewScreen />,
  "seller-products": <SellerProductsScreen />,
  "seller-listing": <SellerAddProductScreen />,
  "seller-orders": <SellerOrdersScreen />,
  "seller-inventory": <SellerInventoryScreen />,
  "seller-invoices": <SellerInvoicesScreen />,
  "seller-analytics": <SellerAnalyticsScreen />,
  "seller-earnings": <SellerEarningsScreen />,
  "seller-profile": <SellerProfileScreen />,
  "logistics-home": <LogisticsOverviewScreen />,
  "logistics-requests": <LogisticsRequestsScreen />,
  "logistics-active": <LogisticsActiveScreen />,
  "logistics-history": <LogisticsHistoryScreen />,
  "logistics-earnings": <LogisticsEarningsScreen />,
  "logistics-analysis": <LogisticsAnalysisScreen />,
  "logistics-profile": <LogisticsProfileScreen />,
  "logistics-provider": <LogisticsProviderDetailsScreen />,
  "logistics-delivery-detail": <LogisticsDeliveryDetailScreen />,
}

export function AppRoutes() {
  return <SliceBrowserRouter screens={APP_SCREENS} />
}
