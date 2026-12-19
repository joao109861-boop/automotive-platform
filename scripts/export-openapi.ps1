$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

uv run --directory apps/api python ..\..\scripts\export_openapi.py
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

pnpm openapi:generate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

pnpm --filter @automotive-platform/api-client typecheck
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[openapi] Contrato OpenAPI e cliente TypeScript atualizados com sucesso." -ForegroundColor Green
