# CHANGELOG

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

## [0.10.0] — 2026-12-12 — Módulo QR Code, Compartilhamento de Anúncios e Gestão de Vendedores

### Adicionado
- Schema Drizzle incremental (`0012_curious_susan_delgado.sql`, total 144 tabelas): `store_sellers`, `listing_share_links`, `listing_qr_codes`, `seller_assignment_history`, `platform_message_templates`, além de colunas aditivas em `organizations` (`commercial_whatsapp`, `default_seller_id`, `logo_url`), `branches` (`commercial_whatsapp`, `status`), `listings` (`public_id`, `branch_id`, `responsible_seller_id`, `backup_seller_id`, `stock_code`, `sheet_generated_at`, `sheet_generated_count`), `listing_events`, `crm_leads` e `sales_records`.
- Módulo FastAPI `app/modules/qr_sellers` com CRUD de vendedores comerciais separado da autenticação, convite/vinculação, transferência em lote preservando QR/URL pública, permissões RBAC (`sellers.view`, `sellers.manage`), cota parametrizada na matriz de planos (`commercial_sellers`), URL pública permanente `/v/{publicId}` com tratamento de anúncios indisponíveis (`sold`, `reserved`, `paused`, `expired`, `removed`) e sugestão de semelhantes da loja, resolução dinâmica de WhatsApp com cadeia de fallback e templates configuráveis (`pt-BR`/`es-PY`), rastreamento anti-bot/deduplicado por origem preservando atribuição histórica do vendedor, métricas por veículo/vendedor/loja e agente IA consultivo Premium (`commercial_qr_opportunities`).
- Frontend Web: bibliotecas gratuitas `qrcode` (MIT) e `jspdf` (MIT) para geração local de QR Code (PNG/SVG) e fichas comerciais PDF Modelos A (A4), B (A5), C (100×100mm) e D (QR individual) + impressão em lote; páginas `/v/[publicId]` e `/app/team`; painéis `ListingSharePanel`, `CommercialSheetStudio`, `CommercialTeamConsole` e `QrMetricsDashboard` integrados em `/app/sell`, `/marketplace/[listingId]`, `/app/organization`, `/app/inventory`, `/app` e `/app/radar`, com 14 novas rotas BFF `/api/*` e traduções `pt-BR`/`es-PY`.
- Suítes automatizadas `apps/api/tests/test_qr_sellers.py`, `apps/web/tests/qr-sheets.test.ts`, expansão em `packages/database/tests/database.test.ts` e E2E `tests/e2e/qr-sellers.spec.ts`, além do manual `docs/guides/MANUAL_LOJISTA_QR_VENDEDORES.md`.

## [0.9.0] — 2026-12-12 — Etapa 09: AutoParts Connect

### Adicionado
- Schema Drizzle incremental (`0007_dapper_komodo.sql`, total 101 tabelas): `parts_categories`, `parts_suppliers`, `supplier_locations`, `supplier_specializations`, `parts_catalog`, `parts_oem_references`, `parts_vehicle_compatibility`, `supplier_products`, `parts_search_events`, `parts_requests`, `parts_leads`, `parts_quotes`, `parts_quote_items`, `parts_sales_reports`.
- Módulo FastAPI `app/modules/autoparts` com busca determinística texto/OEM/voz/foto em modo sandbox (`AI_PAID_CALLS_ENABLED=false`) sem gerar leads (`leadGenerated=false`), solicitação autorizada distribuída uma única vez para **todos** os fornecedores regionais compatíveis (incluindo fornecedores sem catálogo opcional e sem exclusão por plano), cotações comparáveis com confirmação de disponibilidade na resposta (sem controle de estoque, sem estrelas/avaliações públicas e com pagamento direto fora da plataforma), seleção com link rastreado de WhatsApp, vendas declaradas e KPIs do fornecedor.
- Frontend Web: `/app/parts` (busca e cotações do comprador), `/app/parts/supplier` (portal do fornecedor, catálogo opcional sem estoque, cotações e KPIs), 9 rotas BFF `/api/parts/*`, atalhos em `/app` e traduções `pt-BR`/`es-PY`.
- Suítes `apps/api/tests/test_autoparts.py`, cobertura em `packages/database/tests/database.test.ts` e E2E `tests/e2e/autoparts.spec.ts` com 4 evidências visuais em `docs/evidence/etapa-09/`.

## [0.8.0] — 2026-12-12 — Etapa 08: AutoGarage, AutoPassport e AutoService (Oficinas)

### Adicionado
- Schema Drizzle incremental (`0006_flawless_lester.sql`, total 87 tabelas): `ownership_links`, `odometer_records`, `vehicle_history_events`, `manual_editions`, `maintenance_rules`, `workshops`, `workshop_specializations`, `service_catalog`, `service_requests`, `service_quotes`, `maintenance_records`, `maintenance_items`, `appointments`.
- Módulo FastAPI `app/modules/garage_service` com AutoPassport permanente (preservando histórico entre proprietários sem vazar PII anterior), detecção não-acusatória de queda de odômetro (`rollbackReviewFlagged`), manuais/intervalos autorizados vinculados ao Vehicle Master (sem inventar intervalos ausentes), projeção km/tempo + uso severo com status `unconfirmed_no_proof`/`confirmed`, portal de oficinas restrito a organizações `workshop`, orçamentos comparáveis (peças + mão de obra + prazo + garantia, pagamento fora da plataforma) e gravação automática `partner_verified` no passaporte após conclusão.
- Frontend Web: `/app/garage`, `/app/workshops`, 11 rotas BFF (`/api/garage/*`, `/api/workshops`, `/api/service-requests/*`, `/api/appointments/*`), atalhos na Central da Conta e traduções `pt-BR`/`es-PY`.
- Suítes `apps/api/tests/test_garage_service.py`, cobertura em `packages/database/tests/database.test.ts` e E2E `tests/e2e/garage-service.spec.ts` com 4 evidências visuais em `docs/evidence/etapa-08/`.

## [0.7.0] — 2026-12-12 — Etapa 07: Comercialização (Planos Sandbox, Mesa de Negócios, Permutas e Chat)

### Adicionado
- Schema Drizzle incremental (`0005_little_jigsaw.sql`, total 74 tabelas): `plans`, `modules`, `plan_modules`, `subscriptions`, `publication_orders`, `payment_attempts`, `payment_webhook_events`, `private_offer_thresholds`, `offers`, `exchange_preferences`, `exchange_proposals`, `dealer_exchange_visibility`, `conversations`, `conversation_members`, `messages`, `notifications`, `outbox_events`.
- Módulo FastAPI `app/modules/commercial` com checkout e webhook sandbox assinados HMAC-SHA256 e idempotentes (`401` assinatura inválida, replay seguro), ordens cujo prazo só inicia na publicação, assinaturas com anúncios ilimitados mas franquia finita de créditos de IA, bloqueio de publicação em assinatura vencida, Mesa de Negócios simples (sem contraproposta/leilão/aceite automático e limiar privado protegido contra comprador com `403`), permutas e rede B2B exclusiva de lojas `dealer`, chat por polling incremental (`?after=`), link WhatsApp rastreado e vitrines `/dealers/{orgId}` e `/sellers/{userId}`.
- Frontend Web: `/app/commercial` com 4 abas operacionais, integração de ordem paga no `/app/autostudio`, seção de oferta simples/permuta/chat/WhatsApp no `/marketplace/[listingId]`, páginas públicas `/dealers/[orgId]` e `/sellers/[userId]`, 15 rotas BFF `/api/commercial/*` e traduções `pt-BR`/`es-PY`.
- Suítes `apps/api/tests/test_commercial.py`, cobertura em `packages/database/tests/database.test.ts` e E2E `tests/e2e/commercial.spec.ts` com 4 evidências visuais em `docs/evidence/etapa-07/`.

## [0.6.0] — 2026-12-12 — Etapa 06: Marketplace (AutoMarket)

### Adicionado
- Schema Drizzle incremental (`0004_quiet_kid_colt.sql`, total 57 tabelas): `listing_packages`, `listings`, `listing_prices`, `listing_conditions`, `listing_media`, `listing_publications`, `favorites`, `saved_searches`, `buyer_intents`, `ai_usage_events`.
- Módulo FastAPI `app/modules/marketplace` com publicação controlada (`ready` do AutoStudio, zero moderação aberta, ao menos 1 imagem pública aprovada, `idempotencyKey`, localização aproximada obrigatória para particular), proxy público bloqueando `original_private` (`403`), busca multi-mercado, parser determinístico de intenção texto/voz respeitando `AI_PAID_CALLS_ENABLED=false` (`paidCallBlocked=true`), `Vehicle Match Score` explícito, calculadora TCO sem dupla contagem do preço de compra, comparador `listing` vs `catalog_configuration`, favoritos e buscas salvas.
- UI Web pública e autenticada: seção de publicação controlada no `/app/autostudio`, páginas `/marketplace`, `/marketplace/[listingId]` e `/compare`, 12 rotas BFF `/api/marketplace/*`, links no cabeçalho/rodapé e traduções `pt-BR`/`es-PY`.
- Suítes `apps/api/tests/test_marketplace.py`, expansão em `packages/database/tests/database.test.ts` e E2E `tests/e2e/marketplace.spec.ts` com 4 evidências visuais em `docs/evidence/etapa-06/`.

## [0.5.0] — 2026-12-12 — Etapa 05: AutoStudio (Fotos, Showroom Virtual, Créditos Sandbox e Pré-Venda)

### Adicionado
- Schema Drizzle incremental (`0003_noisy_swordsman.sql`, total 47 tabelas): `showroom_templates`, `showroom_branding`, `photo_capture_steps`, `listing_drafts`, `listing_draft_status_history`, `media_blobs`, `media_assets`, `credit_accounts`, `credit_reservations`, `credit_ledger`, `processing_jobs`, `media_versions`, `moderation_cases`, `approvals`, `presale_reports`, `presale_recommendations`.
- Engine determinístico com `pillow==11.3.0` (`apps/api/app/modules/autostudio/pipeline.py` re-exportado em `services/media-worker-python/worker/processor.py`): validação de magic bytes, remoção integral de EXIF, placa digital publicitária na região detectada e composição em 9 cenários showroom com preservação de pixels do veículo (`>= 99.5%`) e selo `"Ambiente virtual"`.
- Módulo FastAPI `app/modules/autostudio` com uploads assinados HMAC, isolamento `original_private` vs `public_approved`, reserva atômica e idempotência de créditos sandbox com restituição em falha técnica simulada, moderação multi-veículo (`split_suggested`) e relatório pré-venda F1 sem diagnóstico mecânico automático.
- Página `/app/autostudio`, 11 rotas BFF `/api/autostudio/*`, traduções `pt-BR`/`es-PY` e suítes `test_autostudio.py`, `test_processor.py` e `tests/e2e/autostudio.spec.ts` com evidências em `docs/evidence/etapa-05/`.

## [0.4.1] — 2026-12-12 — Integração Remota Técnica (GitHub + Turso Cloud `dev` + Vercel Preview)

### Alterado / Validado
- Repositório privado conectado no GitHub (`joao109861-boop/automotive-platform`) com `main` e `develop` sincronizados e correções de caminho Linux para `db:seed:catalog`.
- Banco remoto Turso Cloud (`dev`) migrado (`0000`–`0002`, 32 tabelas), populado com fixture do Vehicle Master (`5 configs, 25 specs`) e comprovado via FastAPI `libsql` + `@libsql/client` (`pnpm db:verify:remote`, com rotação de token).
- Projetos independentes na Vercel (`apps/api` e `apps/web`) validados em modo técnico (`APP_ENV=staging`, `AI_PAID_CALLS_ENABLED=false`, `NOTIFICATIONS_TEST_MODE=true`, `PAYMENTS_TEST_MODE=true`): `/api/v1/health`, `/api/v1/health/db`, `/api/health`, `/api/auth/jwks` (`EdDSA`/`Ed25519`), CORS e BFF `/api/catalog/configurations/cfg-toyota-corolla-jp-2019-axio` respondendo `200 OK`.
- Endurecimento de runtime Vercel (`packages/authentication/src/deployment-env.ts`, `apps/api/app/core/config.py`) e documentação atualizada (`PROJECT_STATUS.md`, `DECISIONS.md` ADR-010, `docs/integrations/INTEGRATIONS.md`, `docs/deployment/DEPLOYMENT.md`).

## [0.4.0] — 2026-12-12 — Etapa 04: Vehicle Master (Catálogo e Base Técnica Automotiva)

### Adicionado
- Schema Drizzle incremental (`0002_vengeful_robin_chapel.sql`): 12 tabelas de catálogo (`manufacturers`, `makes`, `vehicle_models`, `generations`, `markets`, `model_years`, `trims`, `engines`, `transmissions`, `vehicle_configurations`, `specification_sources`, `specifications`) + 2 tabelas de unidade física (`vehicles`, `vehicle_identifiers`).
- Normalizadores determinísticos (`kW/hp/cv`, `Nm/kgfm/lbft`, `km/L/L100km/mpg`, `mm/cm/in`, `kg/lb`) e validação/hash/mascaramento para VIN ISO-17 e chassis JDM/não-padronizados.
- Importador idempotente da fixture autorizada (`BR`, `PY`, `JP`) e script `pnpm db:seed:catalog`, separando mercados e marcando campos não reportados como `unavailable`.
- Endpoints `/api/v1/catalog/*`, `/api/v1/admin/catalog/*` e `/api/v1/vehicles/*` com isolamento multi-tenant IDOR (`403`) e detecção de duplicidade (`409`).
- Páginas Web `/catalog` (explorador multi-mercado + ficha técnica com proveniência) e `/app/vehicles` (cadastro de unidade física com identificador mascarado).
- Suítes `apps/api/tests/test_vehicle_master.py` e `tests/e2e/vehicle-master.spec.ts` com 3 screenshots em `docs/evidence/etapa-04/`.

## [0.3.0] — 2026-12-12 — Etapa 03: Autenticação, Organizações, Permissões e Perfis Exclusivos

### Adicionado
- Schema Drizzle incremental (`0001_mean_pet_avengers.sql`): `profiles`, `organizations`, `branches`, `roles`, `permissions`, `role_permissions`, `memberships`, `entitlements`, `user_consents` e `audit_logs`.
- Better Auth estendido com `trustedOrigins`, reset de senha sandbox (`NOTIFICATIONS_TEST_MODE=true` + outbox em memória sem disparo externo) e `getSessionAndJwtFromHeaders`.
- Módulo FastAPI `app/modules/identity` com cadastro progressivo, ativação de perfis (bloqueando auto-promoção a `admin`), isolamento multi-tenant IDOR (`403` + `audit_logs`), verificação condicional de loja física (`422` sem `commercial_address`), entitlements e revogação imediata via `session` (`require_active_user`).
- Frontend Web: `/auth/login`, `/auth/register`, `/auth/forgot-password`, rotas BFF `/api/identity/*`, cabeçalho autenticado, Central da Conta `/app` e áreas exclusivas `/app/[area]` com bloqueio explícito `403`.
- Testes: `apps/api/tests/test_identity_rbac.py`, `tests/integration/auth-jwks-fastapi.test.ts` (Better Auth real ↔ JWKS ↔ FastAPI) e `tests/e2e/auth-profiles.spec.ts` com 5 screenshots em `docs/evidence/etapa-03/`.

## [0.2.0] — 2026-12-12 — Etapa 02: Identidade Visual (Design System)

### Adicionado
- Auditoria matemática WCAG 2.1 em `packages/design-tokens/src/contrast.ts` (`contrastRatio`, `meetsWcagAA`, `pickAccessibleForeground`), padronizando `#121416` sobre `#FF6B00` (`6.47:1`).
- Expansão de traduções `pt-BR` e `es-PY` com teste automatizado de paridade 100% de chaves.
- Imagens automotivas sintéticas sem marcas ou placas em `apps/web/public/demo/` (`hero-panoramic.jpg`, `vehicle-suv.jpg`, `vehicle-sedan.jpg`, `vehicle-pickup.jpg`).
- Biblioteca de componentes acessíveis em `apps/web/src/components/ui/` (`Button`, `Badge`, `Card`, `Input`, `Select`, `Checkbox`, `Dialog`, `Drawer`, `Tabs`, `SkeletonCard`, `EmptyState`, `ErrorState`, `DataTable`, `VehicleCard`, `KpiCard`).
- Layout global com `Inter` + `Manrope`, link de acessibilidade para pular ao conteúdo, cabeçalho com favoritos da sessão e modal explicativo de conta (Etapa 03).
- Novas rotas responsivas: `/` (Home panorâmica), `/design-system`, `/layouts/dealer` (Loja Própria com seletor de cor WCAG), `/layouts/pro` (Vendedor PRO sem loja física), `/layouts/dashboard` (Recharts + toggle `Sem dados`), preservando `/status` da Etapa 01.
- Testes unitários de tokens/traduções/formatação e suíte E2E Playwright (`tests/e2e/design-system.spec.ts`) com 8 screenshots em `docs/evidence/etapa-02/`.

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
