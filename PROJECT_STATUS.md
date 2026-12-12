# PROJECT_STATUS.md — Estado do Projeto e Matriz de Rastreabilidade

**Projeto:** Plataforma Automotiva Inteligente (`automotive-platform`)  
**Última atualização:** 2026-12-12  
**Branch ativa:** `feature/etapa-03-auth-profiles`  
**Baseline:** `7591cae` (`main`) | `6c1ad0b` (`develop` / Etapas 01–02)

---

## 1. Visão Geral das 12 Etapas (Fase 1)

| Etapa | Nome | Status | Portão de Aprovação |
|---|---|---|---|
| **01** | **Fundação Tecnológica** | **Aprovada e integrada em `develop`** | Concluída |
| **02** | **Identidade Visual (Design System)** | **Aprovada e integrada em `develop`** | Concluída |
| **03** | **Autenticação e Perfis (Organizações e Permissões)** | **Concluída (local)** | **Aguardando aprovação expressa do proprietário** |
| 04 | Vehicle Master (Catálogo e Base Técnica) | Pendente | Bloqueada até aprovação da Etapa 03 |
| 05 | AutoStudio (Fotos, Showroom, Moderação, Pré-venda) | Pendente | Bloqueada |
| 06 | Marketplace (Busca, Voz, Anúncios, Comparador) | Pendente | Bloqueada |
| 07 | Comercialização (Planos, Ofertas, Permutas, Chat, Créditos) | Pendente | Bloqueada |
| 08 | AutoGarage e AutoService (Passaporte e Oficinas) | Pendente | Bloqueada |
| 09 | AutoParts Connect | Pendente | Bloqueada |
| 10 | AutoInsurance | Pendente | Bloqueada |
| 11 | Inteligência Comercial (Dashboards, Reputação, Recalls, IA) | Pendente | Bloqueada |
| 12 | Homologação (E2E, Segurança, Backup/Restore, PWA, Vercel Staging) | Pendente | Bloqueada |

---

## 2. Matriz de Rastreabilidade — Etapas 01 a 03

| Req ID | Requisito (Planos 01 / 02 / 03) | Etapa | Arquivos Principais | Teste / Verificação | Estado | Evidência |
|---|---|---|---|---|---|---|
| `FND-01..09` | Monorepo, Drizzle–libSQL–FastAPI, JWKS, OpenAPI, CI e docs | 01 | `packages/*`, `apps/api/*`, `.github/workflows/ci.yml`, `/status` | `scripts/verify-all.ps1` | Atendido | Commit `4777b14` + `/status` E2E |
| `DS-01..07` | Tokens WCAG AA, componentes acessíveis, Home/Dealer/PRO/Dashboard | 02 | `packages/design-tokens/*`, `apps/web/src/components/ui/*` | `tests/e2e/design-system.spec.ts` | Atendido | Commit `6c1ad0b` + 8 screenshots |
| `AUTH-01` | Schema Drizzle incremental de perfis, orgs, filiais, RBAC, entitlements, consentimentos e auditoria | 03 | `packages/database/src/schema/identity.ts`, `migrations/0001_mean_pet_avengers.sql` | `packages/database/tests/database.test.ts` | Atendido | Migration `0001` aplicada + FK/uniqueness |
| `AUTH-02` | Better Auth real: cadastro, login, token JWT EdDSA, reset sandbox e revogação pós-logout | 03 | `packages/authentication/src/auth.ts`, `apps/api/app/core/security.py` | `packages/authentication/tests/auth.test.ts`, `tests/integration/auth-jwks-fastapi.test.ts` | Atendido | JWT validado via JWKS + `401 session_revoked` após `sign-out` |
| `AUTH-03` | Cadastro progressivo sem exigir campos empresariais iniciais | 03 | `apps/web/src/app/auth/register/page.tsx`, `apps/api/app/modules/identity/repository.py` | `tests/e2e/auth-profiles.spec.ts` | Atendido | `register-mobile-390x844.png` |
| `AUTH-04` | Múltiplos perfis, áreas exclusivas (`/app/[area]`) e entitlements no servidor | 03 | `apps/web/src/app/app/[area]/page.tsx`, `apps/api/app/modules/identity/router.py` | `apps/api/tests/test_identity_rbac.py`, `tests/e2e/auth-profiles.spec.ts` | Atendido | `403` antes de ativar / admin bloqueado |
| `AUTH-05` | Isolamento multi-tenant (IDOR), filiais e regra de verificação de loja física | 03 | `apps/api/app/modules/identity/repository.py`, `apps/web/src/app/api/identity/*` | `apps/api/tests/test_identity_rbac.py`, `tests/e2e/auth-profiles.spec.ts` | Atendido | Org A vs Org B `403` + `audit_logs` + `422` sem endereço |
