# ARCHITECTURE.md — Arquitetura Técnica

**Projeto:** `automotive-platform` | **Etapa atual:** 01 — Fundação Tecnológica

## 1. Visão Geral

Monólito modular com frontend Web (`Next.js` + `React` + `Better Auth`) e API (`FastAPI` + `Python 3.12`) desacoplados no mesmo monorepo, compartilhando banco `Turso/libSQL` com DDL gerenciada exclusivamente via `Drizzle Kit`, contratos canônicos `OpenAPI` e workers auxiliares isolados para processamento pesado futuro.

```mermaid
flowchart TD
  W["Next.js Web / PWA (apps/web)"] --> A["Better Auth (packages/authentication)"]
  M["Expo Mobile Scaffold (apps/mobile)"] --> A
  W --> F["FastAPI /api/v1 (apps/api)"]
  M --> F
  A -. "JWT / JWKS (EdDSA)" .-> F
  A --> D[("Turso / libSQL")]
  F --> D
  F --> R[("Cloudflare R2 - Etapa 05+")]
  F --> G["AI Gateway - Etapa 05/06+"]
```

## 2. Estrutura do Monorepo

- `apps/web`: Next.js 16.5.1 (App Router), Tailwind CSS v4, `next-intl` (`pt-BR`/`es-PY`), Better Auth `/api/auth/[...all]`, `/api/health`.
- `apps/api`: FastAPI desacoplado (`/api/v1`), Pydantic v2, `libsql==0.1.11`, PyJWT/JWKS, Ruff, Pytest.
- `apps/mobile`: Scaffold leve React Native + Expo reservado para pós-validação Web.
- `packages/database`: Schema Drizzle, migrations SQL (`0000_hot_boomer.sql`), cliente `@libsql/client` e executor controlado `migrate.ts`.
- `packages/authentication`: Better Auth + Drizzle adapter + plugin JWT (`EdDSA`/`Ed25519`).
- `packages/api-client`: Contrato `openapi.json` exportado do FastAPI + tipos/fetch client gerados (`openapi-typescript` + `openapi-fetch`).
- `packages/design-tokens`, `packages/types`, `packages/validation`, `packages/translations`: pacotes compartilhados.
- `services/*`: stubs reservados para `media-worker-python`, `media-worker-node` e `background-jobs`.

## 3. Isolamento do Diretório Pai

Como `d:\ANTIGRAVITY-PROJETOS` contém `package.json` e `node_modules` externos, `apps/web/next.config.ts` fixa `outputFileTracingRoot` e `turbopack.root` na raiz `AutoFacil` para impedir resolução acidental fora do monorepo.

## 4. Bibliotecas Adicionadas — QR Code, Impressão e PDF (Licenças Gratuitas)

- `qrcode@1.5.4` (`@types/qrcode@1.5.6`) — **Licença MIT**: geração 100% local de QR Codes em PNG DataURL e SVG vetorial sem serviços externos pagos.
- `jspdf@4.2.1` — **Licença MIT**: geração client-side (import dinâmico) de fichas comerciais imprimíveis em PDF (Modelos A4, A5, etiqueta 100×100 mm, QR individual e documentos consolidados em lote).
- Impressão via navegador (`window.print()` com regra `@media print` dedicada em `apps/web/src/app/globals.css`) e compartilhamento nativo (`navigator.share` com fallback de cópia).
