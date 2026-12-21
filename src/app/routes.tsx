import { Navigate } from "react-router"

import { SliceBrowserRouter, type SliceScreens } from "@hivorr/app-shell"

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

/**
 * The main application's route table (ARCHITECTURE.md §8.6, §14.1).
 *
 * `@hivorr/app-shell` owns the approved path vocabulary and route registration
 * mechanics; this module maps each reachable route id to the screen exported
 * by its owning feature module. A route without a screen resolves to the 404
 * instead of rendering a blank page.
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
