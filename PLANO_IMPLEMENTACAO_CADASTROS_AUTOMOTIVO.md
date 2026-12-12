# Plano de implementação — Cadastros, permissões e inteligência comercial

**Revisão 02 — 12/12/2026**  
**Destino:** Google Antigravity  
**Escopo:** Plataforma automotiva internacional — América do Sul e América do Norte.

## 0. Controle de revisão

Esta revisão consolida as 35 decisões aprovadas anteriormente e as seguintes alterações:

| Referência anterior | Alteração |
|---|---|
| 5.3 | Eliminar a verificação de documentação empresarial e seu selo. Manter identificação fiscal declarada e verificação da existência física. |
| 7.1 | Criar área de configuração de hierarquia de usuários, funções, permissões e escopos. |
| 9.1 | Registrar entrada e saída efetivas de cada ativo do estoque e calcular permanência. |
| 11 | Criar tarefa diária de IA para identificar oportunidades comerciais, vinculada a funcionalidades Premium. |

Não reintroduzir a verificação documental empresarial em telas, selos, pontuação, requisitos de aprovação ou testes. A verificação de identidade da pessoa responsável e a comprovação do estabelecimento físico permanecem. Eventuais documentos empresariais exigidos por legislação local constituem assunto separado, sujeito a validação jurídica; não criar fluxo de verificação empresarial nesta etapa.

## 1. Missão e diretrizes

Atue como arquiteto de software sênior e especialista em marketplaces automotivos, SaaS multi-tenant, segurança e IA. Analise o projeto existente antes de alterar código. Preserve dados, funcionalidades e decisões tecnológicas anteriores. Apresente diagnóstico, dependências, plano por etapa e critérios de aceitação. Não execute migrações destrutivas sem autorização e backup.

Separar identidade, perfil ativo, organização, filial, hierarquia, permissões, verificação, plano comercial, adicionais e reputação. Uma conta pode alternar entre perfis autorizados. Nenhum pagamento concede verificação ou reputação.

## 2. Arquitetura tecnológica aprovada

| Camada | Tecnologia |
|---|---|
| Web | Next.js + React |
| Backend separado | FastAPI |
| Banco | Turso |
| Esquema e migrações | Drizzle ORM |
| Autenticação | Better Auth |
| IA principal | Google Gemini |
| IA secundária e voz | Groq + Whisper |
| Orquestração IA | AI Gateway multiprovedor |
| Fotografias | Rembg + Sharp + OpenCV |
| Arquivos | Cloudflare R2 |
| Mapas | Leaflet + Geoapify |
| Mobile | React Native + Expo |
| Testes iniciais | Browser responsivo + PWA |
| Organização | Monorepo |
| Testes | Vitest + Playwright e testes Python do backend |
| CI/CD e versionamento | GitHub Actions + GitHub |
| Hospedagem web | Vercel |

Validar compatibilidade entre FastAPI, Turso, Drizzle e Better Auth. Definir fonte única de migrações e mecanismo seguro de validação de sessões pelo backend. Definir hospedagem do FastAPI e executor persistente das tarefas agendadas; não presumir que o frontend Vercel execute processos contínuos. Não substituir tecnologias sem aprovação. Verificar documentação técnica atual durante implementação.

## 3. Perfis e permissões

Perfis: `GUEST`, `INDIVIDUAL`, `PHYSICAL_DEALER`, `VIRTUAL_DEALER`, `PARTNER` (futuro), `PLATFORM_ADMIN` (interno, sem cadastro público). Visitante não necessita registro persistente de conta.

Legenda: S = disponível; N = indisponível; L = limitado; V = verificação exigida; P = Premium ou contratação aplicável.

| Funcionalidade | Visitante | Particular | Loja física | Loja virtual |
|---|---|---|---|---|
| Pesquisa, fotos, preços e páginas públicas | S | S | S | S |
| Contato via WhatsApp | N | S | S | S |
| Comparação | 3 veículos | S | S | S |
| Preço de mercado | Resumido | S | S | S |
| Histórico de preços | N | Resumido | Completo | Completo |
| Assistente IA de busca | N | S | S | S |
| Avaliação de veículos por IA | L | L | L | L |
| Recomendação de preço de venda | N | S | S | S |
| Simulação matemática de financiamento | N | S | S | S |
| Favoritos | N | S | S | S |
| Proposta financeira formal | N | V | V | V |
| Veículo oferecido na troca | N | S | S | S |
| Anúncio público | N | 1 gratuito | P | P |
| Destaque pago | N | P | P | P |
| Alertas de veículo desejado | N | P | P | P |
| Oportunidades abaixo do mercado | N | P | P | P |
| Tarefa diária IA de oportunidades | N | P | P | P |
| Página comercial personalizada | N | N | S | S |
| Loja Física Verificada | N | N | V | N |
| Identificação pública de loja virtual | N | N | N | S |
| Mapa e filiais físicas | N | N | S | N |
| Equipe e hierarquia configurável | N | N | S | S |
| Estoque e histórico de permanência | N | N | S | S |
| CRM completo e dashboards | N | N | S | S |
| Relatórios de visitas e anúncios | N | L | S | S |
| Ranking de buscas e recomendação para revenda | N | N | S | S |
| Anúncios de terceiros autorizados | N | N | V | V |
| Mercado B2B | N | N | V | V |
| Agentes autônomos adicionais | N | N | P | P |
| Solicitação real de crédito / pagamentos de veículos | N | N | N | N |

A matriz de perfis define elegibilidade; o plano define contratação e quotas; RBAC define autoridade operacional. Todos os controles são obrigatórios no backend.

## 4. Visitante e particular

### 4.1 Visitante

Permitir pesquisa por atributos e localização, visualização de anúncios, páginas comerciais, avaliações e selos, compartilhamento e comparação de até três veículos. Preço de mercado resumido e avaliação IA simplificada com limites configuráveis. Bloquear contato do vendedor, assistente de busca IA, financiamento, propostas, publicação e serviços Premium. Solicitar cadastro contextual e retornar à ação original após autenticação. Não expor telefones em payloads públicos, metadados ou imagens publicadas pela plataforma sem moderação adequada.

### 4.2 Particular

Cadastro básico com e-mail e telefone, confirmação de contatos, nome, país e cidade; identidade documental opcional para anunciar e obrigatória para enviar proposta formal. Um anúncio ativo gratuito, destaques pagos, histórico de anúncios encerrados sem consumir quota. Aplicar limite por conta de maneira transacional. Favoritos, busca IA, comparação ampliada, avaliação e recomendação de preço, simulação financeira. Cadastro de veículo de troca com fotos, características, condição e avaliação estimada, separado da quota de anúncio público. Alertas de veículos desejados e oportunidades comerciais somente Premium.

## 5. Lojista físico

### 5.1 Cadastro

Registrar nome comercial, razão social e identificação fiscal declarada conforme país, responsável, contatos, localização, horário, logotipo, banner e informações comerciais. Não exigir aprovação documental empresarial como condição de selo ou de cadastro. Identificar responsável e validar contato. Não exibir identificação fiscal desnecessariamente.

### 5.2 Mapa e filiais

Leaflet + Geoapify: alfinete manual e arrastável, geocodificação direta e reversa, importação de localização compatível, latitude/longitude persistentes, confirmação obrigatória. Componente reutilizável e preparação de filtros por distância. Cada matriz/filial tem localização, estoque, contatos, equipe, horários e indicadores próprios. Consolidar resultados na organização.

### 5.3 Selo Loja Física Verificada — revisado

Conceder selo exclusivamente após revisão da identidade do responsável, confirmação dos contatos e comprovação da existência do estabelecimento e de sua localização. Fotografias da fachada e evidências de endereço poderão apoiar revisão administrativa. O alfinete sozinho não comprova existência física. Verificar cada filial independentemente. Estados sugeridos: pendente, em análise, aprovado, rejeitado, revogado. Registrar evidência, responsável pela revisão, data e motivo.

**Eliminar:** selo, indicador, checklist e condição de aprovação de documentação empresarial verificada. Não substituir por selo equivalente. Não afirmar que a loja é fiscalmente regular ou que a plataforma garante suas negociações. A verificação física não depende de plano pago.

### 5.4 Página comercial

URL exclusiva, logotipo, banner, descrição, estoque, filtros, avaliações, selo aplicável, mapa, horários, contatos liberados somente para cadastrados e relação de filiais.

## 6. Vendedor independente — loja virtual

Pessoa física verificada quando legalmente permitido. Registrar nome pessoal/comercial, contatos, região de atuação e identificação fiscal quando aplicável. Não exigir loja física. Página comercial equivalente à loja física, com identificação pública Loja Virtual e selo de identidade/vendedor verificado quando aplicável; nunca selo físico sem aprovação do perfil e estabelecimento. Permitir equipes, CRM, estoque e inteligência comercial. Limite de estoque conforme plano. Veículos de terceiros exigem autorização comprovada, validade e responsável. Classificar estoque próprio, consignado, intermediado e compartilhado; sob encomenda é extensão proposta. Detectar duplicidades sem bloquear compartilhamento legítimo autorizado.

## 7. Hierarquia e RBAC

### 7.1 Área de criação de hierarquia de usuários — nova

Criar módulo administrativo da organização denominado **Hierarquia e Permissões**, acessível ao proprietário e aos administradores expressamente autorizados. Disponibilizar organograma e lista de funções, criação/edição/desativação de cargos, vínculo de usuários e superiores, atribuição de permissões e escopo por organização/filial. Permitir funções personalizadas, além das funções iniciais proprietário, administrador, gerente, vendedor e financeiro. Permitir convidar, remover e transferir membros; visualizar permissões efetivas antes de salvar; registrar alterações e apresentar histórico de auditoria.

Exemplo de organograma: Proprietário → Administrador → Gerente de filial → Vendedores. Financeiro pode responder diretamente ao proprietário. A hierarquia de supervisão não deve conceder permissões automaticamente. Modelar superior hierárquico e funções RBAC separadamente; impedir ciclos, autorreferências e vínculos entre organizações não autorizadas. Proteger o último proprietário ativo; transferência de propriedade exige fluxo seguro. Aplicar negação por padrão e impedir que um administrador conceda privilégios superiores aos seus. Revogar acesso imediatamente ou invalidar sessões/cache de autorização pertinentes após mudanças.

### 7.2 Matriz inicial de funções (proposta configurável)

| Permissão | Proprietário | Admin | Gerente | Vendedor | Financeiro |
|---|---|---|---|---|---|
| Configurar organização/contratar plano | S | Delegável | N | N | N |
| Criar funções e hierarquia | S | Delegável | N | N | N |
| Convidar equipe e definir escopos | S | Delegável | Delegável | N | N |
| Cadastrar filiais | S | Delegável | N | N | N |
| Gerenciar estoque e publicar anúncios | S | S | S | Delegável | N |
| Alterar preço e aprovar desconto | S | S | S | N | N |
| Consultar custo e margem | S | S | Delegável | N | S |
| CRM, propostas e vendas | S | S | S | S | N |
| Relatórios comerciais | S | S | S | Próprios | Delegável |
| Relatórios financeiros | S | S | Delegável | N | S |
| Configurar agentes e tarefas IA | S | Delegável | N | N | N |
| Consultar B2B | S | S | S | Delegável | N |

A matriz é proposta, não decisão definitiva de permissões. Escopo de filial e limites contratuais prevalecem. Validar leitura, escrita, exportação e ações sensíveis no backend; testar isolamento entre organizações e filiais.

## 8. CRM e comunicação

Comunicação exclusivamente via WhatsApp; não criar chat interno. Registrar clique como intenção de contato, não como conversa confirmada. Propostas formais estruturadas exigem identidade verificada e podem gerar texto para envio via WhatsApp, sem movimentação financeira. O sistema não consegue impedir propostas informais diretamente no WhatsApp nem ler conversas externas sem integração autorizada.

CRM completo: contatos, veículos de interesse, faixa de investimento, troca, origem, vendedor responsável, propostas, follow-ups, visitas, test-drives, negociações, venda registrada, perda e motivo. Funil: interesse → contato confirmado → qualificação → proposta → negociação → venda/perda. Registrar atividades manualmente; integração oficial WhatsApp Business é possibilidade futura, não requisito inicial.

## 9. Dashboard, estoque e eventos

### 9.1 Entrada e saída do ativo — nova

Ativo significa unidade física individual de veículo em estoque, não anúncio. Registrar separadamente:

| Campo | Regra |
|---|---|
| `stock_entry_at` | Data/hora efetiva de entrada no estoque comercial |
| `stock_exit_at` | Data/hora efetiva de saída; nula enquanto ativo em estoque |
| `exit_reason` | Venda, devolução, retirada, transferência ou outro motivo autorizado |
| `stock_status` | Em estoque, reservado, vendido, devolvido, retirado etc. |
| `listing_published_at` | Data de publicação do anúncio, independente do estoque |
| `sale_at` | Data de venda registrada, independente da saída física |
| `organization_id`, `branch_id`, `vehicle_id` | Identificação e escopo |

Permitir registro retroativo autorizado, com justificativa e auditoria. Impedir saída anterior à entrada. Armazenar timestamps UTC e exibir no fuso local. Manter histórico de ciclos em `inventory_periods`: reentrada cria novo ciclo sem sobrescrever o anterior. Reserva ou despublicação não encerra estoque automaticamente. Venda registrada não implica saída física automática; oferecer confirmação explícita. Transferência encerra período na filial de origem e abre na de destino, atomicamente, sem encerrar a permanência consolidada na organização. Não permitir períodos simultâneos conflitantes para a mesma unidade na mesma organização. Distinguir estoque físico de estoque virtual/intermediado, cujo período representa disponibilidade comercial, não posse física.

**Fórmulas:**

- Permanência atual = instante de referência − entrada efetiva.
- Permanência encerrada = saída efetiva − entrada efetiva.
- Permanência média dos vendidos = soma das durações dos ciclos encerrados por venda / número desses ciclos no período de saída selecionado.
- Permanência média do estoque atual = soma das idades dos ativos ativos / quantidade desses ativos na data de referência.
- Tempo de anúncio = despublicação (ou instante atual) − publicação; indicador distinto da permanência.

Calcular duração em horas e dias decorridos (24h), apresentar arredondamento consistente; não misturar dias corridos de calendário com duração. Sem registros, mostrar dados insuficientes, não zero artificial. Exemplo: entrada 01/12 às 10h, saída 11/12 às 10h = 10 dias. Entrada anterior à publicação não deve reduzir a idade do estoque.

### 9.2 Indicadores de estoque

Exibir por veículo, filial, organização, categoria e período: data de entrada, data de saída, dias em estoque, motivo de saída, idade atual, média e mediana dos vendidos, estoque por faixas (até 30, 31–60, 61–90, acima de 90 dias, limites configuráveis), ativos mais antigos, capital imobilizado por faixa, custo de permanência e alertas de baixa rotatividade. Mostrar histórico de movimentações e filtros por data de entrada/saída. Na visão consolidada, transferências internas não contam como vendas ou saídas externas. Distinguir estoque próprio e consignado ao calcular capital imobilizado.

### 9.3 Financeiro e desempenho comercial

Faturamento registrado, lucro bruto, margem por veículo, capital imobilizado, valor estimado de mercado, custos de aquisição/preparação/permanência, retorno sobre custo, ticket médio, descontos, vendas, desempenho de funcionários e filiais. Distinguir registros declarados e estimativas; plataforma não recebe pagamentos de veículos.

### 9.4 Métricas de páginas, anúncios e pesquisas

Registrar visitas, visitantes únicos estimados, recorrência, origem, região agregada, horário, duração estimada, impressões, visualizações, posição de anúncio, favoritos, compartilhamentos, comparações, cliques WhatsApp, propostas, vendas declaradas, histórico de preço, desempenho de destaques e conversões. Exemplo: CTR = cliques / impressões correspondentes; conversão clique-venda somente quando houver atribuição documentada. Registrar buscas por marca, modelo, versão, faixa de preço, quilometragem, região, carroceria, cor, combustível e buscas sem resultado. Instrumentar eventos desde as primeiras etapas, com deduplicação e filtragem de bots, consentimento quando aplicável e agregação protetora de privacidade.

## 10. Inteligência de mercado

Visitante recebe preço resumido; particular, histórico resumido; profissionais, histórico detalhado. Avaliação IA para todos com quotas por perfil; assistente de busca exclusivamente cadastrados; recomendação de preço para particulares e profissionais. Calcular oferta, demanda, evolução de preço anunciado, tempo de anúncio e liquidez de vendas efetivamente registradas, sem confundir retirada de anúncio com venda. Mostrar fonte, período, região, moeda, tamanho da amostra e incerteza. Não inventar preços reais quando não houver dados suficientes.

Índice de Pressão de Demanda (proposta): usuários únicos interessados / veículos disponíveis na mesma região e período. Se oferta zero, sinalizar ausência de oferta, sem divisão por zero. Separar volume de buscas de usuários únicos. Não tratar IPD como garantia de venda.

## 11. Recomendação de compra e tarefa diária de IA — revisado

### 11.1 Avaliação comercial

Recomendar aquisições para revenda com preço pedido, referência comparável, custos de preparação, documentação, logística, custo de capital, demanda, concorrência, liquidez, permanência estimada, margem e qualidade dos dados. Cálculos determinísticos; IA interpreta e explica. Custo total = aquisição + custos adicionais + custo de permanência; lucro estimado = revenda estimada − custo total; margem = lucro / preço de revenda. Informar custos não incluídos e grau de incerteza.

### 11.2 Tarefa Premium: Radar diário de oportunidades comerciais

Criar tarefa agendada real, independente de o usuário estar conectado. Código sugerido: `DAILY_AI_OPPORTUNITY_SCAN`. Vincular ao catálogo de funcionalidades Premium, não ao simples perfil profissional. Particular Premium recebe oportunidades compatíveis com suas buscas; profissional com direito Premium recebe oportunidades de aquisição para revenda, inclusive B2B se autorizado. Nenhum usuário gratuito recebe os resultados desta tarefa. A recomendação profissional geral de aquisição permanece distinta da varredura automática de oportunidades específicas.

| Parâmetro | Definição |
|---|---|
| Frequência | Diária, uma execução lógica por dia |
| Horário | Configurável; sugestão inicial 08:00 no fuso da organização/usuário |
| Origem | Anúncios e dados autorizados da plataforma; fontes externas somente após aprovação e validação de direitos de acesso |
| Filtros | País, região, distância, moeda, marca/modelo, ano, km, orçamento, desconto mínimo, demanda e margem mínima (quando aplicável) |
| Entrega | Dashboard Premium, caixa de notificações interna; canais externos dependem de autorização e futura definição |
| Ações | Somente detectar, classificar e recomendar; não comprar, negociar, enviar mensagens ou alterar preço automaticamente |

Pipeline: agendador → validar assinatura/permissão/quota → carregar preferências → selecionar anúncios ativos permitidos → normalizar atributos e moeda → comparar com referências compatíveis → estimar desconto, margem e liquidez → excluir amostras insuficientes ou sinalizar baixa confiança → IA gerar justificativa → deduplicar → persistir resultados → disponibilizar relatório/notificação.

Desconto estimado = (referência de mercado − preço pedido) / referência de mercado × 100, com referência positiva. Não comparar veículos incompatíveis sem ajuste explícito. Mostrar preço pedido, referência/faixa, diferença, custos considerados, margem estimada quando aplicável, origem, link do anúncio, data da análise, amostra, riscos e justificativa. Priorizar preço atrativo, procura alta, baixa oferta, possibilidade de giro rápido e aderência às preferências. Não prometer retorno ou prazo de venda.

Criar tela **Radar de Oportunidades Premium** com última/próxima execução, filtros, ranking, salvar/dispensar oportunidade, estado da oferta e histórico de resultados. Revalidar disponibilidade e autorização antes de exibir cada resultado. Mostrar estado sem oportunidades qualificadas e distinguir falha de execução de resultado vazio. Não fabricar oportunidades.

### 11.3 Execução, confiabilidade e custos

Implementar agendador server-side e worker persistente ou serviço gerenciado compatível com backend; avaliar opções de hospedagem e custos antes de selecionar. Job idempotente por beneficiário e data local, com bloqueio de concorrência, paginação, retries limitados, backoff, logs, monitoramento, recuperação de falhas e limite de consumo por plano. Reutilizar análises agregadas quando seguro, sem misturar dados privados ou permissões B2B. Registrar tokens, modelo, custo, duração, erro, quantidade analisada e resultados. Permitir ativação, pausa e configuração de preferências; cancelar/impedir execução e acesso após perda do direito Premium. Não depender de sessão do navegador nem de GitHub Actions como executor comercial sem avaliação. Proteger contra prompt injection em descrições de anúncios e validar saídas estruturadas de IA.

## 12. Mercado B2B

Exclusivo para profissionais verificados conforme seu perfil (sem verificação empresarial documental). Permitir compra, venda, troca de estoque e compartilhamento autorizado. Visibilidade: público B2C, exclusivo B2B, híbrido e interno. Permitir preços distintos; proteger preços, resultados e URLs privadas no backend. Preparar solicitações de compra e desmobilização de estoque. Nenhuma transação financeira intermediada.

## 13. Confiança e moderação

Selos: e-mail confirmado, telefone confirmado, identidade verificada, vendedor verificado e Loja Física Verificada. Não criar selo Empresa Verificada. Índice de confiança independente do plano e sem componente de verificação empresarial. Critérios sugeridos: verificação aplicável, avaliações, histórico, qualidade de anúncios, comportamento e tempo de atividade. Pesos pendentes; evitar penalizar ausência de histórico, indicar dados insuficientes. Moderação, denúncias, contestação e revogação auditada. Não garantir qualidade ou solvência com base em selo.

## 14. Agentes IA

Catálogo modular: precificação, aquisição, oportunidades, estoque, demanda, marketing, fotografia, anúncios, follow-up, rentabilidade, B2B, expansão e relatórios executivos. Contratação individual ou pacote completo. Radar diário é funcionalidade Premium específica; evitar cobrança duplicada ou execução repetida quando incluído em pacote. Agentes inicialmente consultivos; ações externas e alterações dependem de autorização auditável. Controlar quotas, custos, histórico e permissões.

## 15. Planos e monetização

Modelo híbrido de assinaturas e adicionais. Particular mantém anúncio gratuito; destaques pagos. Planos profissionais para ambas as modalidades; estoque, equipe, filiais, IA e adicionais parametrizados. Não definir preços ou quotas profissionais definitivos. Simulação de financiamento matemática somente cadastrados; sem bancos, crédito real ou recebimento de valores de compra/venda. Pagamento de assinaturas da própria plataforma é distinto, provedor a definir.

### 15.1 Matriz preliminar de planos e funcionalidades

S = incluído; N = não incluído; A = adicional; L = limitado; C = personalizado; P = exige direito Premium; — = não aplicável. Nomes e distribuição abaixo são propostas, salvo decisões expressas (anúncio particular gratuito e oportunidades/alertas Premium). Basic e Plus não recebem Radar automaticamente; poderão adquirir adicional que conceda explicitamente direito Premium, se aprovado.

| Funcionalidade | Particular Free | Particular Premium | Prof. Basic | Prof. Plus | Prof. Full (Premium) | Enterprise |
|---|---|---|---|---|---|---|
| Anúncio particular ativo | 1 | 1 | — | — | — | — |
| Estoque profissional | — | — | L | L | L | C |
| Equipes e hierarquia configurável | — | — | S | S | S | S |
| Filiais físicas (apenas loja física) | — | — | L | L | L | C |
| Página comercial | — | — | S | S | S | S |
| CRM completo | — | — | S | S | S | S |
| Datas de entrada/saída e métricas de permanência | — | — | S | S | S | S |
| Dashboard e relatórios comerciais | — | — | S | S | S | S |
| Histórico de mercado | L | L | S | S | S | S |
| Assistente de busca e avaliação IA | L | L | L | L | L | C |
| Recomendação de preço | S | S | S | S | S | S |
| Recomendação geral de compra para revenda | — | — | S | S | S | S |
| Alertas de veículos desejados | N | S | P | P | S | P |
| Oportunidades abaixo do mercado | N | S | P | P | S | P |
| **Radar diário IA de oportunidades** | **N** | **S** | **P** | **P** | **S** | **P** |
| Preferências e relatório diário do Radar | N | S | P | P | S | P |
| B2B (profissional verificado) | — | — | S | S | S | S |
| Agentes IA adicionais | — | — | A | A | S | C |
| Relatórios automatizados adicionais | — | — | A | S | S | C |
| Destaques comerciais | A | A | A | A | A | C |
| Exportações/integrações | L | L | L | L | S | C |

O direito Premium é uma habilitação explícita, não uma inferência pelo nome do plano. Verificação física e identidade são independentes da matriz comercial.

### 15.2 Entregável obrigatório

Criar matriz dedicada a **todos** os recursos existentes e planejados, separada da matriz de perfis e da matriz RBAC. Criar tela administrativa editável com linhas de funcionalidades, colunas de planos, filtros por perfil/país/categoria, comparação de planos, versionamento e auditoria. Configurar inclusão, exclusão, quota, ilimitado, adicional, pré-requisito de verificação, Premium, personalizado e futuro/desabilitado. Parametrizar anúncios, estoque, usuários, filiais, consultas IA, avaliações, alertas, execução diária do Radar, agentes, relatórios, destaques, armazenamento, exportações e integrações. Gerar visualização comercial pública sem expor regras internas sensíveis. Mudanças de plano devem ter regras de vigência e tratamento de assinaturas existentes; não fixar quotas no código.

## 16. Administração da plataforma

Gestão de contas, perfis, organizações, filiais, identidade e evidências de existência física, selos, moderação, denúncias, avaliações, planos, funcionalidades, quotas, adicionais, assinaturas, agentes, tarefas agendadas, auditoria, países e relatórios. Não incluir fila de verificação documental empresarial. Separar administração interna da gestão de hierarquia de cada loja. Aplicar menor privilégio e autenticação reforçada a ações administrativas.

## 17. Banco de dados e segurança

Revisar esquema existente; nomes abaixo são sugestões, não ordem de criar tabelas duplicadas.

- Identidade: `users`, `user_profiles`, `user_verifications`, `verification_documents` (somente tipos autorizados), `verification_badges`.
- Organizações: `organizations`, `organization_members`, `branches`, `branch_locations`, `roles`, `permissions`, `role_permissions`, `member_roles`, `member_scopes`, `hierarchy_links`.
- Comercial: `plans`, `features`, `plan_features`, `subscriptions`, `add_on_products`, `subscription_add_ons`, `usage_counters`.
- Veículos: `vehicles`, `vehicle_ownership`, `vehicle_listings`, `vehicle_images`, `vehicle_price_history`, `vehicle_valuations`, `vehicle_trade_ins`, `inventory_periods`, `inventory_movements`.
- CRM e análise: `favorites`, `saved_searches`, `crm_contacts`, `crm_leads`, `crm_activities`, `proposals`, `sales_records`, `listing_events`, `store_events`, `search_events`, `market_statistics`.
- Reputação: `seller_reviews`, `trust_scores`, `audit_logs`.
- IA e radar: `ai_agents`, `ai_agent_assignments`, `ai_recommendations`, `ai_execution_logs`, `opportunity_preferences`, `scheduled_jobs`, `job_runs`, `opportunity_alerts`, `opportunity_results`, `notifications`.
- Internacionalização: `countries`, `currencies`, `country_requirements`.

Criar constraints, índices por organização/filial/veículo/datas, chaves idempotentes por beneficiário e data, relacionamentos e migrações reversíveis quando possível. Não inferir datas históricas de estoque a partir da publicação sem identificação explícita de dado estimado e aprovação. Para registros antigos sem entrada comprovada, marcar desconhecido até correção. Preservar dados anteriores e revisar eventual descontinuação de campos de verificação empresarial sem apagar documentos automaticamente.

Isolamento multi-tenant em todas as consultas, cache, arquivos, exportações, analytics e jobs. R2 privado para identidade e evidências, URLs temporárias, validação de arquivos, retenção e exclusão conforme regras aplicáveis. Não enviar dados pessoais desnecessários à IA. Validar entrada, proteger sessões, limitar requisições e auditar ações sensíveis. Internacionalização de idiomas, moedas, fusos e documentos por país. Validar requisitos locais antes de lançamento.

## 18. Sequência de implementação

| Etapa | Entrega | Dependência/observação |
|---|---|---|
| 0 | Diagnóstico, inventário de código e backup | Antes de alterações |
| 1 | Identidade, autenticação e perfis | Validar integração Better Auth/FastAPI |
| 2 | Visitante e particular | Iniciar eventos analíticos |
| 3 | Organizações, filiais, mapa e hierarquia | RBAC e isolamento antes de dados privados |
| 4 | Identidade, verificação física e selos | Sem fluxo documental empresarial |
| 5 | Planos, quotas e matriz editável | Pré-requisito de publicação profissional e Radar |
| 6 | Estoque, ciclos de entrada/saída, páginas comerciais | Capturar datas desde o primeiro ativo |
| 7 | CRM e eventos | WhatsApp sem chat interno |
| 8 | Dashboards e relatórios de permanência | Validar dados reais e fórmulas |
| 9 | Inteligência de mercado e recomendação de aquisição | Exigir amostra suficiente |
| 10 | B2B e visibilidade | Proteger ofertas profissionais |
| 11 | Radar Premium diário | Worker, entitlement, dados e custos validados |
| 12 | Reputação e demais agentes IA | Auditoria e aprovação humana |
| 13 | Testes integrados, documentação e publicação | CI/CD, staging e validação |

A ordem acima é proposta técnica para respeitar dependências. Instrumentação e segurança são transversais. Ao final de cada etapa, informar arquivos modificados, migrações, testes, limitações e pendências. Não considerar telas sem persistência e regras de backend como entregas concluídas.

## 19. Critérios de aceitação

- [ ] Visitante compara até três veículos e não acessa contato, assistente de busca ou financiamento.
- [ ] Particular publica um anúncio ativo gratuito; verificação documental pessoal opcional para publicar e obrigatória para proposta formal.
- [ ] Veículo de troca não consome quota de anúncio público.
- [ ] Uma conta alterna perfis autorizados; usuário não acessa organizações alheias.
- [ ] Loja física possui mapa, alfinete e coordenadas; filiais independentes.
- [ ] Selo físico exige comprovação de existência física, não aprovação de documentos empresariais.
- [ ] Não existe selo Empresa Verificada, condição equivalente, fila de aprovação empresarial ou componente empresarial na pontuação.
- [ ] Loja virtual não recebe selo físico indevidamente; veículos de terceiros exigem autorização.
- [ ] Proprietário cria cargo personalizado, define superior, permissões e filial pela interface.
- [ ] Ciclos hierárquicos, escalonamento de privilégio e remoção do último proprietário são bloqueados.
- [ ] Alteração de função revoga acesso indevido e fica auditada; acesso financeiro respeita escopo.
- [ ] Entrada e saída registradas separadamente de publicação e venda; data inválida rejeitada.
- [ ] Ativo com 10 dias de permanência retorna 10 dias; reserva e despublicação não encerram estoque.
- [ ] Reentrada cria ciclo novo; transferência preserva idade consolidada e não duplica estoque.
- [ ] Relatórios distinguem permanência atual, vendidos, outras saídas e dados ausentes.
- [ ] Contato via WhatsApp registrado como clique, sem presumir conversa; não existe chat interno.
- [ ] B2B protegido por perfil profissional verificado e escopo; preços não vazam.
- [ ] Simulador não encaminha crédito real nem movimenta valores de veículos.
- [ ] Radar consta na matriz Premium e é executado diariamente mesmo sem sessão ativa.
- [ ] Conta sem entitlement Premium não executa nem recebe resultados do Radar; expiração e pausa bloqueiam novas execuções.
- [ ] Repetição do job não duplica resultados/notificações; falha gera retry limitado e histórico.
- [ ] Resultados mostram fonte, amostra, estimativa e justificativa; não inventam dados e respeitam acesso B2B.
- [ ] Radar não executa compra, contato externo ou alteração de preços sem autorização.
- [ ] Quotas e custos de IA registrados; limites aplicados server-side.
- [ ] Matriz de planos editável sem alterar código, com auditoria e validação efetiva de permissões.
- [ ] Documentos privados inacessíveis publicamente; dados simulados claramente identificados.

Executar testes Vitest, Playwright e backend Python, incluindo testes negativos, concorrência, fuso horário, reentrada, transferência, idempotência de jobs e expiração de assinatura. Utilizar fixtures sintéticas identificadas. Registrar resultados reais dos testes, não presumir aprovação.

## 20. Documentação obrigatória e pendências

Gerar/atualizar e versionar no GitHub:

- `MATRIZ_PERMISSOES_PERFIS.md`
- `MATRIZ_PERMISSOES_RBAC.md`
- `MATRIZ_PLANOS_FUNCIONALIDADES.md`
- `REGRAS_CADASTRO_VERIFICACAO.md`
- `ARQUITETURA_MULTI_TENANT.md`
- `MODELO_BANCO_DADOS.md`
- `HIERARQUIA_USUARIOS.md`
- `GESTAO_ESTOQUE_PERMANENCIA.md`
- `RADAR_OPORTUNIDADES_PREMIUM.md`
- `EVENTOS_E_METRICAS.md`
- `REGRAS_MONETIZACAO.md`
- `PLANO_IMPLEMENTACAO_CADASTROS.md`
- `CRITERIOS_ACEITACAO.md`

Pendências de aprovação: nomes/preços/quotas definitivos, distribuição comercial dos planos, permissões padrão por cargo, pesos do índice de confiança, método de verificação de identidade e física, requisitos legais por país, horário da tarefa diária, canal de entrega externo, fontes externas de mercado, limites de custos IA, infraestrutura do backend/worker e cobrança de assinaturas. A proposta inicial do Radar é diária às 08:00 no fuso do beneficiário, configurável; não é horário aprovado. O plano não altera código nem comprova viabilidade de hospedagem ou integrações; o Antigravity deverá validar essas questões antes da implementação.
