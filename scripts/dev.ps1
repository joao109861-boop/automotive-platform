param(
  [switch]$SkipMigrate
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

if (-not (Test-Path ".env")) {
  Write-Host "[dev] Criando .env a partir de .env.example (apenas ambiente local)..." -ForegroundColor Yellow
  Copy-Item ".env.example" ".env"
}

if (-not $SkipMigrate) {
  Write-Host "[dev] Aplicando migrations Drizzle em file:./.local/dev.db..." -ForegroundColor Cyan
  pnpm db:migrate
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "[dev] Iniciando FastAPI (porta 8000) e Next.js (porta 3000) em janelas separadas..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$RepoRoot'; pnpm dev:api"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$RepoRoot'; pnpm dev:web"
