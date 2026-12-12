# CRITERIOS_ACEITACAO.md — Matriz de Aceitação (Seção 19 — Revisão 02)

**Última atualização:** 2026-12-12 (Marco 1)

## Critérios Verificados no Marco 1 (Etapas 0, 1 e 2)
- [x] Visitante compara até 3 veículos e é bloqueado (`401`/`403`) ao tentar contato WhatsApp, assistente de busca IA, simulação de financiamento ou 4º item no comparador; UI exibe CTA contextual com retorno `?next=`.
- [x] Particular cadastra com e-mail, telefone e cidade; confirma e-mail e telefone via OTP sandbox com geração de selos `email_confirmed` e `phone_confirmed`.
- [x] Particular publica 1º anúncio ativo gratuito (transacional no backend); 2º anúncio simultâneo sem pacote pago retorna `422`; encerramento (`sold` ou `withdrawn`) libera a quota mantendo histórico.
- [x] Verificação documental pessoal é opcional para publicar anúncio e obrigatória (`403` sem `identity_verified`) para enviar proposta financeira formal.
- [x] Veículo oferecido na troca (`vehicle_trade_ins`) não consome quota de anúncio público.
- [x] Simulador de financiamento é puramente matemático, restrito a usuários autenticados, sem solicitação real de crédito nem intermediação financeira.
- [x] Contato via WhatsApp registra clique como intenção (apenas cadastrados); não existe chat interno na UI de anúncio ou Central Comercial.
- [x] Não existe selo `Empresa Verificada`, condição documental empresarial nem fila de aprovação documental empresarial.
- [x] Eventos `listing_events` e `search_events` instrumentados desde o Marco 1.

## Critérios Programados para Marcos 2–4
- [ ] **Marco 2 (Etapas 3–5):** Mapa Leaflet + Geoapify por filial, selo `Loja Física Verificada` por existência física de cada filial, área de Hierarquia e RBAC configurável (sem ciclos, proteção ao último proprietário) e Matriz Editável de Planos × Funcionalidades.
- [ ] **Marco 3 (Etapas 6–8):** Estoque com `stock_entry_at` / `stock_exit_at`, ciclos em `inventory_periods`, transferências atômicas entre filiais, CRM completo por WhatsApp e dashboards de permanência.
- [ ] **Marco 4 (Etapas 9–13):** Inteligência de mercado (IPD), B2B com visibilidade segmentada e proteção de preço, Radar Diário IA Premium (`DAILY_AI_OPPORTUNITY_SCAN`) em worker persistente, reputação e homologação final.
