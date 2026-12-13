# AI_AGENTS.md — Arquitetura de Agentes de IA

Nenhum agente de domínio de produto está ativo na Etapa 01. O catálogo de agentes previsto nos Planos 01 e 02 (AI Buyer, Seller, Studio, Photographer, Content Guardian, Pricing, Comparator, Technical, Reliability, Automotive Researcher, Manual Researcher, Passport, Pre-Sale, Buyer Matching, Exchange, Maintenance, Parts, Insurance, Commercial Intelligence, Fraud, Finance) será implementado incrementalmente a partir das Etapas 05–11 seguindo as restrições:

- Gateway único em Python (`apps/api`) com adaptadores, esquemas validados e logs auditáveis.
- Algoritmos determinísticos (SQL/Python) executam cálculos de preço, TCO, compatibilidade objetiva, distribuição de leads e transações; a IA interpreta intenção e explica resultados com evidências.
- Nenhuma ação externa (publicação, cobrança, envio de mensagem, contratação) é executada pela IA sem autorização explícita.
- Conteúdo web, URLs e anexos são tratados como dados não confiáveis (proteção contra prompt injection).

## Agente `commercial_qr_opportunities` (Oportunidades Comerciais QR & Estoque)
- **Registro e Execução:** integrado à matriz Premium e ao módulo `intelligence_radar` via varredura diária configurável (`POST /api/v1/qr-metrics/organizations/{orgId}/ai-opportunities/scan` e job diário de oportunidades).
- **Sinais analisados de forma determinística e auditável:**
  - Veículos com alto volume de acessos por QR Code e poucas intenções de contato (sugestão de revisão de preço/condições comerciais).
  - Veículos com muitos cliques de contato e nenhuma venda registrada (revisão de atendimento/descrição/fotos).
  - Veículos com baixa procura ou elevado tempo em estoque comparados a similares da loja.
  - Desempenho comparativo por origem de acesso e necessidades de redistribuição entre vendedores.
- **Restrições operacionais:** toda recomendação apresenta as métricas reais que a fundamentaram e opera estritamente com `requiresHumanApproval = true`, nunca alterando preços nem transferindo vendedores automaticamente.
