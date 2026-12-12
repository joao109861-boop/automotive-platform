# AI_AGENTS.md — Arquitetura de Agentes de IA

Nenhum agente de domínio de produto está ativo na Etapa 01. O catálogo de agentes previsto nos Planos 01 e 02 (AI Buyer, Seller, Studio, Photographer, Content Guardian, Pricing, Comparator, Technical, Reliability, Automotive Researcher, Manual Researcher, Passport, Pre-Sale, Buyer Matching, Exchange, Maintenance, Parts, Insurance, Commercial Intelligence, Fraud, Finance) será implementado incrementalmente a partir das Etapas 05–11 seguindo as restrições:

- Gateway único em Python (`apps/api`) com adaptadores, esquemas validados e logs auditáveis.
- Algoritmos determinísticos (SQL/Python) executam cálculos de preço, TCO, compatibilidade objetiva, distribuição de leads e transações; a IA interpreta intenção e explica resultados com evidências.
- Nenhuma ação externa (publicação, cobrança, envio de mensagem, contratação) é executada pela IA sem autorização explícita.
- Conteúdo web, URLs e anexos são tratados como dados não confiáveis (proteção contra prompt injection).
