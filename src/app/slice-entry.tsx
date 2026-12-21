import React from "react"
import ReactDOM from "react-dom/client"

import { apiClient } from "./client"
import { AppProviders } from "./providers"
import { AppRoutes } from "./routes"
import "../styles/index.css"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppProviders client={apiClient}>
      <AppRoutes />
    </AppProviders>
  </React.StrictMode>,
)
