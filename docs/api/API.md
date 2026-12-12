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

## 3. Endpoints de Identidade, Organizações e Áreas Exclusivas (Etapa 03)

Todos os endpoints abaixo exigem `Authorization: Bearer <JWT>` validado via JWKS + sessão ativa no banco:

| Método e Rota | Finalidade |
|---|---|
| `GET /api/v1/identity/me` | Retorna usuário, perfis ativos (provisionando `buyer` inicial), organizações, entitlements e consentimentos |
| `POST /api/v1/identity/profiles` | Ativação progressiva de perfis (`admin` bloqueado com `403`) |
| `POST /api/v1/identity/consents` | Registro de consentimentos LGPD / Paraguai |
| `POST /api/v1/organizations` | Cria organização (`verificationStatus="unverified"`) e vincula criador como `owner` |
| `GET/PATCH /api/v1/organizations/{org_id}` | Leitura e atualização isoladas por tenant (`403` para não-membros) |
| `GET/POST /api/v1/organizations/{org_id}/branches` | Filiais isoladas por tenant |
| `GET/POST /api/v1/organizations/{org_id}/members` | Membros da organização (`owner` para adicionar) |
| `GET /api/v1/areas/{profile_type}/summary` | Valida perfil + entitlement da área exclusiva (`403` se ausente) |
| `GET /api/v1/admin/organizations` | Listagem administrativa (exige perfil `admin`) |
| `POST /api/v1/admin/organizations/{org_id}/verification` | Verificação de loja (`422` se `dealer` sem `commercial_address`) |

## 4. Endpoints do Vehicle Master (Etapa 04)

| Método e Rota | Autenticação | Finalidade |
|---|---|---|
| `GET /api/v1/catalog/markets`, `/makes`, `/configurations`, `/configurations/{id}` | Pública | Catálogo técnico separado por mercado (`BR`/`PY`/`JP`) com proveniência por campo e ausentes explícitos |
| `POST /api/v1/admin/catalog/import-fixture` | Admin | Importação idempotente da fixture técnica autorizada |
| `POST /api/v1/admin/catalog/configurations/{id}/specifications` | Admin | Correção editorial revisada e auditada |
| `POST /api/v1/vehicles`, `GET /api/v1/vehicles`, `GET /api/v1/vehicles/{id}` | Bearer JWT + sessão | Cadastro e leitura de unidade física com hash/máscara de VIN/chassi (`409` duplicado, `403` IDOR) |

## 5. Endpoints Next.js (App Router + BFF)

- `GET /api/health`: diagnóstico agregado de Web, FastAPI, Drizzle/libSQL e Better Auth JWKS.
- `GET/POST /api/auth/[...all]`: handler oficial do Better Auth (`sign-up/email`, `sign-in/email`, `sign-out`, `get-session`, `token`, `request-password-reset`, `jwks`).
- `GET/POST/PATCH /api/identity/*`: BFF autenticado que lê cookie `HttpOnly` no servidor, emite JWT curto e repassa ao FastAPI.
- `POST /api/locale`: valida e grava cookie `ap_locale` (`pt-BR` ou `es-PY`).
