import type { ReactNode } from "react"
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

import { WalletScreen } from "../features/finance"
import {
  ForgotPasswordScreen,
  RegisterScreen,
  ResetPasswordScreen,
  SessionBootstrap,
  SignInScreen,
  VerifyEmailScreen,
} from "../features/identity"
import { ActivitySwitcher, VerificationScreen } from "../features/profile"
import {
  ClientApplicationsScreen,
  ClientContractsScreen,
  ClientDashboardScreen,
  ClientDiscoverScreen,
  ClientJobsScreen,
  ClientMessagesScreen,
  ClientPaymentsScreen,
  ClientPostJobScreen,
  ClientProfileScreen,
  ProAnalysisScreen,
  ProDashboardScreen,
  ProDiscoverScreen,
  ProEarningsScreen,
  ProJobsScreen,
  ProMessagesScreen,
  ProProfileScreen,
  ProfessionalContractsScreen,
} from "../features/services"
import {
  MarketBrowseScreen,
  MarketCartScreen,
  MarketCheckoutScreen,
  MarketHomeScreen,
  MarketOrderConfirmationScreen,
  MarketOrderDetailScreen,
  MarketOrdersScreen,
  MarketPaymentsScreen,
  MarketProductScreen,
  MarketProfileScreen,
  MarketSavedScreen,
} from "../features/market"
import {
  ErrandCreateScreen,
  ErrandHistoryScreen,
  ErrandHomeScreen,
  ErrandPaymentsScreen,
  ErrandProfileScreen,
  ErrandReviewScreen,
  ErrandTrackingDetailScreen,
  ErrandTrackingScreen,
} from "../features/errands"
import {
  SellerAddProductScreen,
  SellerAnalyticsScreen,
  SellerEarningsScreen,
  SellerInventoryScreen,
  SellerInvoicesScreen,
  SellerOrdersScreen,
  SellerOverviewScreen,
  SellerProductsScreen,
  SellerProfileScreen,
} from "../features/market/seller"
import {
  LogisticsActiveScreen,
  LogisticsAnalysisScreen,
  LogisticsDeliveryDetailScreen,
  LogisticsEarningsScreen,
  LogisticsHistoryScreen,
  LogisticsOverviewScreen,
  LogisticsProfileScreen,
  LogisticsProviderDetailsScreen,
  LogisticsRequestsScreen,
} from "../features/logistics"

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
