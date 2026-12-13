# Regras de Monetização, Planos e Limites Server-Side

## 1. Princípios Gerais
- Nenhum pagamento, cota, elegibilidade ou destaque é decidido no frontend; toda validação ocorre exclusivamente no backend FastAPI utilizando os registros persistidos (`plans`, `plan_features`, `subscriptions`, `entitlement_grants`, `usage_counters`).
- A arquitetura suporta perfis gratuitos (`GUEST`, `INDIVIDUAL`) e profissionais (`independent_pro`, `dealer`, `workshop`) com planos escalonáveis.

## 2. Separação entre Monetização e Confiança/Verificação
- **Trust Score (`trust_scores`) e Verificações (`verification_badges`) são 100% independentes de planos pagos.**
- Pagar uma assinatura ou contratar pacotes nunca compra pontuação de confiança, selo de identidade ou prioridade artificial na reputação.
- Não existe verificação corporativa/empresarial (sem validação de CNPJ, RUC, Contrato Social ou selo "Empresa Verificada").

## 3. Tiering de Inteligência de Mercado e IPD
- `GUEST` / não autenticado: acesso limitado (média pública simplificada, sem breakdown completo ou calculadora ilimitada).
- `INDIVIDUAL` (particular): acesso básico ao IPD (Índice de Procura vs Demanda) e métricas públicas.
- Profissional / Planos com features de inteligência e Radar (`daily_ai_opportunity_scan`, `ai_agents_daily_quota`): acesso completo à avaliação de aquisição (`acquisition-evaluate`), Radar Diário por IA e agentes consultivos respeitando as cotas diárias em `usage_counters`.

## 4. Agentes de IA Consultivos
- Catálogo gerenciado via `ai_agents`, atribuições em `ai_agent_assignments`, recomendações em `ai_recommendations` e trilha auditável em `ai_execution_logs`.
- Toda recomendação marca `requires_human_approval = true` e respeita cota diária controlada server-side (`usage_counters`).
