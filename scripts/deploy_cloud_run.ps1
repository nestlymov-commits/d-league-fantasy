param(
    [string]$ProjectId = $env:GOOGLE_CLOUD_PROJECT,
    [string]$Region = "asia-southeast1",
    [string]$ServiceName = "dleague-api",
    [string]$ImpersonateServiceAccount = "",
    [switch]$SkipPull
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

if (-not $ProjectId) {
    $ProjectId = $env:GCP_PROJECT_ID
}
if (-not $ProjectId) {
    $FirebaseRcPath = Join-Path $RepoRoot ".firebaserc"
    if (Test-Path $FirebaseRcPath) {
        $FirebaseRc = Get-Content $FirebaseRcPath -Raw | ConvertFrom-Json
        $ProjectId = $FirebaseRc.projects.default
    }
}
if (-not $ProjectId) {
    throw "Missing GCP Project ID. Pass -ProjectId <ID>, set GOOGLE_CLOUD_PROJECT / GCP_PROJECT_ID, or configure local .firebaserc."
}

if (-not $SkipPull) {
    Write-Host "[1/5] Syncing latest main branch..." -ForegroundColor Cyan
    git pull --rebase --autostash origin main
    if ($LASTEXITCODE -ne 0) { throw "git pull failed" }
}

Write-Host "[2/5] Syncing docs/ -> api/public/..." -ForegroundColor Cyan
python scripts/sync_api_public.py
if ($LASTEXITCODE -ne 0) { throw "sync_api_public.py failed" }

$NodeExe = @("node", "$env:LOCALAPPDATA\Programs\nodejs\node.exe", "C:\Program Files\nodejs\node.exe") |
    Where-Object { Get-Command $_ -ErrorAction SilentlyContinue } |
    Select-Object -First 1
$NpmExe = @("npm", "$env:LOCALAPPDATA\Programs\nodejs\npm.cmd", "C:\Program Files\nodejs\npm.cmd") |
    Where-Object { Get-Command $_ -ErrorAction SilentlyContinue } |
    Select-Object -First 1

if (-not $NodeExe -or -not $NpmExe) {
    throw "Node.js / npm not found. Install Node.js v22+ first."
}

Write-Host "[3/5] Installing production npm dependencies & checking syntax..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot "api")
try {
    & $NpmExe install --omit=dev --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
    & $NodeExe --check server.js
    if ($LASTEXITCODE -ne 0) { throw "node --check server.js failed" }
    & $NodeExe --check yahooParser.js
    if ($LASTEXITCODE -ne 0) { throw "node --check yahooParser.js failed" }
} finally {
    Pop-Location
}

$GcloudExe = @("gcloud", "$env:LOCALAPPDATA\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd", "C:\Program Files (x86)\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd") |
    Where-Object { Get-Command $_ -ErrorAction SilentlyContinue } |
    Select-Object -First 1
if (-not $GcloudExe) {
    throw "gcloud CLI not found. Install Google Cloud SDK first."
}

Write-Host "[4/5] Deploying $ServiceName to Cloud Run ($Region, project: $ProjectId)..." -ForegroundColor Cyan
$env:CLOUDSDK_CORE_INTERACTIVE_UX_STYLE = "OFF"
$env:CLOUDSDK_METRICS_REQUEST_ATTRIBUTION = "agent-skills/1.0 (skill:gcloud)"

$deployArgs = @(
    "alpha", "run", "deploy", $ServiceName,
    "--project=$ProjectId",
    "--source", "api",
    "--no-build",
    "--base-image=nodejs22",
    "--run-upload",
    "--region=$Region",
    "--allow-unauthenticated",
    "--max=1",
    "--no-cpu-boost",
    "--quiet"
)
if ($ImpersonateServiceAccount) {
    $deployArgs += "--impersonate-service-account=$ImpersonateServiceAccount"
}

& $GcloudExe @deployArgs
if ($LASTEXITCODE -ne 0) { throw "gcloud alpha run deploy failed" }

Write-Host "[5/5] Verifying service health..." -ForegroundColor Cyan
$svcUrl = (& $GcloudExe run services describe $ServiceName --project=$ProjectId --region=$Region --format="value(status.url)" --quiet).Trim()
Write-Host "Service URL: $svcUrl" -ForegroundColor Green
if ($svcUrl) {
    $health = Invoke-RestMethod -Uri "$svcUrl/health" -TimeoutSec 20
    Write-Host ("Health check OK: " + ($health | ConvertTo-Json -Compress)) -ForegroundColor Green
}
