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

## 2. Privacidade e Transparência
- Visitantes não autenticados não têm PII gravada; `visitor_fingerprint_hash` usa hash unidirecional quando aplicável.
- Consultas de resumo por anúncio (`GET /api/v1/analytics/listings/{listingId}/summary`) são restritas ao proprietário (`403` para terceiros) e retornam exclusivamente contagens reais agregadas (`0` quando sem eventos, nunca estimativas fictícias).
