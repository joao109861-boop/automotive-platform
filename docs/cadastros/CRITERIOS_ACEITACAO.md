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

## Critérios Verificados no Marco 3 (Etapas 6, 7 e 8)
- [x] **Estoque separado de anúncio e venda (`inventory_periods`, `inventory_movements`):** `stock_entry_at` e `stock_exit_at` independentes de `listing_published_at` e `sale_at`; `stock_exit_at < stock_entry_at` rejeitado (`422`); períodos ativos simultâneos na mesma organização bloqueados (`422`); justificativa obrigatória para entrada retroativa.
- [x] **Ciclos, reentrada, reserva e transferências atômicas:** reserva não encerra estoque; venda registrada não encerra saída física sem confirmação explícita; reentrada cria `cycle_number` incremental preservando histórico; transferência atômica fecha origem (`exit_reason='transfer'`), abre destino com `origin_cycle_id`, preserva permanência consolidada sem duplicar estoque nem contar transferência interna como venda.
- [x] **Cálculo exato 24h e segregação próprio vs consignado:** entrada `01/12 10h` → saída `11/12 10h` retorna `10.0` dias (`240.0` horas); base vazia retorna `Dados insuficientes` (`null`, nunca `0`); capital próprio (`owned`) separado de consignado/terceiros (`consigned`), exigindo referência de autorização válida para terceiros.
- [x] **CRM exclusivamente via WhatsApp (sem chat interno):** contatos, leads, funil (`interest` → `contact_confirmed` → `qualification` → `proposal` → `negotiation` → `won`/`lost` com motivo obrigatório), registro manual de atividades e clique WhatsApp como intenção de contato.
- [x] **Dashboards & escopo RBAC:** painel `/app/inventory` com gráfico Recharts de faixas de aging, alertas de baixa rotatividade, faturamento/margem declarados protegidos por `finance.view`, e agregação de `listing_events`, `store_events` e `search_events`.

## Critérios do Marco 4 (Etapas 9–13)
- [x] **Inteligência de Mercado & IPD:** endpoint `/api/v1/intelligence/market` com tiering (`GUEST`/`INDIVIDUAL`/Profissional), cálculo IPD (`uniqueInterestedUsers / activeSupplyCount`, `ipdStatus='no_supply'` quando oferta = 0 sem divisão por zero e `insufficientData=true` sem inventar preços) e calculadora determinística `/api/v1/intelligence/acquisition-evaluate`.
- [x] **Rede B2B Segmentada e Proteção de Preço:** `/api/v1/b2b/offers` restrita a `dealer`/`independent_pro` com `identity_verified` (`403 b2b_verified_pro_required` caso contrário), isolamento de ofertas `internal` por `organization_id`, `b2bPriceMinor` nunca exposto em rotas públicas e zero validação de documentos empresariais.
- [x] **Radar Diário IA Premium (`DAILY_AI_OPPORTUNITY_SCAN`):** elegibilidade por feature `daily_ai_opportunity_scan` ou entitlement explícito (nunca inferida de nome de plano), bloqueio em planos pausados/expirados, idempotência por `(beneficiary_user_id, local_date_key)`, sanitização anti-prompt-injection, retry até 3 tentativas e worker persistente (`opportunity_radar_worker.py`).
- [x] **Reputação, Trust Score & Agentes Consultivos:** `/api/v1/reputation` (sem autoavaliação `422` e moderação admin `403` não-admin) com `trust_scores` independente de planos pagos e sem documentos corporativos; `/api/v1/ai-agents` com cota diária server-side e `requiresHumanApproval=true`.
- [x] **Documentação, UI & Homologação Final:** páginas `/app/radar`, `/app/b2b`, `/app/intelligence`, proxy BFF Next.js, traduções `pt-BR`/`es-PY` com paridade, testes automatizados locais (`pytest`, `vitest`, `playwright`), migração no Turso Cloud `dev` e push em `develop`/`main`.
