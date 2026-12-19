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

## 5. Endpoints do AutoStudio (Etapa 05)

| Método e Rota | Autenticação | Finalidade |
|---|---|---|
| `GET /api/v1/showrooms/templates`, `GET /api/v1/media/capture-steps` | Pública | Catálogo dos 9 cenários licenciados F1 e 16 passos de captura guiada |
| `PUT /api/v1/showrooms/branding/{org_id}` | Bearer JWT (`owner`/`manager`) | Identidade aplicada somente ao cenário da loja, sem alterar o veículo |
| `GET /api/v1/credits/account` | Bearer JWT + sessão | Saldo disponível/reservado sandbox e últimos lançamentos no ledger |
| `POST/GET /api/v1/autostudio/drafts`, `GET/PATCH /api/v1/autostudio/drafts/{id}` | Bearer JWT + sessão | Rascunhos vinculados a unidade física (`422` ao tentar publicar antes da Etapa 06) |
| `POST /api/v1/media/upload-sessions`, `POST /api/v1/media/uploads/{asset_id}` | Bearer JWT + token HMAC | Upload assinado, validação de magic bytes, remoção de EXIF, original privado + versão pública |
| `GET /api/v1/media/versions/{version_id}/content`, `POST /api/v1/media/approvals` | Bearer JWT + sessão | Leitura protegida (`403` IDOR) e aprovação individual ou em lote (`storage_scope = public_approved`) |
| `POST /api/v1/jobs/quote`, `POST /api/v1/jobs`, `POST /api/v1/jobs/{id}/run` | Bearer JWT + sessão | Orçamento explícito, reserva atômica idempotente, composição Showroom e restituição em falha |
| `GET /api/v1/moderation/cases`, `POST /api/v1/moderation/cases/{id}/review` | Bearer JWT / Admin | Casos multi-veículo (`split_suggested`) e revisão administrativa (`403` não-admin) |
| `POST /api/v1/presale/drafts/{id}/report`, `PATCH /api/v1/presale/recommendations/{id}` | Bearer JWT + sessão | Relatório informativo não-mecânico, amostra real (`insufficient_sample`) e dispensa opcional |
| `GET /api/v1/marketplace/packages`, `POST /api/v1/marketplace/publish` | Público / Bearer JWT + sessão | Pacotes sandbox e publicação controlada com idempotência a partir de rascunho `ready` do AutoStudio |
| `GET /api/v1/marketplace/listings`, `GET /api/v1/marketplace/listings/{listing_id}` | Público | Busca estruturada por mercado/moeda/carroceria/combustível/permuta e detalhe público com TCO inicial |
| `GET /api/v1/marketplace/media/{version_id}` | Público | Proxy de mídia pública (`public_approved`); retorna `403` se `original_private` |
| `POST /api/v1/marketplace/search/intent`, `POST /api/v1/ai/voice-intent` | Público / Auth opcional | Gateway IA sandbox (`AI_PAID_CALLS_ENABLED=false`), `buyer_intents`, `ai_usage_events` e `Match Score` |
| `POST /api/v1/marketplace/compare`, `POST /api/v1/marketplace/tco` | Público | Comparador `listing` vs `catalog_configuration` e calculadora TCO sem dupla contagem de compra |
| `GET/POST/DELETE /api/v1/marketplace/favorites*`, `GET/POST /api/v1/marketplace/saved-searches` | Bearer JWT + sessão | Favoritos persistentes por `user_id` e buscas salvas |
| `GET /api/v1/plans`, `GET /api/v1/commercial/summary`, `POST /api/v1/payments/sandbox/checkout` | Público / Bearer JWT + sessão | Catálogo sandbox (`PAYMENTS_TEST_MODE=true`), assinaturas, ordens de publicação e recarga de créditos |
| `POST /api/v1/payments/webhooks/sandbox`, `POST /api/v1/subscriptions/{id}/simulate-expire` | HMAC Webhook / Bearer JWT | Confirmação idempotente assinada HMAC (`401` inválida) e simulação controlada de vencimento |
| `GET/PUT /api/v1/listings/{id}/offer-threshold`, `POST /api/v1/offers`, `GET /api/v1/offers/*`, `PATCH /api/v1/offers/{id}` | Bearer JWT + sessão | Mesa de Negócios simples (sem contraproposta/leilão), limiar privado isolado (`403` comprador) e arquivamento |
| `GET/PUT /api/v1/listings/{id}/exchange-preferences`, `GET/POST/PATCH /api/v1/exchanges/proposals*`, `GET/PUT /api/v1/exchanges/b2b*` | Público / Bearer JWT / Dealer | Permutas individuais com IDOR em veículo e rede B2B isolada a lojas `dealer` |
| `GET/POST /api/v1/conversations*`, `POST /api/v1/listings/{id}/whatsapp-click`, `PATCH /api/v1/notifications/{id}/read` | Bearer JWT / Opcional | Chat por polling incremental (`?after=`), denúncia de abuso, link WhatsApp rastreado e notificações |
| `GET /api/v1/dealers/{orgId}`, `GET /api/v1/sellers/{userId}` | Público | Vitrine pública de loja (`verifiedBadgeVisible`) e perfil PRO sem simular loja física |
| `GET/POST /api/v1/passport/vehicles/{id}/*`, `POST /api/v1/passport/vehicles/{id}/transfer` | Bearer JWT + sessão | AutoPassport permanente, registro de odômetro (revisão em queda de km) e transferência protegida |
| `GET /api/v1/garage/vehicles/{id}/maintenance-plan`, `POST /api/v1/garage/vehicles/{id}/maintenance-records` | Bearer JWT + sessão | Projeção por km/tempo (`severeUsage`, `unconfirmed_no_proof`) e manutenção manual declarada/comprovada |
| `GET/POST /api/v1/workshops`, `GET/POST /api/v1/service-requests*`, `GET/POST /api/v1/appointments*` | Público / Bearer JWT / Oficina | Diretório de oficinas, orçamentos comparáveis sem custódia, agendamento e conclusão `partner_verified` |
| `GET /api/v1/parts/categories`, `POST /api/v1/parts/search` | Público / Auth opcional | Categorias de peças e busca texto/OEM/voz/foto sandbox (`leadGenerated=false`, `paidCallBlocked=true`) |
| `GET/POST /api/v1/parts/suppliers`, `POST /api/v1/parts/suppliers/{id}/products` | Público / Bearer JWT (`parts_supplier`) | Diretório regional de fornecedores (`403` não-fornecedor) e catálogo opcional sem controle de estoque |
| `GET/POST /api/v1/parts/requests*`, `POST /api/v1/parts/quotes/{id}/select` | Bearer JWT + sessão | Solicitação autorizada única para todos compatíveis da região (com/sem catálogo), cotação e WhatsApp direto |
| `POST /api/v1/parts/sales-reports`, `GET /api/v1/parts/dashboard` | Bearer JWT (`parts_supplier`) | Declaração de venda concluída e KPIs do fornecedor (leads, cotações, conversão e ticket médio) |

## 6. Endpoints de QR Code, Compartilhamento, Equipe Comercial e Métricas

| Método e Rota | Autenticação | Finalidade |
|---|---|---|
| `GET/POST /api/v1/organizations/{org_id}/sellers`, `PATCH .../sellers/{seller_id}` | Bearer JWT (`sellers.view`/`sellers.manage`) | CRUD comercial de vendedores separado de `user`, cota parametrizada no plano e ciclo hierárquico validado |
| `POST /api/v1/organizations/{org_id}/sellers/{seller_id}/invite` | Bearer JWT (`sellers.manage`) | Convite/vinculação automática quando e-mail já existe em `user` + outbox sandbox |
| `POST /api/v1/organizations/{org_id}/sellers/{seller_id}/transfer-vehicles` | Bearer JWT (`sellers.manage`) | Transferência individual ou em lote preservando `public_id` e gravando `seller_assignment_history` |
| `GET /api/v1/organizations/{org_id}/sellers/{seller_id}/activity` | Bearer JWT (`sellers.view`) | Veículos vinculados e histórico de atribuições |
| `PATCH /api/v1/organizations/{org_id}/commercial-settings` | Bearer JWT (`sellers.manage`) | WhatsApp geral da loja, vendedor padrão, logotipo e WhatsApp por filial |
| `GET /api/v1/listings/public/{identifier}` | Pública | Resolve anúncio permanente por `public_id`/`id`/`slug`; trata `sold`/`reserved`/`paused`/`expired`/`removed` com semelhantes da loja sem expor telefone |
| `GET /api/v1/listings/{id}/share-kit`, `POST .../share-links` | Bearer JWT | Kit permanente QR/URL e links rastreáveis por origem |
| `PATCH /api/v1/listings/{id}/commercial` | Bearer JWT (`listings.publish`) | Atualiza preço, descrição, odômetro, vendedor ou status mantendo `public_id` e QR |
| `POST /api/v1/listings/{id}/sheet-generated`, `POST /api/v1/organizations/{org_id}/listings/sheets-batch` | Bearer JWT | Dados para PDF individual/lote e marcador administrativo de geração (sem presumir instalação física) |
| `POST /api/v1/listings/{id}/whatsapp-contact` | Bearer JWT (`401` visitante) | Resolve WhatsApp dinâmico (responsável → substituto → padrão loja → filial → loja → particular), alerta admin se indisponível e registra intenção (`whatsapp_click`) |
| `GET/PUT /api/v1/admin/whatsapp-templates*` | Bearer JWT (`admin`) | Templates configuráveis multilíngues (`pt-BR`, `es-PY`) |
| `POST /api/v1/qr-events/track`, `POST /api/v1/qr-leads/qualify` | Opcional / Bearer JWT | Rastreamento anti-bot + deduplicação 60s preservando `seller_id` histórico e qualificação explícita de leads |
| `GET /api/v1/qr-metrics/listings/{id}`, `.../organizations/{org_id}/sellers`, `.../store` | Bearer JWT | 14 métricas por veículo, 11 por vendedor e 12 visões gerenciais da loja com disclaimer físico |
| `POST /api/v1/qr-metrics/organizations/{org_id}/ai-opportunities/scan` | Bearer JWT + Entitlement Premium (`403` sem Premium) | Radar consultivo QR & Estoque idempotente por data com evidências e aprovação humana obrigatória |

## 6. Endpoints Next.js (App Router + BFF)

- `GET /api/health`: diagnóstico agregado de Web, FastAPI, Drizzle/libSQL e Better Auth JWKS.
- `GET/POST /api/auth/[...all]`: handler oficial do Better Auth (`sign-up/email`, `sign-in/email`, `sign-out`, `get-session`, `token`, `request-password-reset`, `jwks`).
- `GET/POST/PATCH/PUT/DELETE /api/identity/*`, `/api/vehicles/*`, `/api/autostudio/*`, `/api/marketplace/*`, `/api/commercial/*`, `/api/garage/*`, `/api/workshops`, `/api/service-requests/*`, `/api/appointments/*`, `/api/parts/*`: rotas BFF no servidor que validam sessão `HttpOnly` e repassam JWT curto ao FastAPI.
- `POST /api/locale`: valida e grava cookie `ap_locale` (`pt-BR` ou `es-PY`).
