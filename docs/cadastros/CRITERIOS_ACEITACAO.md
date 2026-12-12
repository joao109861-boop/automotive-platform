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

## Critérios Verificados no Marco 2 (Etapas 3, 4 e 5)
- [x] **Multi-tenant, Filiais e Mapas Leaflet + Geoapify:** cada filial possui `branch_locations` independente com geocodificação direta/reversa, edição manual/arrastável de alfinete e confirmação explícita obrigatória (`pinConfirmed: true`; sem confirmação retorna `422`).
- [x] **Verificação física por filial (`physical_store_verified`):** exige organização `dealer`, alfinete confirmado, evidência de existência física/fachada (alfinete sozinho retorna `422`), identidade pessoal verificada do responsável e contato verificado; revisão administrativa concede selo **apenas** naquela filial sem vazar para outras filiais da mesma org nem para loja virtual (`independent_pro`).
- [x] **Zero verificação documental empresarial:** não existe fluxo, fila ou selo `Empresa Verificada` / validação de CNPJ/RUC/contrato social no sistema (envio é explicitamente rejeitado).
- [x] **Hierarquia e RBAC configurável por organização:** cargos iniciais (`owner`, `admin`, `manager`, `finance`, `seller`) + cargos personalizados, escopo por organização ou filial, pré-visualização de permissões efetivas, bloqueio de ciclos/autorreferências (`422`), bloqueio de escalonamento de privilégio (`403`), proteção ao último proprietário ativo (`422`), separação entre supervisão e permissões RBAC, revogação imediata e auditoria em `audit_logs`.
- [x] **Matriz Editável de Planos × Funcionalidades:** administração exclusiva `PLATFORM_ADMIN` (`403` para não-admin) com filtros, edição de modo de acesso/quota/visibilidade, versionamento automático em `plan_feature_versions` + `audit_logs` e visualização comercial pública limpa em `/plans`.

## Critérios Programados para Marcos 3–4
- [ ] **Marco 3 (Etapas 6–8):** Estoque com `stock_entry_at` / `stock_exit_at`, ciclos em `inventory_periods`, transferências atômicas entre filiais, CRM completo por WhatsApp e dashboards de permanência.
- [ ] **Marco 4 (Etapas 9–13):** Inteligência de mercado (IPD), B2B com visibilidade segmentada e proteção de preço, Radar Diário IA Premium (`DAILY_AI_OPPORTUNITY_SCAN`) em worker persistente, reputação e homologação final.
