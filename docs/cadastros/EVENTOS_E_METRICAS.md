# EVENTOS_E_METRICAS.md — Instrumentação Analítica Inicial

**Última atualização:** 2026-12-12 (Marco 1)

## 1. Tabelas Instrumentadas desde o Marco 1

### 1.1 `listing_events`
Registra interações reais sobre anúncios sem inventar métricas ou presumir conversas externas:
- `view`: visualização da página do anúncio (`/marketplace/[listingId]`).
- `favorite`: adição aos favoritos.
- `share`: compartilhamento do anúncio.
- `compare`: inclusão em comparação.
- `whatsapp_click`: clique autenticado no botão WhatsApp (`ActiveUserDep` obrigatório; registra intenção de contato, **não** conversa confirmada).
- `offer_submitted`: envio de proposta formal por usuário com `identity_verified`.
- `financing_simulated`: simulação matemática executada por usuário autenticado.
- `listing_closed`: encerramento explícito (`sold` ou `withdrawn`).

### 1.2 `search_events`
Registra automaticamente buscas executadas no Marketplace (`GET /api/v1/marketplace/listings`, `POST /api/v1/marketplace/search/intent`, `POST /api/v1/ai/voice-intent`):
- `query_text`, `filters_json`, `results_count`, `is_zero_results` (`1` quando `results_count == 0`), `search_mode` (`structured` | `ai_text` | `ai_voice`), `country_code`, `actor_user_id` (nulo para visitante), `created_at` (UTC).

### 1.3 `store_events`, Funil CRM & Métricas de Estoque (Marco 3)
- `store_events`: registra eventos de vitrine comercial (`store_view`, `branch_map_click`, `whatsapp_click`, `share`) por `organization_id`, `branch_id` e `seller_user_id`.
- **CRM WhatsApp (`crm_leads`, `crm_activities`):** cliques no botão WhatsApp são registrados como atividade `whatsapp_click` e incrementam `whatsapp_click_count` **sem** presumir conversa confirmada (`contact_confirmed` é etapa explícita registrada manualmente).
- **Indicadores consolidados (`/api/v1/inventory/dashboard`):** combina permanência em estoque (24h exatas em UTC), faixas de aging (`0–30`, `31–60`, `61–90`, `90+`), CTR de anúncios (`whatsapp_clicks / views`), buscas sem resultado e faturamento/margem declarados (restritos a membros com `finance.view`).

### 1.4 Eventos QR Code, Compartilhamento e Métricas Comerciais (Veículo, Vendedor e Loja)
- **Origens suportadas (`source` em `listing_events` e `listing_share_links`):** `qr_vehicle`, `dealer_share`, `seller_share`, `whatsapp`, `social`, `internal_search`, `direct` e `campaign`.
- **Anti-bot, deduplicação e preservação histórica:** eventos automatizados são sinalizados via `is_bot_filtered` e excluídos das métricas comerciais; sessões anônimas possuem janela de deduplicação de 60s e `rate limiting`; o campo `seller_id` é gravado no momento do evento para preservar a atribuição histórica mesmo após transferências de veículo.
- **14 métricas por veículo (`GET /api/v1/qr-metrics/listings/{listingId}`):** visualizações totais, visualizações por QR Code, sessões distintas por QR Code, visualizações por links compartilhados, compartilhamentos registrados, cliques no WhatsApp (intenção de contato), taxa de conversão visualização -> intenção, leads qualificados, inclusões em favoritos, inclusões em comparações, simulações de financiamento, dias em estoque, tempo entre publicação e venda e tempo entre primeiro interesse e venda.
- **11 métricas por vendedor (`GET /api/v1/qr-metrics/organizations/{orgId}/sellers`):** veículos sob responsabilidade, veículos vendidos, valor total de vendas, ticket médio, visualizações dos veículos atribuídos, intenções de contato recebidas, leads atribuídos, leads convertidos em vendas, taxa de conversão comercial, tempo médio dos veículos em estoque e tempo médio de atendimento (quando houver registros confiáveis).
- **12 indicadores por loja (`GET /api/v1/qr-metrics/organizations/{orgId}/store`):** acessos totais por QR Code, sessões distintas de origem física estimada, ranking mais consultados por QR, menos consultados, alto interesse com baixa conversão, comparativo interesse digital vs. QR Code, desempenho por vendedor, desempenho por filial, distribuição horária de acessos QR, conversão por origem, estoque com baixo interesse e relação interesse x permanência em estoque.
- **Aviso metodológico obrigatório:** acessos por QR Code **não** devem ser interpretados automaticamente como contagem real de visitantes físicos presenciais, pois o QR Code pode ser fotografado ou compartilhado externamente.

## 2. Privacidade e Transparência
- Visitantes não autenticados não têm PII gravada; `visitor_fingerprint_hash` usa hash unidirecional quando aplicável.
- Consultas de resumo por anúncio (`GET /api/v1/analytics/listings/{listingId}/summary`) são restritas ao proprietário (`403` para terceiros) e retornam exclusivamente contagens reais agregadas (`0` quando sem eventos, nunca estimativas fictícias).
