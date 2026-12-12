# PROJECT_STATUS.md — Estado do Projeto e Matriz de Rastreabilidade

**Projeto:** Plataforma Automotiva Inteligente (`automotive-platform`)  
**Última atualização:** 2026-12-12  
**Branch ativa:** `develop`  
**Baseline:** `bbca17e` (`main` e `develop` sincronizados no repositório privado `joao109861-boop/automotive-platform`)

---

## 1. Visão Geral das 12 Etapas (Fase 1)

| Etapa | Nome | Status | Portão de Aprovação |
|---|---|---|---|
| **01** | **Fundação Tecnológica** | **Aprovada e integrada em `develop`** | Concluída |
| **02** | **Identidade Visual (Design System)** | **Aprovada e integrada em `develop`** | Concluída |
| **03** | **Autenticação e Perfis (Organizações e Permissões)** | **Aprovada e integrada em `develop`** | Concluída |
| **04** | **Vehicle Master (Catálogo e Base Técnica)** | **Aprovada e integrada em `develop` e `main`** | Concluída |
| 05 | AutoStudio (Fotos, Showroom, Moderação, Pré-venda) | Pendente | **Aguardando aprovação expressa do proprietário** |
| 06 | Marketplace (Busca, Voz, Anúncios, Comparador) | Pendente | Bloqueada |
| 07 | Comercialização (Planos, Ofertas, Permutas, Chat, Créditos) | Pendente | Bloqueada |
| 08 | AutoGarage e AutoService (Passaporte e Oficinas) | Pendente | Bloqueada |
| 09 | AutoParts Connect | Pendente | Bloqueada |
| 10 | AutoInsurance | Pendente | Bloqueada |
| 11 | Inteligência Comercial (Dashboards, Reputação, Recalls, IA) | Pendente | Bloqueada |
| 12 | Homologação (E2E, Segurança, Backup/Restore, PWA, Vercel Staging) | Pendente | Bloqueada |

---

## 2. Matriz de Rastreabilidade — Etapas 01 a 04

| Req ID | Requisito (Planos 01 / 02 / 03) | Etapa | Arquivos Principais | Teste / Verificação | Estado | Evidência |
|---|---|---|---|---|---|---|
| `FND-01..09` | Monorepo, Drizzle–libSQL–FastAPI, JWKS, OpenAPI, CI e docs | 01 | `packages/*`, `apps/api/*`, `.github/workflows/ci.yml`, `/status` | `scripts/verify-all.ps1` | Atendido | Commit `4777b14` |
| `DS-01..07` | Tokens WCAG AA, componentes acessíveis, Home/Dealer/PRO/Dashboard | 02 | `packages/design-tokens/*`, `apps/web/src/components/ui/*` | `tests/e2e/design-system.spec.ts` | Atendido | Commit `6c1ad0b` |
| `AUTH-01..05` | Schema identidade, Better Auth JWT/JWKS, cadastro progressivo, áreas e IDOR | 03 | `packages/database/src/schema/identity.ts`, `apps/api/app/modules/identity/*` | `test_identity_rbac.py`, `auth-jwks-fastapi.test.ts`, `auth-profiles.spec.ts` | Atendido | Commit `72f9740` |
| `VM-01` | Schema Drizzle de 14 tabelas do Vehicle Master separando catálogo e unidade física | 04 | `packages/database/src/schema/vehicle-master.ts`, `migrations/0002_vengeful_robin_chapel.sql` | `packages/database/tests/database.test.ts` | Atendido | Migration `0002` aplicada |
| `VM-02` | Normalização determinística de unidades e validação/hash/máscara VIN ISO-17 e JDM | 04 | `apps/api/app/modules/vehicle_master/normalization.py` | `apps/api/tests/test_vehicle_master.py` | Atendido | Conversões + máscara `NZE161-****765` |
| `VM-03` | Fixture autorizada (`BR`/`PY`/`JP`) sem misturar mercados e sem inventar ausentes | 04 | `authorized_catalog_fixture.json`, `scripts/seed_vehicle_master.py`, `/catalog` | `test_vehicle_master.py`, `vehicle-master.spec.ts` | Atendido | `Indisponível (não inventado)` visível |
| `VM-04` | Correção editorial revisada por admin + proteção de exposição de chassi + IDOR veículos | 04 | `apps/api/app/modules/vehicle_master/router.py`, `/app/vehicles` | `test_vehicle_master.py`, `vehicle-master.spec.ts` | Atendido | `403` admin/IDOR + `409` duplicado |
| `CLOUD-01` | Integração remota técnica: GitHub privado + Turso `dev` (32 tabelas) + Vercel Preview Web/API (`staging`) | 01–04 | `.github/workflows/ci.yml`, `scripts/verify_turso_remote.py`, `deployment-env.ts`, `config.py`, `vercel.json` | `pnpm db:verify:remote` + smoke tests HTTP ao vivo (`bbca17e`) | Atendido | `/api/health`, `/api/auth/jwks` (`EdDSA`), BFF `/api/catalog/...`, CORS `200 OK` |
