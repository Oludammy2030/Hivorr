import type { ReactNode } from "react"
import { BrowserRouter, Navigate, Route, Routes } from "react-router"

import { NotFound } from "./not-found"
import {
  CLIENT_ROUTES,
  PROFESSIONAL_ROUTES,
  SLICE_ROUTES,
  type ClientRouteId,
  type ProfessionalRouteId,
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

export type SliceScreens = Readonly<
  Partial<Record<SliceRouteId | ClientRouteId | ProfessionalRouteId, ReactNode>>
>

/**
 * The reachable route table: the EP-01 slice plus the Client (Hire) and
 * Professional (Offer services) screens registered in EP-03-050/051. A route
 * without a screen is deliberately not registered, so it resolves to the 404
 * instead of rendering a blank page. Every other approved route family is
 * absent and therefore unreachable until its own phase.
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
}

export function AppRoutes() {
  return <SliceBrowserRouter screens={APP_SCREENS} />
}
