# PROJECT_STATUS.md — Estado do Projeto e Matriz de Rastreabilidade

**Projeto:** Plataforma Automotiva Inteligente (`automotive-platform`)  
**Última atualização:** 2026-12-12  
**Branch ativa:** `feature/etapa-09-autoparts`  
**Baseline:** `f1f59c3` (`main`, `develop` e Turso Cloud `dev` sincronizados com Etapas 01–08 no repositório privado `joao109861-boop/automotive-platform`)

---

## 1. Visão Geral das 12 Etapas (Fase 1)

| Etapa | Nome | Status | Portão de Aprovação |
|---|---|---|---|
| **01** | **Fundação Tecnológica** | **Aprovada e integrada em `develop`** | Concluída |
| **02** | **Identidade Visual (Design System)** | **Aprovada e integrada em `develop`** | Concluída |
| **03** | **Autenticação e Perfis (Organizações e Permissões)** | **Aprovada e integrada em `develop`** | Concluída |
| **04** | **Vehicle Master (Catálogo e Base Técnica)** | **Aprovada e integrada em `develop` e `main`** | Concluída |
| **05** | **AutoStudio (Fotos, Showroom, Moderação, Pré-venda)** | **Aprovada e integrada em `develop` e `main`** | Concluída (`74f754a`) |
| **06** | **Marketplace (Busca, Voz, Anúncios, Comparador)** | **Aprovada e integrada em `develop` e `main`** | Concluída (`4f42639`) |
| **07** | **Comercialização (Planos, Ofertas, Permutas, Chat, Créditos)** | **Aprovada e integrada em `develop` e `main`** | Concluída (`a7db34b`) |
| **08** | **AutoGarage e AutoService (Passaporte e Oficinas)** | **Aprovada e integrada em `develop` e `main`** | Concluída (`f1f59c3`) |
| **09** | **AutoParts Connect** | **Concluída (local)** | **Aguardando aprovação expressa do proprietário** |
| 10 | AutoInsurance | Pendente | Bloqueada até aprovação da Etapa 09 |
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
| `AS-01` | Schema AutoStudio (16 tabelas) com rascunhos auditados, cofre privado/público e bloqueio de publicação direta (`422`) | 05 | `packages/database/src/schema/autostudio.ts`, `migrations/0003_noisy_swordsman.sql` | `packages/database/tests/database.test.ts`, `test_autostudio.py` | Atendido | Migration `0003` (47 tabelas totais) |
| `AS-02` | Upload assinado (magic bytes, remoção integral de EXIF, anti-SSRF) e preservação de pixels da carroceria (`>= 99.5%`) + placa digital | 05 | `apps/api/app/modules/autostudio/pipeline.py`, `services/media-worker-python/worker/processor.py` | `test_processor.py`, `test_autostudio.py` | Atendido | `vehiclePreservationScore = 10000` (100%) |
| `AS-03` | Orçamento explícito, reserva atômica, idempotência sem dupla cobrança e restituição integral em falha técnica simulada | 05 | `apps/api/app/modules/autostudio/repository.py`, `credit_accounts`, `credit_ledger` | `test_autostudio.py`, `tests/e2e/autostudio.spec.ts` | Atendido | `25 -> 23 -> 21 -> 23` após falha simulada |
| `AS-04` | Moderação multi-veículo (`split_suggested`), revisão admin (`403` não-admin), aprovação individual/lote e isolamento IDOR | 05 | `apps/api/app/modules/autostudio/router.py`, `/api/autostudio/*` | `test_autostudio.py`, `tests/e2e/autostudio.spec.ts` | Atendido | `403` IDOR + admin review `200` |
| `AS-05` | Relatório pré-venda F1 com disclaimer não-mecânico, amostra insuficiente transparente, dispensa opcional e UI `/app/autostudio` | 05 | `apps/web/src/app/app/autostudio/page.tsx`, `autostudio-workspace.tsx` | `tests/e2e/autostudio.spec.ts` | Atendido | Screenshots `1440x900` e `390x844` |
| `MK-01` | Schema Drizzle Marketplace (10 tabelas) e portão de publicação controlada a partir de rascunho `ready` sem moderação aberta | 06 | `packages/database/src/schema/marketplace.ts`, `migrations/0004_quiet_kid_colt.sql` | `packages/database/tests/database.test.ts`, `test_marketplace.py` | Atendido | Migration `0004` (57 tabelas totais) |
| `MK-02` | Busca estruturada + intenção natural/voz via AI Gateway sandbox (`AI_PAID_CALLS_ENABLED=false`) + logs em `buyer_intents` e `ai_usage_events` | 06 | `apps/api/app/modules/marketplace/intent_parser.py`, `router.py` | `test_marketplace.py`, `tests/e2e/marketplace.spec.ts` | Atendido | `paidCallBlocked=true` verificado |
| `MK-03` | Motor explícito de `Vehicle Match Score` (critérios eliminatórios + ponderados + disclaimer) e proteção de `original_private` (`403`) | 06 | `apps/api/app/modules/marketplace/scoring.py`, `repository.py` | `test_marketplace.py` | Atendido | `403` em `original_private` + `MatchScoreRead` |
| `MK-04` | Detalhe público `/marketplace/[listingId]` com localização aproximada para particulares e Calculadora TCO determinística sem dupla contagem de compra | 06 | `apps/web/src/app/marketplace/[listingId]/page.tsx`, `listing-detail.tsx` | `test_tco_never_double_counts_purchase_price`, `marketplace.spec.ts` | Atendido | `excludesPurchasePriceFromSum=true` |
| `MK-05` | Comparador multi-veículo `/compare` (anúncio real vs configuração de catálogo), favoritos por usuário e buscas salvas | 06 | `apps/web/src/app/compare/page.tsx`, `comparator-view.tsx`, `/api/marketplace/*` | `test_marketplace.py`, `tests/e2e/marketplace.spec.ts` | Atendido | Screenshots `1440x900` e `390x844` |
| `COM-01` | Schema Drizzle Comercialização (17 tabelas, 74 totais), planos/módulos sandbox, ordens e webhook HMAC idempotente | 07 | `packages/database/src/schema/commercial.ts`, `migrations/0005_little_jigsaw.sql` | `database.test.ts`, `test_commercial.py` | Atendido | `401` assinatura + `duplicate=True` idempotente |
| `COM-02` | Vigência na publicação (`clockStarted`), assinatura ilimitada com créditos IA finitos (`25 -> 55`) e bloqueio pós-vencimento | 07 | `apps/api/app/modules/commercial/repository.py`, `marketplace/repository.py` | `test_commercial.py`, `tests/e2e/commercial.spec.ts` | Atendido | `simulate-expire` -> `422` em nova publicação |
| `COM-03` | Mesa de Negócios (ofertas simples sem contraproposta/leilão/aceite automático) e privacidade estrita do limiar (`403` comprador) | 07 | `apps/api/app/modules/commercial/router.py`, `/marketplace/[listingId]`, `/app/commercial` | `test_commercial.py`, `tests/e2e/commercial.spec.ts` | Atendido | `offer_threshold_met` + `403` IDOR |
| `COM-04` | Permutas com veículo próprio/IDOR, rede B2B restrita a `dealer`, chat por polling `?after=`, WhatsApp rastreado e vitrines `/dealers` & `/sellers` | 07 | `commercial-hub.tsx`, `dealers/[orgId]/page.tsx`, `sellers/[userId]/page.tsx` | `test_commercial.py`, `tests/e2e/commercial.spec.ts` | Atendido | Screenshots `1440x900` e `390x844` |
| `GAR-01` | Schema Drizzle Garagem/Oficinas (13 tabelas, 87 totais), `ownership_links`, `odometer_records`, `manual_editions`, `maintenance_rules`, `workshops` e `appointments` | 08 | `packages/database/src/schema/garage-service.ts`, `migrations/0006_flawless_lester.sql` | `database.test.ts`, `test_garage_service.py` | Atendido | Migration `0006` (87 tabelas totais) |
| `GAR-02` | AutoPassport permanente com transferência protegida sem vazar PII anterior + sinalização não-acusatória em queda de odômetro | 08 | `apps/api/app/modules/garage_service/repository.py`, `/app/garage` | `test_garage_service.py`, `garage-service.spec.ts` | Atendido | `previousOwnerIdentityProtected=true` + `rollbackReviewFlagged` |
| `GAR-03` | Projeção de manutenção por km/tempo + uso severo com status `unconfirmed_no_proof`/`confirmed` e ausência transparente sem inventar intervalos | 08 | `apps/api/app/modules/garage_service/constants.py`, `garage-workspace.tsx` | `test_garage_service.py`, `garage-service.spec.ts` | Atendido | `unavailable_no_authorized_manual` + `confirmed` |
| `GAR-04` | Portal de oficinas restrito a `workshop` (`403` não-oficina), orçamentos comparáveis sem custódia, agendamento e conclusão `partner_verified` no passaporte | 08 | `apps/web/src/app/app/workshops/page.tsx`, `workshops-workspace.tsx`, `/api/service-requests/*`, `/api/appointments/*` | `test_garage_service.py`, `garage-service.spec.ts` | Atendido | Screenshots `1440x900` e `390x844` |
| `PAR-01` | Schema Drizzle AutoParts (14 tabelas, 101 totais), catálogo opcional, OEM/equivalentes, compatibilidade, leads, cotações e vendas declaradas | 09 | `packages/database/src/schema/autoparts.ts`, `migrations/0007_dapper_komodo.sql` | `database.test.ts`, `test_autoparts.py` | Atendido | Migration `0007` (101 tabelas totais) |
| `PAR-02` | Busca por texto/OEM/voz/foto sandbox (`AI_PAID_CALLS_ENABLED=false`) sem gerar leads (`leadGenerated=false`) e com aviso de compatibilidade | 09 | `apps/api/app/modules/autoparts/repository.py`, `router.py`, `/app/parts` | `test_autoparts.py`, `tests/e2e/autoparts.spec.ts` | Atendido | `leadGenerated=false` + `paidCallBlocked=true` |
| `PAR-03` | Distribuição única e igualitária para fornecedores compatíveis da cidade com e sem catálogo (`hasOptionalCatalog=false`) e `0` leads fora da região | 09 | `apps/api/app/modules/autoparts/repository.py`, `constants.py` | `test_autoparts.py`, `tests/e2e/autoparts.spec.ts` | Atendido | Fornecedor sem catálogo recebe e cota |
| `PAR-04` | Portal do fornecedor `/app/parts/supplier`, catálogo opcional sem estoque, cotações sem estrelas/avaliações públicas e KPIs de vendas declaradas | 09 | `apps/web/src/app/app/parts/supplier/page.tsx`, `parts-supplier-workspace.tsx`, `/api/parts/*` | `test_autoparts.py`, `tests/e2e/autoparts.spec.ts` | Atendido | Screenshots `1440x900` e `390x844` |
