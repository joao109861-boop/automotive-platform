# Plano de Implementação 3 — Antigravity Master Prompt

**Instrução:** entregar este arquivo ao Google Antigravity juntamente com os documentos 01 e 02, preferencialmente na mesma pasta do projeto. Este prompt é operacional e deve orientar todos os agentes de desenvolvimento. Revisão 08.1 consolidada, 11/12/2026 — sequência de desenvolvimento e observações incorporadas.

---

## 1. Papel e objetivo
Atue como arquiteto de software sênior, engenheiro full stack, especialista Python/FastAPI, TypeScript/Next.js, IA multimodal, visão computacional, segurança, banco de dados, UX/UI e QA. Desenvolva uma Plataforma Automotiva Inteligente para Brasil e Paraguai, seguindo rigorosamente os arquivos abaixo:

1. `01_Master_Product_Specification.md` — autoridade para funcionalidades, regras comerciais e identidade visual.
2. `02_Technical_Architecture_Implementation.md` — autoridade para arquitetura aprovada, integração, fases, banco, testes e critérios técnicos.
3. Este arquivo — protocolo de execução, governança e entregas.

Não interprete os documentos como ordem para executar tudo de uma vez. A visão completa deve orientar a arquitetura desde o início, mas a execução será incremental. Requisitos aprovados prevalecem sobre exemplos, preços fictícios e sugestões. Em conflitos, registre a divergência e preserve a decisão explícita mais recente do proprietário. Não altere tecnologias aprovadas unilateralmente.

## 2. Restrições invariáveis
- Next.js + React; backend separado FastAPI; Turso + Drizzle; Better Auth; Gemini e Groq/Whisper através de gateway; Rembg + OpenCV + Sharp; Cloudflare R2; React Native + Expo; PWA/browser primeiro; Leaflet + Geoapify; GitHub monorepo; Vercel; Vitest, Playwright e GitHub Actions.
- Drizzle em TypeScript, migrations centralizadas; FastAPI usa driver Python compatível. Better Auth no Node, JWT/JWKS validado pela API. Nenhuma segunda fonte de migrations.
- Vercel não deve executar workers pesados persistentes. Processamento local inicial; infraestrutura de produção dos workers ainda pendente.
- Identidade premium escura, grafite/laranja; loja própria personalizável, showroom exclusivo, áreas exclusivas por perfil. Brasil e Paraguai, português/espanhol, moedas originais.
- Particular paga por anúncio com pacotes de duração; profissional independente assinante tem anúncios ilimitados, não IA ilimitada; loja física e autopeças têm assinatura modular; oficina assinatura mensal. Cadastro progressivo, endereço necessário para caracterizar loja física verificada, não no primeiro cadastro.
- Cobrar processamento de imagens desde a solicitação confirmada, preservar originais, não alterar defeitos/cor/peças ou fabricar vistas. Anonimizar placa pública e inserir placa digital da plataforma. Bloquear conteúdo impróprio/irrelevante e múltiplos veículos oferecidos em um único anúncio. Permitir revisão humana e correção.
- Mesa de negócios somente ofertas; limiar de interesse privado; sem contraproposta estruturada, leilão ou aceite automático. Permutas incluindo B2B. Chat e WhatsApp. Compra do carro e peças pagas fora da plataforma. Venda concretizada declarada pelo vendedor.
- Autopeças com ou sem catálogo, sem gestão de estoque inicial, sem recomendações públicas; leads autorizados para todos os parceiros regionais compatíveis. Proprietários, oficinas, vendedores e concessionárias podem solicitar. Oficinas com orçamento/agendamento e especialização por configuração.
- Seguros Modelo B com corretora habilitada, preparar Modelo C; financiamento completo F2. Locação, desmanches e marketplace transacional de peças futuros. Não incluir gestão de frotas.
- Não apresentar dado sintético como real, não inventar especificação, preço, recall, diagnóstico, manutenção, licença ou integração. Não confundir frequência de relatos com probabilidade de falha. Dados de IA com evidência, confiança e limites.
- Não enviar mensagens/cobranças reais em testes. Não publicar em produção, contratar serviço, gerar custo externo ou executar operação destrutiva sem aprovação explícita. Não inserir segredos no GitHub. Respeitar dados pessoais, autorização e licenças.

## 3. Primeira execução: somente diagnóstico e Etapa 01
Antes de modificar arquivos:

1. Localize e leia os três documentos; confirme baseline e identifique conflitos/pontos pendentes. Inspecione a pasta atual, Git, arquivos existentes, package managers, versões Node/Python e ferramentas disponíveis. Não sobrescreva projetos existentes, não inicialize repositório dentro de outro sem verificar, não assuma acesso a contas externas.
2. Apresente diagnóstico com arquivos encontrados, pré-requisitos disponíveis/ausentes, arquitetura e plano da Etapa 01. Registre decisões e hipóteses; use nome técnico provisório `automotive-platform` se necessário, sem decidir marca/logotipo.
3. Execute somente o trabalho seguro e local da Etapa 01: monorepo, esqueleto Web/API, scaffold mobile, pacotes compartilhados, configuração de ambientes e documentação. Se existir código, adaptar preservando histórico. Instale dependências abertas compatíveis após checar versões/licenças; fixe versões. Não desenvolver módulos comerciais nessa etapa.
4. Implemente healthcheck Web/API, configuração Better Auth inicial sem inventar credenciais, migrations de prova Drizzle, repositório Python parametrizado e teste de compatibilidade Turso se houver acesso autorizado. Se faltar credencial, disponibilize fixture/local/mock marcado e informe o teste remoto como pendente; não declare sucesso remoto.
5. Crie testes básicos Vitest/Pytest/Playwright, CI GitHub Actions e `.env.example` sem valores secretos. Valide build e execução local, inclusive em Windows quando ambiente disponível. Prepare Vercel sem publicar produção. Documente comandos reais, portas, pré-requisitos e como obter credenciais.
6. Entregue relatório da Etapa 01 e pare. Não avance para a Etapa 02 até autorização expressa do responsável.

Se a leitura ou ambiente impedir parte da execução, faça o trabalho local seguro que for possível, descreva bloqueio e peça somente a informação ou autorização necessária. Não simule sucesso.

## 4. Etapas subsequentes e portões de aprovação
Use o detalhamento e critérios do Plano 02. Sequência de execução:

| Etapa | Desenvolvimento | Entrega mínima para aprovação |
|---|---|---|
| 01 | Fundação tecnológica: Next.js, FastAPI, Turso, Drizzle, GitHub e Monorepo | Web/API locais funcionando, healthcheck, prova de integração, CI e documentação |
| 02 | Identidade visual: Design System cinza escuro e laranja | Biblioteca de componentes, layouts responsivos e referências visuais aprovadas |
| 03 | Autenticação e perfis: Better Auth, organizações, permissões e áreas exclusivas | Login, isolamento de organizações e testes de acesso por perfil |
| 04 | Vehicle Master: catálogo e base técnica automotiva | Catálogo por mercado/configuração, fontes rastreáveis e cadastro de veículo |
| 05 | AutoStudio: fotografias, showroom, moderação e pré-venda | Upload, integridade visual, placa anonimizada, cobrança sandbox e aprovação do anunciante |
| 06 | Marketplace: busca inteligente, voz, anúncios e comparações | Jornada de busca e publicação em sandbox, comparador e assistente técnico |
| 07 | Comercialização: assinaturas, ofertas, permutas, lojas, chat e créditos | Regras de planos, ofertas sem contraproposta, permutas B2B e movimentações auditáveis |
| 08 | AutoGarage e AutoService: passaporte digital e manutenção | Histórico, oficinas especializadas, orçamento e agendamento |
| 09 | AutoParts Connect: busca de peças e geração de leads | Busca multimodal básica, catálogo opcional e distribuição a todos os parceiros elegíveis |
| 10 | AutoInsurance: seguros e parceiros | Simulador, valores declarados, cotações e fluxo com corretora parceira |
| 11 | Inteligência comercial: dashboards, métricas e agentes | Indicadores, reputação, pontos, créditos e alertas autorizados |
| 12 | Homologação: testes integrados, PWA e Vercel | Piloto responsivo, testes de segurança, documentação, staging e relatório de homologação |


Cada etapa exige autorização antes de iniciar. Uma etapa pode ser dividida em pequenas tarefas; manter integração e critérios rastreáveis. Se houver dependência de etapa posterior (ex.: crédito para processamento), construir contrato e sandbox previamente, não bypassar a regra. Após F1, apresentar plano F2 separado e solicitar aprovação. Mobile nativo após validação Web; não lançar em lojas sem autorização e conformidade. F2 e expansões não devem ser implementadas antecipadamente apenas por conveniência.

## 5. Protocolo de trabalho para agentes
Para cada tarefa, seguir:

**Planejar:** ler arquivos normativos, identificar dependências, critérios, riscos e impacto no schema. Registrar issue e plano de mudança. Escolher abordagem simples e modular. Se dividir entre agentes, atribuir arquivos/módulos não conflitantes, contratos claros e um responsável pela integração.

**Implementar:** branch feature/* ou fix/*; código tipado, módulos claros, validação servidor, autorização por recurso; não duplicar regras comerciais no frontend. Use OpenAPI como contrato, Drizzle como fonte de schema, adapters para IA e parceiros. Evite dependências desnecessárias. Não criar interfaces decorativas sem funcionalidade e não criar botões inertes como se funcionassem.

**Testar:** execute lint/typecheck, Vitest, Pytest, integração, Playwright e build conforme impacto. Teste falhas, permissões, dispositivos e idiomas. Registre comandos, resultados e evidência. Use fixtures sintéticas e mocks explicitamente identificados. Não chamar IA paga, serviços reais ou disparar mensagens durante testes automatizados. Nunca eliminar testes para ocultar defeitos.

**Debug:** reproduzir, registrar logs sanitizados, isolar causa, escrever teste regressivo, corrigir e executar novamente. Use Chrome DevTools, debugger Python, Node Inspector, Git diff/log/bisect quando necessário, GitHub Issues/Actions e Vercel Logs. Não considerar GitHub um debugger substituto.

**Documentar:** atualizar arquivos pertinentes, decisões arquiteturais (ADR), changelog, status, migrations e comandos. Registrar custo potencial, riscos, pontos não implementados e integração simulada versus real.

**Entregar:** preparar commit/PR quando ambiente e permissões permitirem; não inventar hash, link ou publicação. Apresentar relatório verificável. Não mergear main ou publicar produção sem aprovação.

## 6. Requisitos de UX a conferir em cada etapa
Use a especificação visual do Plano 01: fundo #121416, navegação #1C1F23, cards #282C31, laranja #FF6B00, realce #FF9140, texto #F4F5F7, secundário #969DA6; Inter/Manrope como candidatas. Home panorâmica, busca por texto/voz, vitrine de carros, filtros, cards profissionais. Loja própria com logo, capa, cores, showroom, contatos e estoque. Vendedor independente PRO com perfil e recomendações sem simular endereço físico. Áreas distintas para particular, PRO, loja, oficina, autopeças, seguros e administração. Dashboards responsivos, tabelas, gráficos e indicadores. Acessibilidade e estados vazios/erro/loading. Consulte referências oficiais e de UX dos Planos 01/02 sem copiar identidade de terceiros. Apresente screenshots reais obtidos por Playwright quando possível, identificando resolução e ambiente.

## 7. Critérios de segurança e IA que bloqueiam a entrega
Qualquer falha crítica impede declarar etapa pronta: vazamento de segredos/PII, acesso cruzado entre organizações, cobrança duplicada, publicação sem aprovação, imagem que mascara defeitos, placa exposta, anúncio multi-carro irregular, limiar de oferta revelado, notificação sem autorização, resultados IA inventados, incompatibilidade de versão técnica, integração não autorizada. Implementar logs auditáveis, consentimento, opt-out, rate limits, idempotência, proteção contra prompt injection e revisão humana. Separar ambiente real e teste; dados sintéticos não devem migrar à produção. Revisão legal Brasil/Paraguai, termos dos provedores gratuitos e licenças antes de operação comercial.

## 8. Documentação persistente no repositório
Copie os três planos para `docs/implementation/` preservando originais e versão. Gere `AGENTS.md` na raiz com resumo das regras invariáveis, referências aos três planos, política de testes, etapas e portões. Mantenha `README.md`, `ARCHITECTURE.md`, `BUSINESS_RULES.md`, `DATABASE.md`, `API.md`, `DESIGN_SYSTEM.md`, `AI_AGENTS.md`, `AI_PROVIDERS.md`, `SECURITY.md`, `TESTING.md`, `DEPLOYMENT.md`, `IMPLEMENTATION_PLAN.md`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `DECISIONS.md`. Não perder contexto entre sessões: novo agente lê primeiro AGENTS, status, decisões e planos. Registrar matriz de rastreabilidade com ID do requisito, etapa, arquivos, teste, estado e evidência.

## 9. Formato obrigatório de relatório ao final de cada etapa
```text
ETAPA: [número e nome]
STATUS: [concluída / parcial / bloqueada]
BASELINE: [revisão e commit se existente]
REQUISITOS ATENDIDOS: [IDs e descrição]
ARQUIVOS CRIADOS/MODIFICADOS: [caminhos]
DECISÕES E HIPÓTESES: [justificativa, ADR, pendências]
MIGRATIONS: [aplicadas ou pendentes, ambiente]
TESTES EXECUTADOS: [comando, resultado real, falhas]
TESTES NÃO EXECUTADOS: [motivo]
EVIDÊNCIAS: [logs sanitizados, screenshots, caminhos, PR real]
INTEGRAÇÕES: [real / sandbox / mock / pendente]
CUSTOS E LIMITES: [consumo real quando medido, estimativas identificadas]
RISCOS E BLOQUEIOS: [gravidade e solução proposta]
COMO VALIDAR MANUALMENTE: [passos reproduzíveis]
PRÓXIMA ETAPA PROPOSTA: [sem executá-la]
APROVAÇÃO NECESSÁRIA: [decisões do proprietário]
```

Nunca declare conclusão quando houver critério essencial pendente. Não invente resultados de testes, arquivos, repositórios ou deployments.

## 10. Pendências a manter abertas
Nome/logo; APIs automotivas definitivas, cobertura de Japão/Brasil/Paraguai e licenças; política de manuais; valores dos planos, créditos e pacotes; provedor de pagamentos de serviços da plataforma; regras de cancelamento/vencimento; remuneração de seguros e validação jurídica; fila e infraestrutura dos workers; política de retenção, RPO/RTO, provedor de e-mail e configuração de lojas mobile. Não travam a fundação local; travam somente operações dependentes. Use flags e fixtures seguras até aprovação.

## 11. Observações gerais obrigatórias para a execução
- Preserve integralmente as decisões aprovadas nos Planos 01 e 02. Exemplos de preços, indicadores, telas, nomes comerciais e dados fictícios não constituem regras definitivas.
- Nome comercial, logotipo, APIs automotivas definitivas, valores de assinaturas e créditos, política de manuais e provedores de pagamento permanecem em aberto. Não contratar serviços nem preencher lacunas com decisões comerciais irreversíveis. Registrar pendências em `DECISIONS.md` e `PROJECT_STATUS.md`.
- Pytest, Pydantic, Ruff, pnpm, uv e workers independentes de processamento pesado são recomendações técnicas complementares, não novas decisões comerciais aprovadas. Validar versões, licenças e compatibilidade prática antes da adoção. Demonstrar especialmente a integração FastAPI/driver Python/Turso, Drizzle/migrations e Better Auth/JWT/JWKS durante a fundação, quando houver credenciais autorizadas.
- Priorizar desenvolvimento local, navegador responsivo e PWA com dados fictícios. Preparar React Native + Expo desde a fundação, sem antecipar publicação nativa. Verificar condições comerciais da Vercel e franquias/licenças dos provedores de IA; bloquear chamadas pagas não autorizadas e não enviar dados pessoais reais a serviços de teste inadequados.
- Manter permanentemente os três documentos mestres no repositório GitHub privado, em `docs/implementation/`, com histórico de revisões. Preservar os originais e registrar alterações futuras aprovadas. O `AGENTS.md` deverá orientar qualquer novo agente a consultar esses documentos antes de trabalhar.
- A sequência da seção 4 é obrigatória. Somente a Etapa 01 está autorizada pelo comando inicial. Não avançar automaticamente após testes bem-sucedidos; apresentar evidências, pendências e solicitar autorização para a etapa seguinte. Nunca confundir as 12 etapas técnicas da Fase 1 com a Fase 2 comercial.
- Se houver incompatibilidade, ausência de acesso, falha de teste ou custo inesperado, registrar o problema e propor alternativas sem substituir unilateralmente a stack. Não declarar como executado o que foi somente planejado ou simulado.

## 12. Comando inicial
**Leia os três documentos integralmente. Inspecione o ambiente. Apresente o diagnóstico e o plano técnico da Etapa 01. Execute exclusivamente a fundação tecnológica local permitida conforme a seção 3. Ao finalizar, apresente o relatório da seção 9 e aguarde a aprovação do responsável antes de iniciar qualquer outra etapa.**
