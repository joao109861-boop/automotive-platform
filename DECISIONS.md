# DECISIONS.md — Decisões Arquiteturais (ADRs) e Pendências

## 1. Registro de Decisões Arquiteturais (ADRs)

### ADR-001 — Raiz do Monorepo e Isolamento do Diretório Pai
- **Data:** 2026-12-11 | **Status:** Aprovado pelo proprietário
- **Contexto:** `d:\ANTIGRAVITY-PROJETOS\AutoFacil` reside dentro de `d:\ANTIGRAVITY-PROJETOS`, que possui um `package.json` e `node_modules` próprios.
- **Decisão:** Inicializar o repositório Git e o monorepo `automotive-platform` diretamente em `d:\ANTIGRAVITY-PROJETOS\AutoFacil`, preservando os três arquivos normativos originais intactos e copiando-os para `docs/implementation/`. Configurar `outputFileTracingRoot` e `turbopack.root` em `apps/web/next.config.ts` apontando para a raiz do monorepo para evitar vazamento de resolução de pacotes.

### ADR-002 — Drizzle Kit como Fonte Única de DDL e Driver `libsql` no FastAPI
- **Data:** 2026-12-11 | **Status:** Aprovado e validado na Etapa 01
- **Contexto:** O Plano 02 proíbe segunda ferramenta de migrations (como Alembic) e exige prova prática de integração Drizzle (TS) ↔ Turso/libSQL ↔ FastAPI (Python).
- **Decisão:** Adotar `drizzle-orm@0.45.4`, `drizzle-kit@0.31.11` e `@libsql/client@0.18.0` no workspace TS como fonte única de DDL, e `libsql==0.1.11` no Python 3.12 (`apps/api`). Durante os testes concorrentes no Windows (`ThreadPoolExecutor` com 4 workers), `libsql` local lançou `ValueError: database is locked` no modo `DELETE`; habilitamos `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000` e retry curto (`run_with_lock_retry`), resolvendo 100% das escritas concorrentes.

### ADR-003 — Better Auth + Plugin JWT/JWKS (`EdDSA` / `Ed25519`)
- **Data:** 2026-12-11 | **Status:** Aprovado e validado na Etapa 01
- **Contexto:** O Next.js executa Better Auth com adaptador Drizzle SQLite, enquanto o FastAPI valida tokens de forma stateless via JWKS.
- **Decisão:** Utilizar `better-auth@1.7.30` com `drizzleAdapter(..., { provider: "sqlite" })` e plugin `jwt()` usando `EdDSA` (`Ed25519`). Foi necessário incluir explicitamente as colunas `alg` e `crv` na tabela `jwks` do schema Drizzle para compatibilidade exata com `better-auth@1.7.30`. No FastAPI, `PyJWT[crypto]` aceita estritamente `EdDSA`, `RS256` e `ES256`, exigindo `exp`, `iss`, `aud` e `sub`.

### ADR-004 — Execução 100% Local na Etapa 01 (Sem Serviços Remotos/Pagos)
- **Data:** 2026-12-11 | **Status:** Aprovado pelo proprietário
- **Contexto:** Não há credenciais configuradas para GitHub, Turso Cloud ou Vercel neste ambiente.
- **Decisão:** Executar e comprovar toda a Etapa 01 localmente (`file:./.local/dev.db`, Git local em `feature/etapa-01-fundacao`, servidores locais no Playwright), mantendo configurações de CI (`.github/workflows/ci.yml`) e Vercel (`apps/web/vercel.json`, `apps/api/vercel.json`) prontas e documentando as validações remotas como pendências explícitas.

### ADR-005 — Complementos Técnicos Leves e Scaffolds Reservados
- **Data:** 2026-12-11 | **Status:** Aprovado pelo proprietário
- **Contexto:** Máquina local com 7,9 GB de RAM; Etapa 01 foca fundação tecnológica.
- **Decisão:** Adotar `Pydantic`, `Pytest`, `Ruff`, `Tailwind CSS v4`, `next-intl`, `openapi-typescript`/`openapi-fetch`, `Vitest` e `Playwright` (Chromium). Manter `apps/mobile` (Expo) e `services/*` (`media-worker-python`, `media-worker-node`, `background-jobs`) como scaffolds leves sem instalar binários pesados de ML (`rembg`/`opencv`/`onnxruntime`) ou SDKs nativos mobile até suas respectivas etapas.

### ADR-006 — Compatibilidade com Node.js v25.9.0 e ESLint 9.39.5
- **Data:** 2026-12-11 | **Status:** Verificado em execução
- **Contexto:** O ambiente possui `Node.js v25.9.0` (Current). `eslint@10.17.0` gerou conflito de peer dependency com plugins do `eslint-config-next@16.5.1` (`eslint-plugin-import`, `eslint-plugin-jsx-a11y`, `eslint-plugin-react` exigem `eslint <= 9`).
- **Decisão:** Manter `Node.js v25.9.0` (aprovado em todos os testes, builds e Playwright), fixar `eslint@9.39.5` em `apps/web`, configurar `allowBuilds` em `pnpm-workspace.yaml` para `pnpm@12.29.0` (`@parcel/watcher`, `@swc/core`, `esbuild`) e usar `vitest.workspace.ts` para `vitest@3.1.3`.

### ADR-007 — Biblioteca UI, Contraste Laranja WCAG AA e Dados Sintéticos da Etapa 02
- **Data:** 2026-12-12 | **Status:** Aprovado e validado na Etapa 02
- **Contexto:** A Etapa 02 exige identidade escura cinza grafite/laranja acessível, ícones consistentes, gráficos no dashboard, responsividade desktop/mobile e zero números fictícios apresentados como reais.
- **Decisão:** Adotar `lucide-react@1.90.0`, `clsx@2.1.1`, `tailwind-merge@3.7.3` e `recharts@3.11.3` (`react-is@19.3.1`). Como texto branco sobre `#FF6B00` possui contraste abaixo de 4.5:1 para texto normal, padronizar `#121416` (`--ap-accent-foreground`, razão `6.47:1`) em botões `#FF6B00` e disponibilizar `pickAccessibleForeground()` para personalização de Loja Própria. Todos os veículos e métricas usam selo explícito `Demo sintético`, imagens próprias sem marcas/placas em `apps/web/public/demo/`, e o Dashboard inclui alternância explícita para `Sem dados`.

### ADR-008 — BFF Autenticado no Next.js, Revogação via `session` e Isolamento Multi-Tenant (Etapa 03)
- **Data:** 2026-12-12 | **Status:** Aprovado e validado na Etapa 03
- **Contexto:** O frontend precisa consumir rotas protegidas do FastAPI sem expor JWT em `localStorage`, garantindo revogação imediata no logout e isolamento estrito entre organizações.
- **Decisão:** Adotar rotas BFF no Next.js (`/api/identity/*`) e Server Components usando `getSessionAndJwtFromHeaders`, que lê o cookie `HttpOnly` do Better Auth no servidor e emite JWT EdDSA curto encaminhado via `Authorization: Bearer`. No FastAPI, `require_active_user` valida o JWT via JWKS e confirma sessão ativa na tabela `session` (`401 session_revoked` pós-logout). Regras de negócio, papéis e entitlements são sempre consultados no banco (nunca aceitos de headers/payload do cliente). Em `APP_ENV=test` + `NOTIFICATIONS_TEST_MODE=true`, `sendResetPassword` grava em outbox sandbox em memória mesmo sob `next start` (`NODE_ENV=production`).

### ADR-009 — Vehicle Master Multi-Mercado, Proteção de VIN/Chassi e Fixture Autorizada (Etapa 04)
- **Data:** 2026-12-12 | **Status:** Aprovado e validado na Etapa 04
- **Contexto:** O Plano 01 exige separar unidade física de configuração técnica e mercado de origem (`BR`, `PY`, `JP` etc.), aceitar chassis não padronizados legítimos (ex.: JDM), nunca expor VIN/chassi integral por padrão e nunca inventar especificações ausentes enquanto APIs automotivas definitivas permanecem pendentes.
- **Decisão:** Modelar 12 tabelas de catálogo + `vehicles`/`vehicle_identifiers` via Drizzle (`0002_vengeful_robin_chapel.sql`). `vehicle_identifiers` armazena apenas `normalized_hash` (SHA-256 para unicidade) e `masked_value` (`9BR**********3456` / `NZE161-****765`), não persistindo nem retornando o identificador bruto. Dados de catálogo usam a fixture interna explicitamente rotulada `authorized_fixture_2026_12` (`license_status="authorized_fixture"`) com campos ausentes marcados `availability="unavailable"`, sujeitos a correção editorial auditada por `admin`.

### ADR-010 — Integração Remota Técnica (GitHub Privado + Turso Cloud `dev` + Vercel Preview Web/API)
- **Data:** 2026-12-12 | **Status:** Aprovado e validado ao vivo
- **Contexto:** Antes da Etapa 05, o proprietário optou por conectar o repositório privado no GitHub, o banco remoto Turso Cloud (`dev`) e os dois projetos independentes na Vercel para validar a comunicação ponta a ponta em ambiente técnico com dados sintéticos (sem lançamento comercial).
- **Decisão:** Publicar `apps/web` (`automotive-platform-web.vercel.app`) e `apps/api` (`automotive-platform-api.vercel.app`, runtime Python `3.12` via `uv.lock` + `libsql==0.1.11`, mantendo `services/media-worker-python` fora da Vercel) conectados ao Turso Cloud `dev` (`32` tabelas migradas via Drizzle + fixture seedada). Endurecer `packages/authentication/src/deployment-env.ts` e `apps/api/app/core/config.py` para ignorar URLs de loopback (`localhost`/`127.0.0.1`) e `APP_ENV=development` quando executando sob runtime `VERCEL`, exigindo `BETTER_AUTH_SECRET` forte (>= 32 chars) via *Environment Variables* sem fallback efêmero e mantendo `APP_ENV=staging`, `AI_PAID_CALLS_ENABLED=false`, `NOTIFICATIONS_TEST_MODE=true` e `PAYMENTS_TEST_MODE=true`.

### ADR-011 — AutoStudio: Pipeline Pillow Determinístico + Adaptador Plugável, Storage Híbrido e Créditos Sandbox (Etapa 05)
- **Data:** 2026-12-12 | **Status:** Aprovado e validado na Etapa 05 (`74f754a`)
- **Contexto:** A Etapa 05 exige processamento visual preservando 100% da carroceria real, anonimização de placas, 9 cenários showroom, remoção de EXIF, moderação multi-veículo, créditos com reserva atômica/restituição em falha e execução compatível com a Vercel (onde binários pesados como `rembg`/`onnxruntime`/`opencv-python` excedem limites de bundle e filesystem `/tmp` é efêmero) enquanto preserva `services/media-worker-python` desacoplado.
- **Decisão:** Centralizar o motor determinístico pure-`Pillow` (`pillow==11.3.0`) em `apps/api/app/modules/autostudio/pipeline.py` com protocolo `BackgroundSegmenter` (segmentação via flood fill a partir do perímetro mantendo `vehiclePreservationScore >= 9950`), re-exportado sem duplicação em `services/media-worker-python/worker/processor.py`. Persistir originais privados separadamente de derivados públicos aprovados via `MediaStorage` híbrido (`.local/media/` em dev/CI e tabela `media_blobs` sob runtime `VERCEL` até conexão R2). Gerenciar créditos sandbox em `credit_accounts` + `credit_reservations` + `credit_ledger` imutável com idempotência e restituição integral em falha técnica simulada (`simulate_failure` bloqueado em `production`). Desabilitar rate limit interno do Better Auth apenas quando `APP_ENV=test` (convertido para `staging` na Vercel) para permitir múltiplas suítes Playwright E2E no mesmo servidor local sem falsos `429`.

### ADR-012 — Marketplace Controlado, Gateway de Intenção IA Sandbox, Match Score e TCO Anti-Duplicidade (Etapa 06)
- **Data:** 2026-12-12 | **Status:** Aprovado e integrado na Etapa 06 (`4f42639`)
- **Contexto:** A Etapa 06 exige publicação pública controlada vinculada a rascunho pronto do AutoStudio sem expor mídia ou localização privada, busca por linguagem natural/voz sem consumir APIs pagas externas em desenvolvimento/staging, comparação sem misturar anúncio real com catálogo técnico e calculadora TCO sem distorcer o custo somando o preço de compra sobre a depreciação.
- **Decisão:** Exigir rascunho `ready` do AutoStudio, zero casos de moderação em aberto e ao menos 1 versão `public_approved` para publicar via `POST /api/v1/marketplace/publish` com idempotência e `approximate_location_only=true` obrigatório para `private_seller`, bloqueando leitura de `original_private` no endpoint público de mídia (`HTTP 403`). Implementar `apps/api/app/modules/marketplace/intent_parser.py` como parser determinístico no gateway respeitando `AI_PAID_CALLS_ENABLED=false` (`paidCallBlocked=true`) com registro auditável em `buyer_intents` e `ai_usage_events`. Implementar `Vehicle Match Score` explícito (regras eliminatórias + critérios ponderados + aviso não-mecânico) e calculadora TCO (`excludesPurchasePriceFromSum=true`) calculando combustível, manutenção, seguro, impostos e depreciação sem somar o valor de aquisição ao total de propriedade.

### ADR-013 — Comercialização Sandbox, Mesa de Negócios Simples, B2B Isolado e Chat por Polling (Etapa 07)
- **Data:** 2026-12-12 | **Status:** Aprovado e integrado na Etapa 07 (`a7db34b`)
- **Contexto:** A Etapa 07 exige monetização em modo sandbox (sem provedor financeiro definitivo nem disparo externo real), controle estrito de vigência (relógio do pacote particular só começa na publicação; assinatura PRO permite anúncios ilimitados sem liberar IA ilimitada; vencimento bloqueia novas publicações), Mesa de Negócios sem contraproposta/leilão/aceite automático e com privacidade absoluta do limiar do vendedor, permutas B2B restritas a lojas e chat compatível com Vercel serverless.
- **Decisão:** Modelar 17 tabelas em `packages/database/src/schema/commercial.ts` (`0005_little_jigsaw.sql`, 74 tabelas totais). Validar webhooks sandbox via HMAC-SHA256 (`HTTP 401` em assinatura inválida) e deduplicar por `payment_webhook_events.provider_event_id`. Manter `publication_orders.published_at = NULL` até consumo em `publish_draft`, bloquear novas publicações de `independent_pro`/`dealer` quando todas as assinaturas existentes estiverem expiradas e conceder franquia finita de créditos de IA via `credit_ledger`. Separar `OfferBuyerRead` de `OfferSellerRead` para nunca vazar `minInterestingAmountMinor` ou `metPrivateThreshold`, restringir `PATCH /offers/{id}` e `PATCH /exchanges/proposals/{id}` exclusivamente a `viewed|archived`, isolar `/api/v1/exchanges/b2b*` para membros `dealer` ativos e implementar chat interno em `conversations`/`messages` via polling incremental (`?after=`) sem depender de WebSocket persistente em serverless.

### ADR-014 — AutoPassport Permanente, Queda de Km Não-Acusatória, Manuais Autorizados e Oficinas sem Custódia (Etapa 08)
- **Data:** 2026-12-12 | **Status:** Aprovado e integrado em `develop` e `main` (`f1f59c3`)
- **Contexto:** A Etapa 08 exige passaporte permanente por unidade física (preservado entre donos sem expor identidade do proprietário anterior), registro de odômetro com revisão técnica em queda de km sem acusação automática de fraude, projeção de manutenção por km/tempo sem inventar intervalos quando não há manual autorizado, comparação de orçamentos de oficinas com pagamento direto fora da plataforma e comprovação automática após atendimento concluído.
- **Decisão:** Modelar 13 tabelas em `packages/database/src/schema/garage-service.ts` (`0006_flawless_lester.sql`, 87 tabelas totais). Isolar `ownership_links` preservando `vehicle_history_events` e `maintenance_records` sem gravar e-mail/nome de proprietários anteriores nos eventos públicos (`previousOwnerIdentityProtected=true`). Sinalizar `rollback_review_flagged=1` quando `reading_km < max_prev_reading_km` mantendo revisão não-acusatória. Vincular `manual_editions` e `maintenance_rules` exclusivamente às configurações autorizadas da fixture Vehicle Master, retornando `unavailable_no_authorized_manual` quando ausentes e `unconfirmed_no_proof` quando não houver comprovante (`documented`/`partner_verified`/`inspected`). Restringir cadastro de oficinas a organizações `workshop` (`403` caso contrário) e registrar `maintenance_records` (`partner_verified`) automaticamente na conclusão do agendamento pela oficina.

### ADR-015 — AutoParts Connect: Busca sem Lead, Distribuição Regional Igualitária sem Estoque e Sem Avaliações Públicas (Etapa 09)
- **Data:** 2026-12-12 | **Status:** Implementado e validado localmente na Etapa 09
- **Contexto:** A Etapa 09 exige busca inteligente de autopeças (texto, código OEM, voz e foto em modo sandbox quando `AI_PAID_CALLS_ENABLED=false`) sem gerar leads ou expor contato durante a pesquisa, distribuição autorizada única para todos os fornecedores compatíveis da região independentemente de plano ou de terem catálogo cadastrado, cotações estruturadas comparáveis com pagamento direto ao fornecedor e registro de vendas declaradas — proibindo controle de estoque e avaliações/estrelas públicas para lojas de autopeças.
- **Decisão:** Modelar 14 tabelas em `packages/database/src/schema/autoparts.ts` (`0007_dapper_komodo.sql`, 101 tabelas totais). Garantir em `POST /api/v1/parts/search` resposta determinística com `leadGenerated=false` e `paidCallBlocked=true` (zero inserções em `parts_requests`/`parts_leads`). Na criação autorizada (`POST /api/v1/parts/requests`), selecionar todos os `parts_suppliers` ativos compatíveis por país + cidade + categoria (ou sem restrição de categoria), incluindo explicitamente fornecedores com `has_optional_catalog=0`, gerando 1 `parts_leads` único por fornecedor elegível (`0` para cidades/países divergentes). Expor `publicReviewsDisabled=true` e `inventoryTrackingDisabled=true` em todos os retornos, restringir cadastro de fornecedor a organizações `parts_supplier` (`403` caso contrário) e calcular KPIs do fornecedor exclusivamente sobre leads recebidos, cotações enviadas e `parts_sales_reports` declarados.

### ADR-016 — Módulo QR Code Permanente, Equipe Comercial Desacoplada e Fichas PDF Locais
- **Data:** 2026-12-12 | **Status:** Implementado na branch `feature/qr-code-sharing-sellers`
- **Contexto:** Era necessário integrar anúncios digitais com a visita física em lojas através de QR Codes permanentes que não invalidassem após trocas de preço/vendedor, fichas imprimíveis individuais/em lote sem serviços externos pagos, gestão comercial de vendedores separada de contas Better Auth, cadeia de fallback no WhatsApp e métricas por origem/vendedor/loja.
- **Decisão:** Estender `listings` com `public_id` imutável (`AF-XXXXXXXX`) servindo `/v/{publicId}` e adicionar 5 tabelas aditivas em `packages/database/src/schema/qr-sellers.ts` (`0012_curious_susan_delgado.sql`, 144 tabelas totais). Separar `store_sellers` de `user` (permitindo cadastro prévio e vinculação tardia via convite), parametrizar limites na matriz `plan_features` (`commercial_sellers`) e registrar `seller_id` diretamente em `listing_events` para preservar atribuição histórica após transferências. Adotar geração 100% local e gratuita no frontend com `qrcode@1.5.4` (MIT) para PNG/SVG e `jspdf@4.2.1` (MIT) via import dinâmico client-side para PDFs (Modelos A/B/C/D e lote consolidado), mantendo `AI_PAID_CALLS_ENABLED=false` e links Click to Chat (`https://wa.me/...`) sem API paga.

---

## 2. Pendências Comerciais e Técnicas em Aberto (Não Decididas)

As pendências abaixo permanecem abertas conforme Planos 01, 02 e 03 e **não** devem ser decididas unilateralmente pelos agentes:

1. Nome comercial definitivo e logotipo oficial da plataforma.
2. Preços, durações de pacotes para particulares, valores de assinaturas modulares (lojas/autopeças/oficinas/PRO) e tabela de créditos.
3. Política jurídica e autoral para manuais técnicos e documentos veiculares.
4. Seleção definitiva e licenciamento das APIs automotivas (cobertura Brasil, Paraguai e importados do Japão).
5. Provedores regionais de pagamento da plataforma (Brasil e Paraguai), regras exatas de vencimento/cancelamento/retirada e provedor de e-mail transacional.
6. Modelo jurídico e remuneração de seguros (Brasil e Paraguai) com corretora parceira habilitada (Modelo B → Modelo C).
7. Infraestrutura dedicada de produção para workers pesados (Rembg/OpenCV/Sharp) e fila distribuída (QStash/Redis vs alternativa).
8. Política formal de retenção, RPO/RTO, backup/restore e adequação LGPD (Brasil) + legislação paraguaia.
9. Modelo definitivo de detecção/anonimização de placas e moderação visual (Etapa 05).
10. Contratação/verificação de plano comercial da Vercel e publicação das lojas mobile após homologação Web.
