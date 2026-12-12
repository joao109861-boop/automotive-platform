# API.md — Contrato REST `/api/v1` e OpenAPI

## 1. Convenções Gerais

- Prefixo canônico no FastAPI: `/api/v1`.
- Contrato canônico: `packages/api-client/openapi.json` exportado diretamente de `app.openapi()` via `scripts/export_openapi.py`.
- Cliente TypeScript gerado automaticamente em `packages/api-client/src/generated.ts` via `pnpm openapi:generate` (`openapi-typescript` + `openapi-fetch`).
- Todo request e response propaga `X-Correlation-ID`.
- Swagger (`/docs`) e ReDoc (`/redoc`) habilitados fora de `production` e desabilitados quando `APP_ENV=production`.

## 2. Endpoints da Etapa 01 (Fundação)

| Método e Rota | Autenticação | Finalidade |
|---|---|---|
| `GET /api/v1/health` | Pública | Status do serviço, modo do banco e flags operacionais (`aiPaidCallsEnabled=false`, etc.) |
| `GET /api/v1/health/db` | Pública | Verifica `PRAGMA foreign_keys = ON` e presença das tabelas migradas pelo Drizzle |
| `POST /api/v1/foundation/batches` | Pública (Etapa 01 local) | Cria lote de prova técnica (`BR`/`PY`) |
| `POST /api/v1/foundation/records` | Pública (Etapa 01 local) | Persiste registro monetário inteiro (`BRL`/`PYG`/`USD`) com validação FK (`422` se inválido) |
| `GET /api/v1/foundation/batches/{batch_id}` | Pública (Etapa 01 local) | Retorna lote e registros associados (`404` se inexistente) |
| `POST /api/v1/foundation/rollback-probe` | Pública (Etapa 01 local) | Executa inserção + `rollback()` e confirma 0 linhas persistidas |
| `GET /api/v1/auth/jwks-check` | Bearer JWT (JWKS) | Valida assinatura, `alg` permitido (`EdDSA`/`RS256`/`ES256`), `exp`, `iss`, `aud` e `sub` |

## 3. Endpoints Next.js (App Router)

- `GET /api/health`: diagnóstico agregado de Web, FastAPI, Drizzle/libSQL e Better Auth JWKS.
- `GET/POST /api/auth/[...all]`: handler oficial do Better Auth (inclui `GET /api/auth/jwks`).
- `POST /api/locale`: valida e grava cookie `ap_locale` (`pt-BR` ou `es-PY`).
