# CHANGELOG

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

## [0.1.0] — 2026-12-11 — Etapa 01: Fundação Tecnológica

### Adicionado
- Estrutura de monorepo `automotive-platform` com `pnpm` workspaces e `uv` (Python 3.12).
- Preservação dos três documentos normativos originais na raiz e cópia fiel em `docs/implementation/`.
- Pacotes compartilhados: `@automotive-platform/design-tokens`, `@automotive-platform/types`, `@automotive-platform/validation`, `@automotive-platform/translations` (`pt-BR` e `es-PY`), `@automotive-platform/database`, `@automotive-platform/authentication` e `@automotive-platform/api-client`.
- Migrations únicas via `drizzle-kit` (`0000_hot_boomer.sql`) cobrindo tabelas Better Auth (`user`, `session`, `account`, `verification`, `jwks`) e tabelas da prova técnica (`foundation_probe_batches`, `foundation_probe_records`).
- Backend `FastAPI` (`apps/api`) com `libsql==0.1.11`, `PRAGMA foreign_keys = ON`, WAL local, retry curto para locks transitórios, logs JSON sanitizados com `X-Correlation-ID`, verificação JWT/JWKS (`EdDSA`/`RS256`/`ES256`) e contrato OpenAPI canônico.
- Frontend `Next.js 16.5.1` (`apps/web`) com Tailwind CSS v4, `next-intl` (`pt-BR` ↔ `es-PY` via `/api/locale`), Better Auth `/api/auth/[...all]` (expondo `/api/auth/jwks`), `/api/health`, manifesto PWA base e configurações Vercel (`apps/web/vercel.json`, `apps/api/vercel.json`).
- Scaffolds leves para `apps/mobile`, `services/media-worker-python`, `services/media-worker-node` e `services/background-jobs`.
- Suíte automatizada completa: Vitest (`unit`, `contract`, `integration`), Pytest, Playwright E2E (desktop `1440x900` e mobile `390x844` com screenshots em `docs/evidence/etapa-01/`) e CI em `.github/workflows/ci.yml`.
- Documentação persistente (`AGENTS.md`, `README.md`, `PROJECT_STATUS.md`, `DECISIONS.md`, `docs/*`) e scripts PowerShell em `scripts/`.
