$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

Write-Host "=== 1/8 ESLint ===" -ForegroundColor Cyan
pnpm lint
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 2/8 Ruff (Python API + Worker) ===" -ForegroundColor Cyan
uv run --directory apps/api ruff check .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
uv run --directory services/media-worker-python ruff check .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 3/8 TypeScript Typecheck ===" -ForegroundColor Cyan
pnpm typecheck
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 4/8 Vitest Unit ===" -ForegroundColor Cyan
pnpm test:unit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 5/8 Pytest (API + libSQL + JWKS + Worker) ===" -ForegroundColor Cyan
uv run --directory apps/api pytest -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
uv run --directory services/media-worker-python pytest -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 6/8 Drizzle Migrate + Seed + Contract + Integration ===" -ForegroundColor Cyan
pnpm db:migrate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm db:seed:catalog
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm test:contract
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm test:integration
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 7/8 Next.js Build ===" -ForegroundColor Cyan
pnpm build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 8/8 Playwright E2E ===" -ForegroundColor Cyan
pnpm test:e2e
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== VERIFICACAO INTEGRAL CONCLUIDA COM SUCESSO ===" -ForegroundColor Green
