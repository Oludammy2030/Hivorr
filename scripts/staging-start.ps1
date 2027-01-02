$ErrorActionPreference = "Continue"

$fly = (Get-Command flyctl -ErrorAction SilentlyContinue).Source
if (-not $fly) {
  $fly = Join-Path $env:LOCALAPPDATA "Programs\flyctl\flyctl.exe"
}
if (-not (Test-Path $fly)) {
  Write-Error "flyctl was not found. Install it or open a terminal with it on PATH."
  exit 1
}

function Invoke-FlyScale([string]$app) {
  & $fly scale count 1 -a $app --yes 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Could not scale $app to one machine."
    exit 1
  }
}

Write-Host "Starting staging machines..." -ForegroundColor Cyan
Invoke-FlyScale "hivorr-staging-api"
Invoke-FlyScale "hivorr-staging-clamav"

# The scanner must be listening before the worker starts. clamd loads its signature
# database for a minute or two, and a machine that reports "started" can still have
# a dead daemon: on 3 December the 2 GB machine was OOM-killed during a reload and
# only the machine state survived. A worker resolves the engine once at boot, so a
# worker started against a closed port burns its attempt budget (50 claims in under
# a minute) and quarantines every upload for 24 hours.
Write-Host "Waiting for the scanner to listen on :3310..." -ForegroundColor Cyan
$ready = $false
for ($attempt = 1; $attempt -le 40; $attempt++) {
  $probe = & $fly ssh console -a hivorr-staging-clamav `
    -C "sh -c 'nc -z -w 3 127.0.0.1 3310 && echo OPEN || echo CLOSED'" 2>$null
  if ("$probe" -match "OPEN") {
    $ready = $true
    break
  }
  Start-Sleep -Seconds 15
}

if (-not $ready) {
  Write-Error @"
The scanner never opened :3310 after ten minutes.
Check the daemon: flyctl ssh console -a hivorr-staging-clamav -C "tail -n 20 /var/log/clamav/clamd.log"
If the log stops at "Reading databases", the machine ran out of memory; check its size.
"@
  exit 1
}

Write-Host "Scanner is listening." -ForegroundColor Green
Invoke-FlyScale "hivorr-staging-worker"

Write-Host "Waiting for the worker health endpoint (including webhook inbox)..." -ForegroundColor Cyan
$workerReady = $false
$workerHealthCommand = 'node -e "fetch(''http://127.0.0.1:3001/health/queue'').then(r=>r.text()).then(t=>{console.log(t);process.exit(r.ok?0:1)}).catch(e=>{console.error(e.message);process.exit(1)})"'
for ($attempt = 1; $attempt -le 30; $attempt++) {
  $workerProbe = & $fly ssh console -a hivorr-staging-worker -C $workerHealthCommand 2>$null
  if ("$workerProbe" -match '"status":"ok"' -and "$workerProbe" -match '"webhookInbox"') {
    $workerReady = $true
    break
  }
  Start-Sleep -Seconds 5
}
if (-not $workerReady) {
  Write-Error "The staging worker did not report healthy with webhookInbox. Check: flyctl logs -a hivorr-staging-worker"
  exit 1
}
Write-Host "Worker is up (webhook inbox health present)." -ForegroundColor Green

for ($attempt = 1; $attempt -le 30; $attempt++) {
  try {
    $response = Invoke-WebRequest -UseBasicParsing `
      https://hivorr-staging-api.fly.dev/v1/health/live -TimeoutSec 5
    if ($response.StatusCode -eq 200) {
      Write-Host "Staging is up." -ForegroundColor Green
      Write-Host "API: https://hivorr-staging-api.fly.dev"
      Write-Host "Scanner is listening and the worker health endpoint is ready."
      exit 0
    }
  } catch {
    Start-Sleep -Seconds 5
  }
}

Write-Error "Staging did not become healthy. Check: flyctl logs -a hivorr-staging-api"
exit 1
