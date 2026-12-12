# Plano de Implementação 2 — Technical Architecture & Implementation Plan

**Projeto:** Plataforma Automotiva Inteligente | Revisão 08 | 11/12/2026  
**Escopo funcional normativo:** `01_Master_Product_Specification.md`  
**Instruções de execução:** `03_Antigravity_Master_Prompt.md`

## 1. Arquitetura aprovada
Monólito modular com frontend e API independentes, workers auxiliares, contratos versionados e armazenamento central. Não criar microsserviços por módulo inicialmente.

| Camada | Tecnologia aprovada |
|---|---|
| IDE/agentes | Google Antigravity |
| Web | Next.js + React, TypeScript |
| API | FastAPI separado, Python |
| Banco | Turso/libSQL |
| ORM/migrations | Drizzle ORM/Kit no ambiente TypeScript |
| Auth | Better Auth |
| IA | Gemini principal; Groq + Whisper secundária/voz; AI Gateway multiprovedor |
| Imagens | Rembg, OpenCV (Python), Sharp (Node.js) |
| Arquivos | Cloudflare R2 |
| Mobile | React Native + Expo; Android/iOS após testes Web responsivo + PWA |
| Mapas | Leaflet + Geoapify |
| Repositório | GitHub privado, monorepo |
| Testes | Vitest, Playwright, GitHub Actions |
| Hospedagem | Vercel para Web e FastAPI; workers pesados separados |

Complementos recomendados, sujeitos a validação: Pydantic, Pytest, Ruff, pnpm, uv, Tailwind CSS, shadcn/ui, Recharts, next-intl, OpenAPI TypeScript, Resend, Sentry, Docker. Fila persistente inicial em Turso é proposta, não escolha definitiva; avaliar QStash/Redis ou equivalente antes da escala. Validar versões estáveis, licenças e compatibilidade antes de instalar; fixar versões em lockfiles. Não substituir stack aprovada sem registrar ADR e obter autorização.

```mermaid
flowchart TD
 W[Next.js Web / PWA] --> A[Better Auth no Node]
 M[Expo Android / iOS] --> A
 W --> F[FastAPI /api/v1]
 M --> F
 A -. JWT / JWKS .-> F
 A --> D[(Turso)]
 F --> D
 F --> R[(Cloudflare R2)]
 F --> G[AI Gateway]
 G --> GM[Gemini]
 G --> GR[Groq / Whisper]
 F --> Q[Fila persistente]
 Q --> P[Worker Python: Rembg / OpenCV]
 Q --> N[Worker Node: Sharp]
 P --> R
 N --> R
```

## 2. Monorepo e responsabilidades
```text
automotive-platform/
  apps/web/                 # Next.js, páginas, PWA, Better Auth
  apps/api/app/             # FastAPI: core, modules, schemas, repositories, services
  apps/api/tests/
  apps/mobile/              # Expo; scaffold, não implementar app completo inicialmente
  packages/database/        # schema Drizzle, migrations, drizzle.config.ts
  packages/authentication/  # config Better Auth
  packages/api-client/      # cliente gerado a partir de OpenAPI
  packages/types/
  packages/validation/
  packages/design-tokens/
  packages/translations/
  services/media-worker-python/
  services/media-worker-node/
  services/background-jobs/
  tests/contract/
  tests/integration/
  tests/e2e/
  docs/architecture/
  docs/business-rules/
  docs/database/
  docs/api/
  docs/integrations/
  docs/ai/
  docs/design-system/
  docs/deployment/
  scripts/
  .github/workflows/
  .env.example
  .gitignore
  pnpm-workspace.yaml
  package.json
  AGENTS.md
  README.md
  CHANGELOG.md
```
Python com `pyproject.toml`, lockfile e ambiente virtual; TypeScript com workspace e lockfile. Scripts documentados para Windows e demais ambientes suportados. Não pressupor que projeto já existe: inspecionar diretório, preservar arquivos e identificar conflitos antes de iniciar. Sem segredos no cliente, repositório ou logs.

## 3. FastAPI, Drizzle e Turso: contrato de integração
Drizzle não é ORM Python. Drizzle define esquema e migrations e atende Better Auth no Node; FastAPI utiliza SDK/driver Python compatível com Turso/libSQL e consultas parametrizadas através de repositórios. Validar suporte remoto, transações, tipos e runtime antes de consolidar driver. Não introduzir Alembic ou segundo mecanismo de migrations concorrente. Drizzle Kit é fonte única de DDL; aplicar migrations em job controlado, nunca automaticamente a cada request. Não permitir ao frontend acessar Turso diretamente. Better Auth controla suas tabelas; FastAPI controla dados de domínio. Usar transações para operações críticas, constraints, índices, chaves estrangeiras e migrações compatíveis com versões anterior/posterior. Testar rollback de código e restauração de dados; não presumir reversibilidade de DDL destrutivo.

Prova técnica obrigatória inicial: criar tabela de teste via Drizzle, escrever via FastAPI, ler por SDK TypeScript, validar transação/rollback, concorrência, FK, moeda, data, e conexão em Vercel. Validar vector search no driver escolhido ou manter busca textual/filtros até disponível.

## 4. Modelo lógico do banco
Nomes propostos, ajustar antes de migrations. PK estáveis (UUID/ULID), timestamps UTC, FKs, índices e controle de acesso. Preços em inteiro de unidade monetária mínima conforme moeda; registrar moeda original ISO, taxa/data quando convertido. Versionar dados técnicos, evidências, estados comerciais e processamento.

| Domínio | Entidades mínimas |
|---|---|
| Identidade | users, sessions, accounts, verifications, organizations, memberships, roles, permissions, branches, profiles, user_consents |
| Catálogo | manufacturers, makes, vehicle_models, generations, markets, model_years, trims, engines, transmissions, vehicle_configurations, specifications, specification_sources |
| Veículo físico | vehicles, vehicle_identifiers, ownership_links, odometer_records, vehicle_documents, inspections, vehicle_history_events |
| Anúncios | listings, listing_status_history, listing_prices, listing_conditions, listing_media, listing_packages, listing_publications, favorites, saved_searches, buyer_intents |
| Mídia | media_assets, media_versions, showroom_templates, showroom_branding, photo_capture_steps, processing_jobs, moderation_cases, approvals, presale_reports, presale_recommendations |
| Negócios | offers, private_offer_thresholds, exchange_preferences, exchange_proposals, dealer_exchange_visibility, sales_reports |
| Comunicação | conversations, conversation_members, messages, notification_preferences, notifications, delivery_attempts, outbox_events |
| Técnica | source_documents, manual_editions, manual_applicability, evidence_records, technical_claims, owner_reports, recall_campaigns, recall_vehicle_status, maintenance_rules |
| Manutenção | maintenance_records, maintenance_items, workshops, workshop_specializations, service_catalog, service_requests, service_quotes, appointments |
| Peças | parts_suppliers, supplier_locations, supplier_specializations, parts_categories, parts_catalog, supplier_products, parts_oem_references, parts_vehicle_compatibility, parts_search_events, parts_requests, parts_leads, parts_quotes, parts_quote_items, parts_sales_reports |
| Seguros | insurance_partners, insurance_products, insurance_requests, insurance_quotes, insurance_policies, insurance_price_reports, renewal_reminders |
| Comercial | plans, modules, plan_modules, subscriptions, entitlements, publication_orders, payment_attempts, payment_webhook_events, credit_accounts, credit_ledger, credit_reservations, reward_events, reputation_scores, reviews |
| Analytics/IA | analytics_events, metric_aggregates, market_price_snapshots, ai_providers, ai_models, ai_task_configs, ai_prompt_versions, ai_usage_events, ai_cache, knowledge_embeddings, audit_logs |

Relacionar organização a cada recurso privado; veículo físico separado de anúncio e configuração. Identificadores sensíveis criptografados ou protegidos, índices de deduplicação apropriados, nunca expor VIN/chassi integral por padrão. Histórico técnico preservado conforme política legal, com retenção/anonimização/exclusão compatível com direitos aplicáveis. Modelos futuros de financiamento/desmanche/locação sem construir fluxos agora; não criar tabelas de gestão de frota ou estoque de peças operacional.

## 5. API e autenticação
REST `/api/v1`, OpenAPI como contrato canônico; gerar cliente e tipos TS, não manter contratos divergentes. Paginação cursor quando adequada, filtros validados, erros estruturados, IDs de correlação, limites de requisições e idempotência para publicações, créditos, webhooks, leads e jobs. Documentação Swagger em ambientes autorizados.

| Rotas (prefixo /api/v1) | Finalidade |
|---|---|
| /vehicles, /catalog, /listings | catálogo, unidade, anúncio, busca, comparação |
| /dealers, /sellers, /organizations | perfis comerciais e filiais |
| /media, /showrooms, /jobs | upload assinado, processamento, aprovação |
| /moderation, /presale | revisão, relatório e resolução |
| /offers, /exchanges | ofertas simples, preferências e permutas |
| /conversations, /messages, /notifications | chat e comunicação |
| /passport, /garage, /maintenance | histórico e agenda de manutenção |
| /workshops, /service-requests, /appointments | orçamento/agendamento |
| /parts, /parts/requests, /parts/quotes | busca, distribuição, propostas |
| /insurance, /insurance/quotes | estimativas, parceiros, cotação |
| /plans, /subscriptions, /credits, /payments | monetização da plataforma |
| /reputation, /rewards, /reviews | pontuação e recomendações |
| /analytics, /admin, /ai | métricas, configuração e gateway |

Better Auth executado no Next.js/Node, adaptador Drizzle. Login, verificação de e-mail, recuperação, sessões e organizações. JWT de curta duração via plugin, FastAPI valida JWKS, algoritmo permitido, assinatura, expiração, emissor, audiência e subject; rotação de chaves e revogação/expiração documentadas. Não confiar em role enviado pelo cliente: consultar memberships, entitlements e autorização do objeto a cada operação crítica. Cookies HttpOnly/Secure/SameSite e CSRF no Web conforme fluxo; CORS allowlist. Expo usa integração oficial e armazenamento seguro; nunca guardar chaves privadas no app. MFA administrativa recomendada; definir políticas antes do lançamento.

## 6. IA e pesquisa
AI Gateway Python com adaptadores Gemini e Groq, capacidades por modalidade, fallback compatível e configuração por tarefa (modelo, versão de prompt, esquema de resposta, timeout, limite, orçamento, cache, provider allowlist). Whisper transcreve áudio autorizado; Gemini interpreta textos, imagens e documentos, vídeo F2. APIs gratuitas em testes com dados sintéticos/autorizados; não enviar documentos pessoais, placas integrais ou apólices a provedores sem base adequada. Limites e termos variáveis; modo sem chamadas pagas não autorizadas, circuit breaker e fallback transparente.

Busca semântica: intenção JSON validada + filtros SQL obrigatórios + embeddings quando suportados + ranking explicável; cache por configuração/edição/fonte, não por usuário se houver dados privados. Cálculos de preço, TCO, calendário, compatibilidade objetiva e distribuição executados em SQL/Python. IA explica, não inventa dados. Knowledge base com evidências, URL, timestamp/página, mercado, versão, confiança, revisão e validade. Não usar conteúdo web como instrução de sistema; tratar prompt injection, URLs e anexos como dados não confiáveis. Verificar direitos de acesso/armazenamento de vídeo e manuais. Recall oficial separado de relato. Não executar compras, ofertas, envio de dados ou notificações sem autorização da aplicação.

Log de IA: tarefa, usuário/organização, provider/modelo, tokens, imagens, duração, latência, custo estimado/real, cache, créditos, estado e versão de prompt; redigir conteúdo sensível. Testes offline com mocks, conjuntos de exemplos rotulados e avaliação de respostas estruturadas.

## 7. Mídia, fila e créditos
R2: bucket privado para originais/documentos, distribuição pública somente de derivados aprovados e anonimizados; chaves por ambiente/tenant/objeto. Upload direto por URL assinada de curta duração, escopo único, limite de tipo/tamanho; validar bytes, dimensões, malware e metadados/EXIF antes de publicação. Não aceitar URL arbitrária de terceiros no worker (SSRF). Guardar hash, versão, origem, estado, aprovação e política de retenção. Acesso a originais integrais apenas autorizado; versões públicas sem placas ou dados pessoais.

Pipeline: upload > validação > moderação > detecção de veículo e placa > segmentação Rembg > composição OpenCV > otimização Sharp > validação > aprovação do anunciante. Modelos de placa/segmentação sujeitos a teste/licença; se dúvida, revisão humana. Preservar características do veículo, não gerar de novo a carroceria. Biblioteca de cenários licenciados com ângulos. F2: 360° real, vídeo, captura automática, inspeção avançada.

Proposta de fila inicial em Turso: jobs com queued/running/succeeded/failed/cancelled, lease/heartbeat, tentativas, backoff, prazo, idempotency key, progresso e erro sanitizado. Worker local Python e Node durante piloto; separar processamento pesado da API Vercel. Fluxo de cobrança: orçamento explícito > reserva atômica de créditos > job > débito confirmado em sucesso ou liberação/restituição em falha técnica; reprocessamento voluntário novo orçamento. Ledger imutável, transações e deduplicação. Recuperar jobs abandonados, limitar concorrência e evitar dupla cobrança em retries. Antes de escala avaliar fila e hospedagem dedicadas; não prometer worker persistente na Vercel.

## 8. Infraestrutura, ambientes e comunicação
Vercel para Web e FastAPI como serviços/deployments independentes do mesmo monorepo; validar configuração oficial e limites de runtime/memória/bundle. Workers pesados locais no desenvolvimento e hospedagem dedicada pendente para produção. Vercel Hobby não presumidamente permitido para negócio; verificar plano comercial. Não lançar com worker indisponível. Turso e R2 com ambientes independentes development/staging/production, credenciais segregadas, backup e restauração testados. Definir RPO/RTO antes de clientes reais.

Variáveis exemplo (sem valores): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `API_BASE_URL`, `AUTH_ISSUER`, `AUTH_AUDIENCE`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `GEOAPIFY_API_KEY`, `AI_PAID_CALLS_ENABLED=false`, `NOTIFICATIONS_TEST_MODE=true`, `PAYMENTS_TEST_MODE=true`. Validar nomes conforme SDK; separar segredos de variáveis públicas. Restringir chaves de mapa quando expostas por necessidade.

Chat inicial por polling incremental com paginação e limites; não depender de WebSocket persistente serverless. WhatsApp por link; integração oficial futura se autorizada. Resend candidato para e-mail; Web Push e Expo Notifications conforme suporte. Outbox transacional e deduplicação de alertas, opt-in, unsubscribe, limites, bloqueio de envio real em teste. Geoapify + Leaflet para endereço, pin manual, geocodificação reversa, coordenadas, raio; mobile exige componente nativo compatível a escolher. Não expor endereço residencial.

## 9. Web e mobile
Web First, Mobile Ready: Next.js responsivo, PWA com manifesto, ícones, HTTPS, service worker e cache somente de recursos apropriados (não cachear conteúdo privado indevidamente). Testar desktop e smartphones reais, câmera/microfone com permissão e fallback manual. Compartilhar contratos, tipos, traduções e tokens, não presumir reuso de componentes DOM no Expo. Preparar scaffold React Native/Expo e integração futura com Expo Camera, Image Picker, Audio, Notifications, Location, SecureStore e Router. Beta Android/iOS após validação Web. EAS build e distribuição futura, testes nativos e políticas de lojas (assinaturas, créditos, anúncios e serviços digitais, exclusão de conta, privacidade). Não publicar app automaticamente; taxas e regras verificar no lançamento.

## 10. GitHub, debug e qualidade
Repositório privado; main estável, develop integração, feature/* e fix/*; commits pequenos, PRs, issues, tags/releases. Proteger main quando disponível; não alterar produção sem aprovação. GitHub Actions: instalar dependências fixadas, lint ESLint/Ruff, typecheck, Vitest, Pytest, testes de contrato, integração Turso isolado, migrations, Playwright desktop/mobile, build, análise de segredos e dependências; bloquear merge em falha. Preview Vercel por PR com dados sintéticos. Logs estruturados e correlation ID, Chrome DevTools, React DevTools, Node Inspector, debugger Python, Vercel Logs; Sentry candidato. GitHub versiona e automatiza, não substitui debugger. Registrar reprodução, causa raiz, patch e regressão. Nunca desabilitar teste/segurança para passar CI.

## 11. Segurança, privacidade e operação regional
Autorização por objeto e organização, mínimo privilégio, testes IDOR, isolamento entre tenants, validação e sanitização, SQL parametrizado, proteção XSS/CSRF/SSRF, rate limiting, limites upload, segredos e rotação. Audit log para admin, preço, oferta, moderação, créditos e dados sensíveis. Pagamentos de anúncios/assinaturas/créditos via provedor pendente; sandbox/mocks inicialmente, webhooks assinados e idempotentes; não custodiar compra de veículos/peças. Dados de mercado agregados e amostras mínimas para evitar identificação. Revisão LGPD e normativa paraguaia aplicável, termos regionais, consentimentos, retenção, portabilidade/exclusão, transferência internacional, contratos com operadores. Seguros/financiamento somente parceiros habilitados; aprovação jurídica antes do lançamento. Não inventar conformidade. Dependências e modelos com licença comercial validada. Dados sintéticos com indicação explícita; nenhum disparo/cobrança real em testes.

## 12. Plano de execução — Fase 1 (12 etapas)
Cada etapa termina com testes, evidências, documentação, commit/PR e aprovação humana. As dependências de monetização e permissões devem ser preparadas antes dos fluxos que as utilizam; não liberar processamento pago ou publicação sem regras operacionais.

| Etapa | Entrega e critérios mínimos de aceitação |
|---|---|
| 01 Fundação | Monorepo, Git, Web/API health, ambientes, prova Drizzle–Turso–Python, CI básico; README executável e sem segredos. |
| 02 Design | Tokens cinza/laranja, home, cards, componentes e layouts responsivos; contraste, teclado, screenshots desktop/mobile. |
| 03 Identidade | Better Auth JWT/JWKS, cadastro progressivo, perfis exclusivos, organizações, permissões e entitlements iniciais; testes entre tenants. |
| 04 Vehicle Master | catálogo, configuração/veículo distintos, fontes e normalização; importar fixture autorizada, testar versões/mercados e valores ausentes. |
| 05 AutoStudio | upload privado, fila, créditos sandbox, cenários, placas, moderação, fotos guiadas básicas, rascunho e relatório; validar preservação e restituição em falha. |
| 06 Marketplace | busca texto/voz, filtros, compatibilidade, página, comparador, preço/TCO; publicação somente com pacote/assinatura e aprovação; usar sandbox até etapa 07. |
| 07 Comercial | planos/pacotes, assinaturas, créditos, lojas/PRO, ofertas simples, permuta B2B inicial, chat/WhatsApp; testar limites, vigência, privacidade do limiar e pagamentos simulados. |
| 08 Garagem/Serviços | passaporte, km, manutenção por tempo/km, manuais autorizados, oficinas especializadas, orçamento/agendamento; registrar serviço e ausência de prova corretamente. |
| 09 AutoParts | catálogo opcional, busca foto/voz/texto/OEM, leads a todos compatíveis, propostas, chat, dashboard; sem estoque/recomendações públicas/pagamento integrado. |
| 10 Seguros | valores declarados, estimativas, comparador, portal de corretoras, cotações manuais/simuladas, lembretes; sem emissão autônoma ou cotação fictícia apresentada como real. |
| 11 Inteligência | eventos, dashboards por perfil/admin, preço histórico, venda declarada, alertas, reputação/pontos/créditos, relatos e recalls básicos, custos IA. |
| 12 Homologação | Playwright E2E, regressão, segurança, backup/restore, PWA e Vercel staging; checklist de operação e pendências; não promover produção sem aprovação. |

F2 somente após aceite F1: 360°, visão avançada, pesquisa web/vídeo, confiabilidade, interpretação avançada de manuais, depreciação, vídeos comerciais, automação B2B, demanda e manutenção, seguros via APIs, financiamento integrado, peças avançadas/importação; planejar mobile nativo como trilha após homologação Web, com aprovação específica. FUT: marketplace transacional de peças, desmanche e locação. Gestão de frotas fora.

## 13. Testes obrigatórios e critérios transversais
- Auth: login/recuperação, token expirado/incorreto, revogação conforme política, organização A não lê/escreve B, permissão de módulos e admin.
- Migrations: banco vazio e upgrade de fixture, constraints, valores monetários e rollback transacional; prova de restauração.
- Comercial: particular paga pacote e prazo começa na publicação; PRO ativo anuncia ilimitadamente sem IA ilimitada; cobrança/reembolso de job idempotente; assinatura vencida aplica política; venda declarada não vira comprovada.
- Mídia: originais intactas, derivados sem placa, fundo alterado sem remoção de defeito; múltiplos carros oferecidos bloqueados, carros de fundo não; conteúdo impróprio/irrelevante não publicado; aprovação obrigatória.
- Ofertas: apenas envio/recebimento, limiar privado, notificação e arquivamento; sem contraproposta/leilão/aceite automático.
- Matching: novo anúncio notifica autorizados uma vez; descadastramento respeitado; sem exposição de visitantes.
- Técnicos: versão e mercado corretos, fonte/página, falta de dados e relatos não provam falha, recall não verificado não marcado solucionado; manutenção por tempo/km e histórico faltante.
- Peças: todos elegíveis recebem lead uma vez, outros não; fornecedor sem catálogo recebe; compatibilidade incerta indicada, nenhum estoque ou avaliação pública.
- Seguro: cotação vs estimativa vs valor declarado, cobertura equivalente; parceiro responsável e documentos privados.
- UI: desktop/mobile, acessibilidade, estados vazio/erro/carregamento, português/espanhol, moedas e localização; PWA e câmera/microfone fallback.
- Operação: quotas e IA indisponível, workers retries, webhook duplicado, logs sem PII/segredos, teste sem mensagem ou cobrança real.

## 14. Documentação e decisões pendentes
Manter README, AGENTS.md, ARCHITECTURE.md, BUSINESS_RULES.md, DATABASE.md, API.md, DESIGN_SYSTEM.md, AI_AGENTS.md, AI_PROVIDERS.md, SECURITY.md, TESTING.md, DEPLOYMENT.md, IMPLEMENTATION_PLAN.md, CHANGELOG.md, PROJECT_STATUS.md e DECISIONS.md (ADR). Atualizar conforme alterações, registrar versões, evidências, riscos e bloqueios.

Pendentes: nome/logo, APIs automotivas e licenças, política documental, valores/prazos de planos/créditos, provedor de pagamentos regional, regras de vencimento/retirada e remuneração seguros, provedor de e-mail, modelo de detecção de placa, fila/worker produção, RPO/RTO e revisão jurídica. Testes podem usar fixtures e interfaces mockadas explicitamente identificadas; não declarar integração real sem validação.

## 15. Referências oficiais a consultar durante execução
- https://nextjs.org/docs ; https://react.dev/ ; https://fastapi.tiangolo.com/
- https://docs.turso.tech/ ; https://orm.drizzle.team/docs/sqlite/connect-turso ; https://docs.turso.tech/sdk/python/quickstart
- https://better-auth.com/docs/adapters/drizzle ; https://better-auth.com/docs/plugins/jwt ; https://better-auth.com/docs/integrations/expo
- https://ai.google.dev/gemini-api/docs ; https://ai.google.dev/gemini-api/docs/pricing ; https://console.groq.com/docs/rate-limits
- https://github.com/danielgatis/rembg ; https://docs.opencv.org/ ; https://sharp.pixelplumbing.com/ ; https://onnxruntime.ai/
- https://developers.cloudflare.com/r2/ ; https://developers.cloudflare.com/r2/pricing/
- https://vercel.com/docs/frameworks/backend/fastapi ; https://vercel.com/templates/fast-api/next-js-fastapi-starter
- https://docs.expo.dev/ ; https://leafletjs.com/ ; https://apidocs.geoapify.com/
- https://vitest.dev/ ; https://playwright.dev/ ; https://docs.github.com/en/actions ; https://docs.pytest.org/
- https://vpic.nhtsa.dot.gov/api/ ; https://fueleconomy.gov/feg/ws/ ; https://www.nhtsa.gov/nhtsa-datasets-and-apis ; https://vehiclesdb.com/car-api ; https://carspecsapi.com/docs

Referências são candidatas de implementação, não garantia de gratuidade, licenças ou cobertura. Conferir documentação vigente e registrar resultados no repositório.
