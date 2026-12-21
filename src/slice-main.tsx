import React from "react"
import ReactDOM from "react-dom/client"

import { AppProviders, apiClient } from "./app/providers"
import { AppRoutes } from "./app/routes"
import "./styles/index.css"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppProviders client={apiClient}>
      <AppRoutes />
    </AppProviders>
  </React.StrictMode>,
)
