/**
 * Command run inside the private worker machine by flyctl ssh console to fetch
 * /health/queue (G4-009 EP-02-044 P-1/P-4).
 *
 * The command is executed through a POSIX shell on the remote side, so single
 * quotes wrap the JavaScript passed to `node -e` and double quotes are used
 * inside the JavaScript. Building it here (rather than hand-quoting in YAML)
 * keeps the probe syntactically valid and testable.
 */
export function buildWorkerHealthProbeCommand(url = "http://127.0.0.1:3001/health/queue") {
  const script = `fetch(${JSON.stringify(url)}).then(r=>r.text().then(t=>{console.log(t);process.exit(r.ok?0:1)})).catch(e=>{console.error(e.message);process.exit(1)})`
  const singleQuoted = script.replaceAll("'", "'\\''")
  return `node -e '${singleQuoted}'`
}

export const WORKER_HEALTH_PROBE_COMMAND = buildWorkerHealthProbeCommand()
