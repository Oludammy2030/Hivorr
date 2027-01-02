#!/usr/bin/env node
// Print the remote /health/queue probe command for flyctl ssh console.
// Used by the production/staging deploy and production worker monitor
// workflows (G4-009 EP-02-044 P-1/P-4).
import { buildWorkerHealthProbeCommand } from "./lib/worker-health-probe.mjs"

console.log(buildWorkerHealthProbeCommand())
