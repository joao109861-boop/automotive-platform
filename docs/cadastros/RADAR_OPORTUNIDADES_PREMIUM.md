# Radar de Oportunidades Diário por IA (`DAILY_AI_OPPORTUNITY_SCAN`)

## 1. Visão Geral
O Radar de Oportunidades Diário é um recurso exclusivo para usuários e profissionais elegíveis, executado automaticamente em rotina persistente (`opportunity_radar_worker.py` e jobs agendados `scheduled_jobs` / `job_runs`) e disparável sob demanda de forma idempotente no endpoint `/api/v1/radar/run`.

## 2. Regras de Elegibilidade (Entitlement)
- O acesso **nunca** é inferido pelo nome comercial do plano ou rótulo do perfil (`account_profile_type`).
- A verificação exige explicitamente:
  1. Assinatura ativa e não expirada (`status = 'active'` e `expires_at` no futuro ou nulo) vinculada ao plano que contenha a feature `daily_ai_opportunity_scan`, **ou**
  2. `entitlement_grants` explícito e ativo concedendo `daily_ai_opportunity_scan` para o usuário ou sua organização.
- Planos pausados (`status = 'paused'`) ou expirados bloqueiam tanto a execução manual quanto o agendamento recorrente (`403 radar_entitlement_required` / `radar_subscription_paused`).

## 3. Idempotência e Limite Diário
- A execução diária é idempotente por `(beneficiary_user_id, local_date_key)`: múltiplas tentativas no mesmo dia retornam o resultado existente ou bloqueiam execução redundante sem duplicar registros em `opportunity_results`.
- Falhas transitórias registram tentativas (`attempts` até máximo de 3) em `job_runs` antes de marcar `failed`.

## 4. Segurança e Limites de Atuação
- Conteúdo textual de anúncios e preferências passa por sanitização anti-injeção de prompt antes da geração de resumo/score.
- O Radar é estritamente consultivo: **nunca** executa compra automática, **nunca** altera preços em anúncios de terceiros e **nunca** envia mensagens automáticas sem aprovação humana explícita.
- Usuário pode arquivar, descartar ou marcar oportunidade como revisada (`PATCH /api/v1/radar/results/{result_id}`).

## 5. Integração com Métricas de QR Code, Compartilhamento e Equipe Comercial
- O agente `commercial_qr_opportunities` alimenta o Radar Premium com recomendações fundamentadas para lojas a partir de dados reais de `listing_events`, `crm_leads`, `sales_records` e permanência em estoque (`POST /api/v1/qr-metrics/organizations/{orgId}/ai-opportunities/scan`).
- Analisa diariamente veículos com muitos acessos por QR Code e baixa conversão em contatos, estoque parado com baixo interesse, discrepâncias por origem e concentração de veículos por vendedor.
- Todas as recomendações trazem as métricas exatas de evidência e mantêm bloqueio estrito contra mutações automáticas de preço ou transferência de vendedor sem aprovação humana explícita.
