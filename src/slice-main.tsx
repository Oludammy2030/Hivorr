import React from "react"
import ReactDOM from "react-dom/client"
import { Navigate } from "react-router"

import { AppProviders, SliceBrowserRouter } from "@hivorr/app-shell"

import {
  ForgotPasswordScreen,
  RegisterScreen,
  ResetPasswordScreen,
  SessionBootstrap,
  SignInScreen,
  VerifyEmailScreen,
  apiClient,
} from "./features/identity"
import { ActivitySwitcher } from "./features/profile"
import {
  ClientApplicationsScreen,
  ClientDashboardScreen,
  ClientDiscoverScreen,
  ClientJobsScreen,
  ClientMessagesScreen,
  ClientPaymentsScreen,
  ClientPostJobScreen,
  ClientProfileScreen,
} from "./features/hire"
import { ClientContractsScreen, ProfessionalContractsScreen } from "./features/contracts"
import {
  ProAnalysisScreen,
  ProDashboardScreen,
  ProDiscoverScreen,
  ProEarningsScreen,
  ProJobsScreen,
  ProMessagesScreen,
  ProProfileScreen,
} from "./features/pro"
import { VerificationScreen } from "./features/verification/screens"
import { WalletScreen } from "./features/wallet/screens"
import "./styles/index.css"

const screens = {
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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppProviders client={apiClient}>
      <SliceBrowserRouter screens={screens} />
    </AppProviders>
  </React.StrictMode>,
)
