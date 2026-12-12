# PROJECT_STATUS.md — Estado do Projeto e Matriz de Rastreabilidade

**Projeto:** Plataforma Automotiva Inteligente (`automotive-platform`)  
**Última atualização:** 2026-12-12  
**Branch ativa:** `feature/etapa-02-design-system`  
**Baseline:** `7591cae` (`main`) | `4777b14` (`develop` / Etapa 01)

---

## 1. Visão Geral das 12 Etapas (Fase 1)

| Etapa | Nome | Status | Portão de Aprovação |
|---|---|---|---|
| **01** | **Fundação Tecnológica** | **Aprovada e integrada em `develop`** | Concluída |
| **02** | **Identidade Visual (Design System)** | **Concluída (local)** | **Aguardando aprovação expressa do proprietário** |
| 03 | Autenticação e Perfis (Organizações e Permissões) | Pendente | Bloqueada até aprovação da Etapa 02 |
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

## 2. Matriz de Rastreabilidade — Etapas 01 e 02

| Req ID | Requisito (Planos 01 / 02 / 03) | Etapa | Arquivos Principais | Teste / Verificação | Estado | Evidência |
|---|---|---|---|---|---|---|
| `FND-01..09` | Monorepo, Drizzle–libSQL–FastAPI, JWKS, OpenAPI, CI e docs | 01 | `packages/*`, `apps/api/*`, `.github/workflows/ci.yml`, `/status` | `scripts/verify-all.ps1` | Atendido | Commit `4777b14` + `/status` E2E |
| `DS-01` | Tokens cinza grafite/laranja, `Inter` + `Manrope` e auditoria WCAG AA | 02 | `packages/design-tokens/src/*`, `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx` | `packages/design-tokens/tests/tokens.test.ts` | Atendido | 3/3 testes WCAG AA + `/design-system` |
| `DS-02` | Biblioteca de componentes acessíveis (`Dialog`, `Drawer`, `Tabs`, `DataTable`, `VehicleCard`, `KpiCard`, estados) | 02 | `apps/web/src/components/ui/*` | `tests/e2e/design-system.spec.ts` | Atendido | `Escape` em modal/drawer, setas nas abas |
| `DS-03` | Home panorâmica, busca/microfone fallback, 6 atalhos, filtros desktop/mobile e favoritos | 02 | `apps/web/src/components/home/home-showcase.tsx`, `apps/web/src/app/page.tsx` | `tests/e2e/design-system.spec.ts` | Atendido | `home-desktop-1440x900.png`, `home-mobile-390x844.png` |
| `DS-04` | Templates responsivos: Loja Própria (contraste dinâmico) e Vendedor PRO (sem loja física) | 02 | `apps/web/src/components/layouts/dealer-showcase.tsx`, `pro-showcase.tsx` | `tests/e2e/design-system.spec.ts` | Atendido | `dealer-*.png`, `pro-desktop-1440x900.png` |
| `DS-05` | Template Dashboard com sidebar, drawer mobile, Recharts e estado real `Sem dados` | 02 | `apps/web/src/components/layouts/dashboard-showcase.tsx` | `tests/e2e/design-system.spec.ts` | Atendido | `dashboard-*.png` + toggle `Sem dados` |
| `DS-06` | Paridade bilíngue `pt-BR` / `es-PY` e formatação `BRL`/`PYG`/`USD` em inteiros mínimos | 02 | `packages/translations/src/messages/*`, `apps/web/src/lib/format.ts` | `packages/translations/tests/translations.test.ts`, `apps/web/tests/format.test.ts` | Atendido | 100% paridade de chaves + E2E |
| `DS-07` | Assets sintéticos próprios sem logos de terceiros ou placas expostas | 02 | `apps/web/public/demo/*.jpg`, `apps/web/src/data/demo-showcase.ts` | Inspeção visual + Playwright E2E | Atendido | 4 imagens geradas localmente |
