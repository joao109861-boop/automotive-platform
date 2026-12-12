# PROJECT_STATUS.md — Estado do Projeto e Matriz de Rastreabilidade

**Projeto:** Plataforma Automotiva Inteligente (`automotive-platform`)  
**Última atualização:** 2026-12-12  
**Branch ativa:** `feature/etapa-01-fundacao`  
**Baseline:** `7591cae` (`main`)

---

## 1. Visão Geral das 12 Etapas (Fase 1)

| Etapa | Nome | Status | Portão de Aprovação |
|---|---|---|---|
| **01** | **Fundação Tecnológica** | **Concluída (local)** | **Aguardando aprovação expressa do proprietário** |
| 02 | Identidade Visual (Design System) | Pendente | Bloqueada até aprovação da Etapa 01 |
| 03 | Autenticação e Perfis (Organizações e Permissões) | Pendente | Bloqueada |
| 04 | Vehicle Master (Catálogo e Base Técnica) | Pendente | Bloqueada |
| 05 | AutoStudio (Fotos, Showroom, Moderação, Pré-venda) | Pendente | Bloqueada |
| 06 | Marketplace (Busca, Voz, Anúncios, Comparador) | Pendente | Bloqueada |
| 07 | Comercialização (Planos, Ofertas, Permutas, Chat, Créditos) | Pendente | Bloqueada |
| 08 | AutoGarage e AutoService (Passaporte e Oficinas) | Pendente | Bloqueada |
| 09 | AutoParts Connect | Pendente | Bloqueada |
| 10 | AutoInsurance | Pendente | Bloqueada |
| 11 | Inteligência Comercial (Dashboards, Reputação, Recalls, IA) | Pendente | Bloqueada |
| 12 | Homologação (E2E, Segurança, Backup/Restore, PWA, Vercel Staging) | Pendente | Bloqueada |

---

## 2. Matriz de Rastreabilidade — Etapa 01

| Req ID | Requisito (Plano 02 / 03) | Etapa | Arquivos Principais | Teste / Verificação | Estado | Evidência |
|---|---|---|---|---|---|---|
| `FND-01` | Monorepo e isolamento do diretório pai | 01 | `package.json`, `pnpm-workspace.yaml`, `apps/web/next.config.ts` | `pnpm typecheck`, `pnpm build` | Atendido | Build Next.js + `tsc` em 9 pacotes |
| `FND-02` | Preservação dos 3 planos + `AGENTS.md` e `docs/*` | 01 | `AGENTS.md`, `docs/implementation/*`, `docs/*` | Inspeção de arquivos e `git diff` | Atendido | Originais intactos no commit `7591cae` |
| `FND-03` | Drizzle Kit como fonte única de DDL + migrations | 01 | `packages/database/drizzle.config.ts`, `packages/database/migrations/0000_hot_boomer.sql` | `packages/database/tests/database.test.ts` | Atendido | Migration aplicada em banco limpo |
| `FND-04` | Prova Drizzle → FastAPI (`libsql`) → SDK TS (FK, rollback, concorrência, moeda inteira, UTC) | 01 | `apps/api/app/core/database.py`, `apps/api/app/repositories/foundation_probe_repository.py`, `packages/database/src/client.ts` | `apps/api/tests/test_foundation_db_proof.py`, `tests/integration/drizzle-libsql-fastapi.test.ts` | Atendido (local) | 4/4 Pytest + 1/1 Vitest integração (remoto Turso pendente) |
| `FND-05` | Better Auth + plugin JWT/JWKS + validação stateless no FastAPI | 01 | `packages/authentication/src/auth.ts`, `apps/web/src/app/api/auth/[...all]/route.ts`, `apps/api/app/core/security.py` | `packages/authentication/tests/auth.test.ts`, `apps/api/tests/test_jwt_jwks.py`, `tests/e2e/foundation.spec.ts` | Atendido | `/api/auth/jwks` 200 + validação EdDSA/exp/iss/aud/alg |
| `FND-06` | Contrato OpenAPI canônico e geração de cliente TypeScript | 01 | `scripts/export_openapi.py`, `packages/api-client/openapi.json`, `packages/api-client/src/generated.ts` | `tests/contract/openapi-contract.test.ts`, `apps/api/tests/test_openapi.py` | Atendido | 100% sincronizado com `app.openapi()` |
| `FND-07` | Healthchecks Web/API, PWA base, i18n `pt-BR`/`es-PY` e tokens iniciais | 01 | `apps/web/src/app/api/health/route.ts`, `apps/web/public/manifest.webmanifest`, `packages/translations/*`, `packages/design-tokens/*` | `apps/web/tests/health.test.ts`, `tests/e2e/foundation.spec.ts` | Atendido | Screenshots `desktop-1440x900.png` e `mobile-390x844.png` |
| `FND-08` | Scaffolds leves `apps/mobile` e `services/*` | 01 | `apps/mobile/*`, `services/media-worker-python/*`, `services/media-worker-node/*`, `services/background-jobs/*` | `pnpm typecheck` | Atendido | Scaffolds sem dependências pesadas |
| `FND-09` | CI GitHub Actions e configs Vercel sem segredos nem deploy | 01 | `.github/workflows/ci.yml`, `apps/web/vercel.json`, `apps/api/vercel.json`, `.env.example` | Inspeção e execução local dos mesmos checks | Atendido (local) | Execução remota no GitHub/Vercel pendente de contas |

---

## 3. Serviços Externos — Situação Atual

- **GitHub:** Repositório local inicializado (`main`, `develop`, `feature/etapa-01-fundacao`) e workflow `.github/workflows/ci.yml` pronto. Remote privado no GitHub **pendente** de criação/autorização.
- **Turso:** Migrations e prova técnica executadas em `file:./.local/dev.db` via `@libsql/client` + `libsql==0.1.11`. Conexão remota `libsql://` no Turso Cloud **pendente** de credenciais `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN`.
- **Vercel:** `apps/web/vercel.json` e `apps/api/vercel.json` configurados como deployments independentes do monorepo. Nenhuma publicação realizada; staging e produção **pendentes** de autorização e validação de plano comercial.
