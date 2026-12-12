# Plano de Implementação 1 — Master Product Specification

**Projeto:** Plataforma Automotiva Inteligente (nome provisório)  
**Baseline:** Revisão 08 consolidada | 11/12/2026  
**Destinatário:** Google Antigravity  
**Documentos complementares:** `02_Technical_Architecture_Implementation.md` e `03_Antigravity_Master_Prompt.md`.

## 1. Missão e princípios
Construir um ecossistema automotivo para Brasil e Paraguai que acompanhe descoberta, compra, utilização, manutenção, seguro, revenda e, futuramente, reaproveitamento de peças. Não construir apenas um classificado com chatbot. O veículo físico é uma entidade permanente, distinta de anúncio, proprietário e configuração técnica. Compartilhar dados e serviços entre módulos, preservando permissões e independência comercial.

Classificação: F1 = piloto comercial inteligente; F2 = inteligência avançada; FUT = expansão futura; PEND = decisão em aberto. As últimas decisões do proprietário prevalecem sobre propostas anteriores. Não inventar preços, tarifas, parceiros, dados técnicos ou integrações disponíveis.

## 2. Regras comerciais aprovadas

| Tema | Regra |
|---|---|
| Países | Brasil e Paraguai; português/espanhol; BRL, PYG e USD; preservar moeda original, taxa/data de conversão quando aplicável |
| Particular | Pagamento por anúncio; pacotes de durações configuráveis; prazo começa na publicação |
| Independente profissional assinante | Anúncios ilimitados durante assinatura ativa; processamento de IA não ilimitado |
| Loja física | Assinatura modular; loja própria, identidade e showroom personalizados |
| Cadastro inicial | Progressivo, sem exigir inicialmente os campos empresariais anteriormente listados; credenciais mínimas para autenticação; endereço comercial necessário para caracterizar loja física verificada, não para criar conta |
| Mesa de negócios | Somente recebimento de ofertas; sem contrapropostas estruturadas, leilão ou aceite automático |
| Permutas | Particulares, profissionais e rede B2B entre concessionárias |
| Compra de veículos e peças | Pagamento fora da plataforma; não custodiar dinheiro da negociação |
| Comunicação | Chat interno e WhatsApp |
| Imagens | Cobrança desde o processamento, ainda no pré-anúncio; mostrar custo antes de executar |
| Venda concretizada | Declaração do vendedor, não confirmação bilateral obrigatória |
| Reputação | Reputação, benefícios, pontos e créditos; indicadores separados |
| Oficinas | Assinatura mensal; orçamento e agendamento, pagamento direto à oficina |
| Autopeças | Assinatura modular; catálogo opcional; todos os parceiros regionais compatíveis recebem lead autorizado; sem estoque e sem recomendações públicas |
| Seguros | Modelo B: marketplace com corretora habilitada parceira; preparar evolução futura ao Modelo C (corretora própria) |
| Financiamento | Integração completa na F2, conforme parceiros; pagamento do veículo permanece externo |
| Locação e desmanches | FUT; marketplace transacional de peças também FUT |
| Gestão de frotas | Excluída |
| Política de manuais | PEND; não redistribuir documentos sem autorização |

## 3. Perfis e áreas exclusivas
Uma conta pode assumir múltiplos perfis autorizados. Cada área possui navegação, dashboard e permissões próprias, não apenas um menu genérico. Separar dados de organizações e filiais.

- **Comprador:** pesquisa, filtros, favoritos, comparativos, ofertas, alertas, permutas, chat, Minha Garagem, peças, serviços e seguros.
- **Vendedor particular:** anúncios individuais, rascunhos, preparação, estúdio, pagamentos de publicação, ofertas e permutas, conversas, indicadores básicos, créditos; sem página profissional de recomendações; não expor endereço residencial.
- **Vendedor independente assinante:** profissional sem estabelecimento próprio; perfil comercial, especializações por marca/modelo/segmento/preço/região, veículos próprios e de terceiros autorizados, consignação/intermediação, estoque comercial de veículos (lista de anúncios), showroom personalizado, inteligência comercial, recomendações públicas, ofertas e permutas, assinatura ilimitada. Sem exigir estabelecimento físico.
- **Loja física/concessionária:** página comercial própria, endereço georreferenciado para perfil verificado, logotipo, capa, cores, showroom, descrição, horários, contatos, localização, filiais, equipes, estoque de veículos, ofertas, permutas B2B, recomendações públicas, dashboard e módulos contratados. Cadastro progressivo de razão social, CNPJ/RUC, responsável, endereço, documentos e fachada. Não publicar selo de verificação sem verificação efetiva.
- **Oficina/prestador:** página, serviços, especializações, agenda, orçamentos, manutenção registrada, assinatura, indicadores. Prestadores incluem estética, pneus, rodas, mecânica, autoelétrica, funilaria, películas e inspeção.
- **Autopeças:** perfil empresarial, especializações, leads, propostas, catálogo opcional, assinatura modular e dashboard; não exibir avaliações ou recomendações públicas.
- **Corretora/seguradora:** perfil e produtos autorizados, solicitações, propostas, documentos, indicadores e renovação quando habilitada.
- **Admin/moderador:** configuração comercial, dados, revisão, auditoria, custos de IA e segurança. Separar privilégios administrativos.
- **Instituições financeiras:** F2. Desmanches e locadoras: FUT.

## 4. Design System e experiência visual
Identidade premium escura, cinza grafite e laranja; moderna, sofisticada, limpa e responsiva. Nome e logo definitivos pendentes. Tokens iniciais propostos: fundo #121416, navegação #1C1F23, cards #282C31, ação #FF6B00, realce #FF9140, texto #F4F5F7, secundário #969DA6. Inter ou Manrope; contraste acessível, foco visível, estados de carregamento/erro/vazio, ícones consistentes, animações discretas, números legíveis. Laranja para ações, não para todos os textos. Não copiar marcas de referência.

**Home:** cabeçalho com logo, busca, favoritos, conta; banner panorâmico de fotografia automotiva premium em grafite, busca principal por texto e microfone, atalhos Comprar/Vender/Permutar/Seguro/Peças/Manutenção; cards com foto grande, preço, ano, km, localização, condição de permuta e compatibilidade quando calculável. Filtros tradicionais sempre disponíveis.

**Loja própria:** composição inspirada em sites de concessionárias premium (hero panorâmico, fachada ou showroom, logotipo destacado, identidade individual, vitrine de cards profissionais, filtros laterais no desktop e gaveta mobile, contatos e horários, mapa, estoque, sobre nós, Mesa de Negócios, Permutas, Recomendações). Permitir cores/logo/banner próprios, respeitando contraste. URL interna amigável; domínio próprio futuro opcional. Showroom exclusivo com logo e cores aplicados ao cenário, nunca alterando o carro.

**Perfil profissional independente:** retrato/logo, identificação profissional verificada quando aplicável, região, especializações, vitrine, métricas comerciais autorizadas, recomendações, ofertas e permutas. Não simular loja física.

**Dashboards:** sidebar no desktop, navegação adaptada mobile, KPIs em cards, tabelas filtráveis, séries históricas, barras, funis, estados e ações claras; filtros país/período/organização. Não apresentar números fictícios como reais.

**Referências funcionais para pesquisa do Antigravity:** https://www.autotrader.co.uk/ ; https://www.cars.com/ ; https://www.cargurus.com/ ; https://www.carmax.com/ ; https://www.webmotors.com.br/ ; https://www.spyne.ai/ ; https://phyron.com/ ; https://impel.ai/ ; https://www.ravin.ai/ ; https://www.monk.ai/ . Consultar somente como referência de UX e capacidade, não copiar conteúdo protegido.

## 5. Vehicle Master — catálogo técnico (F1)
Hierarquia: fabricante > marca > modelo > geração > ano-modelo > mercado de origem > versão > configuração técnica > unidade física (VIN/chassi validado, inclusive formatos não padronizados quando legítimos). Registrar motor, código/motorização, potência, torque, transmissão, combustível, consumo urbano/rodoviário, autonomia, carroceria, tração, dimensões, peso, capacidade de carga/reboque, equipamentos, segurança, opcionais. Distinguir ano de fabricação de ano-modelo, mercado de origem de país de venda, direção original/convertida quando documentada.

Fontes candidatas: NHTSA vPIC, FuelEconomy.gov, VehiclesDB, CarSpecsAPI, fabricantes e dados autorizados locais. Verificar licenças, cobertura Brasil/Paraguai/Japão, limites e versão exata. Normalizar unidades, guardar origem, data, confiança e evidência por campo. Dados ausentes não devem ser inventados; permitir correção revisada e catálogo próprio. Não misturar versões de mercados distintos.

## 6. AutoMarket — descoberta e anúncio (F1)
Busca convencional e linguagem natural por texto/voz; aplicação urbana, familiar, rural, executiva, transporte remunerado, viagens, elétrica, consumo, orçamento, manutenção, seguro, conforto, segurança, capacidade e preferências. IA extrai intenção estruturada, explica filtros e usa catálogo real; perguntar quando necessário e permitir ajuste. Não criar veículos inexistentes.

**Vehicle Match Score:** ranking personalizado por critérios explícitos, pesos configuráveis e cobertura de dados; requisitos obrigatórios eliminam incompatíveis; explicar pontos positivos e negativos e não confundir pontuação com probabilidade de qualidade. Comparar anúncios reais ou configurações do catálogo, distinguindo cada um.

**Página de anúncio:** galeria, imagens originais anonimizadas, ficha técnica, preço, localização aproximada para particulares, perfil do vendedor, condições comerciais, chat/WhatsApp, ofertas, permuta, favoritos, comparação, vantagens/desvantagens, problemas e recalls, preço de mercado, passaporte, manutenção próxima, manual autorizado, seguro informado e simulador, custo de propriedade e assistente técnico por texto/voz. Identificar dados declarados, comprovados, estimados e indisponíveis.

**Comparador:** preço, versão, motor, potência, torque, transmissão, consumo, autonomia, dimensões, carga, segurança, conforto, tecnologia, peças, manutenção, problemas documentados, quilometragem, revenda, depreciação e seguro. Comparar cobertura equivalente de seguros. TCO inclui combustível, manutenção, seguro, depreciação, impostos/financiamento quando informados; parâmetros editáveis e premissas visíveis. Não misturar custo de aquisição e depreciação como despesas duplicadas.

## 7. AutoStudio e preparação comercial (F1/F2)
Fluxo: criar rascunho > upload manual ou captura guiada > validação/moderação > orçamento de processamento > confirmação/cobrança > processamento > relatório de preparação > melhorias opcionais > aprovação individual ou em lote > pacote de publicação/assinatura válida > publicar. Salvar progresso automaticamente. Estados: rascunho, em análise, relatório disponível, em preparação, reavaliação, pronto, publicado, em negociação, vendido, expirado, retirado, bloqueado. Transições auditadas; não publicar automaticamente.

**Showroom F1:** biblioteca de fundos com perspectivas por ângulo: deserto, praia, natureza selvagem, loja de luxo, fazenda, trilha, urbano, estúdio neutro, garagem clássica. Seleção pelo anunciante e recomendação por categoria. Segmentar carro, preservar pixels/contorno, compor fundo e sombra externa, otimizar arquivo; logo e identidade de loja nos ambientes. Comparação antes/depois, aprovar/rejeitar, novo processamento mediante custo informado. Preservar originais privadas e disponibilizar versões originais anonimizadas ao público. Mostrar indicação de ambiente virtual.

**Integridade obrigatória:** nunca remover riscos, amassados, ferrugem, manchas ou defeitos; não mudar cor, proporções, pneus, rodas, acessórios, equipamentos ou aparência real; não inventar ângulos; iluminação não pode esconder defeitos. Detectar e ocultar placa dianteira/traseira e inserir placa publicitária digital da plataforma respeitando perspectiva. Não expor placa nas versões públicas originais. Remover/bloquear conteúdo impróprio da publicação, imagens irrelevantes e dados pessoais expostos; moderar com justificativa e revisão humana. Uma unidade à venda por anúncio: detectar dois ou mais veículos oferecidos no mesmo anúncio para evitar pagamento; distinguir carros ao fundo e montagens do mesmo carro; sugerir separar em rascunhos. Duplicidade do mesmo veículo pode ser sinal auxiliar, não confundir com regra central nem bloquear intermediário autorizado sem revisão.

**Fotografia guiada F1:** sequência com contornos e instruções: frontal diagonal esquerda, frente, frontal direita, lateral direita, traseira diagonal direita, traseira, traseira diagonal esquerda, lateral esquerda, painel, bancos dianteiros/traseiros, porta-malas, motor, rodas/pneus, odômetro e avarias. Upload manual alternativo. F2: avaliação de ângulo/distância/nitidez/reflexos/iluminação em tempo real e captura automática.

**Relatório pré-venda F1:** analisar condição aparente e qualidade de informação, comparar unidades equivalentes, sugerir limpeza de bancos, calota, verificação de pneus, película, fotos, manutenção e documentação. Prioridade, evidência, custo estimado quando houver dados, ligação com oficinas/estética/pneus/autopeças. Estados pendente, já solucionado, aguardando comprovação, verificado, não aplicável, melhoria opcional dispensada. Permitir novas fotos e reavaliação. Não afirmar diagnóstico mecânico por imagem. Não condicionar publicação à compra de estética; riscos relevantes encaminhados para revisão. Recomendar preço mínimo/máximo/média/mediana com amostra, data e região; vendedor escolhe valor final. F2: inspeção avançada, comparação com vendas reais e previsão comercial.

**360° F2:** sequência real de fotos externas, panoramas internos, zoom, hotspots de detalhes e defeitos; não fabricar vistas como se fossem reais. Vídeos comerciais automatizados F2, preservando integridade.

## 8. Ofertas, permutas e comunicação (F1)
**Mesa de negócios:** anunciante habilita ofertas e define valor privado que considera interessante; notificar imediatamente se oferta alcançar limite. Mostrar ofertas recebidas, visualizadas e arquivadas, permitir contato. Não revelar limiar ao comprador nem ao assistente. Não implementar contraproposta estruturada, leilão, aceite automático ou pagamento do veículo. Métricas: volume, média, máxima, diferença do anunciado, tempo de resposta e conversão declarada.

**Permuta:** aceita/não aceita; marcas, modelos, versões, anos, km, transmissão, condição, documentação, valor máximo, diferença em dinheiro, aceita maior valor ou qualquer veículo para avaliação. Vincular unidades e anúncios; propostas de troca e avaliação estimada individual; rede B2B privada de lojas habilitadas, estoque marcado para troca, preferências, filtros e histórico. F2: correspondência automática entre estoques. Não fechar negócio automaticamente.

**Chat:** mensagens e anexos autorizados vinculados ao anúncio/solicitação; WhatsApp inicialmente por link; medir clique e origem sem presumir conteúdo externo. Bloquear abuso, denunciar, controlar compartilhamento de dados.

## 9. Inteligência comercial e notificações (F1/F2)
Registrar impressões, visualizações únicas, buscas, favoritos, comparações, contatos, propostas, cliques WhatsApp, alterações de preço, tempo de publicação, expiração e retirada. Encerrar anúncio com declaração do vendedor: data, preço efetivo (opcional/incentivado), km, permuta, origem da venda, melhorias e motivo de retirada se não vendido. Não chamar declaração de transação comprovada.

Preço mínimo/máximo/média/mediana, tamanho da amostra, período, versão, região, km e estado; separar preços pedidos, declarados e documentados; excluir/anotar extremos e duplicações. Histórico temporal real desde a coleta; não inventar passado. F2: depreciação e previsão com intervalos de incerteza, validação temporal, sem promessa de retorno. Alertas de redução de preço, novas oportunidades, modelos alternativos e tendências quando sustentados pelos dados.

**Buyer Matching:** ao publicar anúncio, identificar buscas salvas, intenções, favoritos, comparações e visitas recentes compatíveis; filtros de preço/ano/versão/região, decaimento temporal e consentimento. Enviar e-mail/notificação interna e push quando disponível; WhatsApp apenas autorizado. Preferências, frequência, cancelamento, deduplicação. Antes da publicação, vendedor pode ver demanda potencial agregada, nunca lista privada de visitantes. F2: previsões e inteligência de estoque comercial (veículos, não peças).

## 10. Confiabilidade técnica e biblioteca (F1/F2)
Vantagens/desvantagens separadas entre modelo e unidade. Recalls, boletins, reclamações, histórico de quebras e problemas crônicos: fabricantes, órgãos oficiais, relatos de usuários, oficinas, fóruns e especialistas autorizados. F1: coleta estruturada e consulta de fontes disponíveis; F2: pesquisa automatizada web/vídeos e agrupamento semântico.

Agente Automotive Researcher: Gemini para vídeo multimodal, Whisper para transcrição autorizada; extrair componente, sintoma, km, versão, data, autor, URL e timestamp; relacionar sinônimos (câmbio, transmissão, trancos, demora no engate), deduplicar relatos e distinguir manutenção normal de falha. Classificar motor, transmissão, suspensão, direção, freios, eletrônica, climatização, carroceria, multimídia, híbrido/elétrico, segurança. Exibir número de fontes independentes, faixa/km médio quando informado, evidência e limitações; frequência de reclamações não é taxa de falha. Não rotular problema crônico sem evidência adequada. Recall: pendente, solucionado, não aplicável, não verificado; verificar aplicação ao chassi e mercado. Comunidade registra experiência, consumo, custos, km e relatos por texto/voz; incentivar contribuições legítimas, inclusive negativas.

**Manuais:** localizar fonte oficial, identificar edição/mercado/versão, anexar somente se permitido ou vincular URL oficial. Política documental pendente; F1 permite associação revisada e estrutura de manutenção; F2 extração avançada. Extrair páginas e seções, intervalos km/tempo, uso severo, óleo, filtros, transmissão, correias, velas, freios, arrefecimento, pneus, limites de carga e instruções. Não inventar intervalo (82.000 km foi exemplo hipotético). Exibir próxima manutenção e não confirmada se não houver prova de realização. Custos futuros estimados com dados locais, quando disponíveis.

## 11. AutoPassport, Minha Garagem e AutoService (F1)
Passaporte permanente por unidade física: histórico de proprietários protegido, anúncios, km datados, origem, comprovantes, manutenção, inspeção, preço e seguro com acesso adequado. Detectar queda de km e encaminhar para revisão, não acusar fraude automaticamente. Níveis de evidência: declarado, documentado, verificado por parceiro, inspecionado. Transferência de vínculo preserva histórico técnico e protege identidade anterior.

Minha Garagem: veículo, km, valor estimado, manutenção próxima, custos e consumo, seguro e vencimento, histórico, busca de peças, ofertas opcionais e revenda simplificada. Atualizar km por solicitação periódica. Sem gestão de frotas.

Oficinas e prestadores: especialização por marca/modelo/configuração, motor, transmissão, sistema, equipamentos, certificações, serviços, agenda/capacidade, garantia, preços e região. Selecionar por compatibilidade, distância, disponibilidade e evidência. Manutenção por km ou tempo, considerando uso severo e histórico; projetar prazo conforme km mensal com premissas. Solicitar orçamentos autorizados, comparar peças/mão de obra/prazo/garantia, agendar e confirmar serviço; registrar comprovantes no passaporte. Pagamento externo. Assinatura mensal; composição modular das oficinas ainda proposta, não aprovada. F2: automação autorizada de solicitações e previsão agregada regional.

## 12. AutoParts Connect (F1)
Público: proprietários, oficinas, vendedores e concessionárias. Comprador pode pesquisar custos sem obrigar geração de lead. Busca por fotografia, palavras, voz, modelo/configuração, VIN e código OEM. Identificar peça e código com confiança; pedir mais dados, não diagnosticar sintomas como peça certa. Confirmar compatibilidade pelo código/configuração e fornecedor. Catálogo opcional, com produto, foto, categoria, marca, código fabricante/OEM/equivalentes, aplicações, condição, original/OEM/aftermarket, preço opcional, garantia e descrição. Sem controle de quantidade, inventário, reposição, compras ou ERP.

Parceiros cadastram região, marcas/modelos, categorias, especialização, tipo de peça, entrega, contato. Após autorização, distribuir a TODOS ativos e compatíveis da região, sem prioridade excludente por plano; deduplicar e evitar spam. Parceiro responde preço, fabricante, condição, prazo, garantia, código e disponibilidade confirmada na proposta. Cliente compara objetivamente, escolhe e negocia via chat/WhatsApp; pagamento externo. Sem estrelas, avaliações ou recomendações públicas de autopeças.

Dashboard parceiro: leads recebidos, pendentes, propostas, vendas declaradas, conversão, ticket, tempo de resposta, origem e categoria. Admin: demanda não atendida, pesquisas vs solicitações vs propostas vs vendas, preços min/max/média/mediana, prazo, códigos e modelos mais procurados, demanda regional. Integrar com relatório pré-venda, Minha Garagem e manutenção; orçamento combinado de peças e mão de obra. F2: identificação visual avançada, previsão de demanda, radar de importação e integrações externas. FUT: marketplace transacional, desmanches autorizados, rastreabilidade de peças de origem, verificação jurídica por país.

## 13. AutoInsurance e AutoFinance
F1 Modelo B: corretoras habilitadas responsáveis por intermediação, análise, contratação e sinistros. Portal de parceiros com produtos, coberturas, exclusões, limites, franquias, veículos aceitos, solicitações, resposta manual e documentos. Simulador com premissas claras e comparação de propostas equivalentes; separar valor estimado de cotação real. Anunciante pode informar seguro anual atualmente pago, seguradora, cobertura, franquia, vigência e comprovante privado; publicação do valor opcional autorizada. Não garantir tarifa ao comprador. Incluir seguro anual/mensal no comparador e TCO, métricas por região, perfil, modelo e cobertura. Minha Garagem: apólice privada, contato e assistência, lembretes de vencimento; F2: API, contratação integrada pelo parceiro, novas cotações autorizadas, renovação e assistência em sinistro. Não assumir risco, emitir apólice ou negar sinistro pela IA. Evolução Modelo C depende de habilitação. Remuneração e operação dependem de validação jurídica em ambos países.

F2 AutoFinance: simulação, entrada, prazo, parcela, custo total, comparação de instituições, solicitação, pré-análise e contratação sob responsabilidade do parceiro, dados compartilhados mediante autorização, acompanhamento. Nenhuma custódia do pagamento do carro.

## 14. Reputação, recomendações, pontos e créditos
Separar LQS (completude/qualidade do anúncio), SRS (reputação comercial), pontos de colaboração e saldo de créditos. Pesos configuráveis: ficha, fotos, documentação, manutenção, km, condições e seguro opcional; não penalizar indevidamente dados indisponíveis ou privacidade. Pontuar contribuições verificáveis, venda declarada, preço informado, relatos, correções e feedback independentemente de positividade. Limites, deduplicação, prevenção de fraude, auditoria e recurso. Reputação não comprável. Créditos para publicação, processamento, destaques e serviços elegíveis; proposta inicial sem saque/transferência. Não cobrar duas vezes nem descontar em falha técnica; mostrar orçamento antes do processamento.

Recomendações públicas somente lojas físicas e vendedores independentes assinantes entre anunciantes; oficinas podem ter avaliações de serviços conforme escopo anterior; autopeças não. Distinguir atendimento, visita, negociação, permuta e pós-venda; não apresentar avaliação como compra verificada sem prova. IA resume temas e pontos de melhoria, com moderação e direito de resposta.

## 15. Dashboards e indicadores
| Área | Indicadores essenciais |
|---|---|
| Comprador | favoritos, alertas, compatibilidade, propostas, comparativos e custos |
| Particular | visitas, favoritos, ofertas, dias restantes, qualidade, créditos |
| Loja/PRO | anúncios ativos, estoque comercial, dias em estoque, demanda sem oferta, preço, leads, vendas declaradas, conversão, tempo de resposta, permutas, desempenho por vendedor/filial quando aplicável, margem/capital quando informados |
| Oficina | solicitações, resposta, agenda, serviços executados, ticket, conversão, especialização, demanda futura agregada F2 |
| Autopeças | seção 12, sem estoque nem avaliações públicas |
| Seguro | simulações, cotações, propostas, contratações informadas, prêmios, conversão, renovações e remuneração autorizada |
| Admin | usuários por perfil, lojas, PRO, oficinas, autopeças, corretores, anúncios, leads, vendas declaradas, receitas por módulo, MRR, cancelamentos, moderação, custos IA, créditos, processamento, países/moedas |
| IA | provedor/modelo, tokens, áudio/vídeo, fotos, custo estimado/real, latência, falhas, cache, créditos e margem por funcionalidade |

Separar eventos e denominadores, período, moeda e país; exibir sem dados quando necessário. Administração configura planos, módulos, preços, durações, limites, créditos, pesos, países, permissões e regras de moderação sem alterar código.

## 16. Agentes e limites
AI Buyer, Seller, Studio, Photographer, Content Guardian, Pricing, Comparator, Technical, Reliability, Automotive Researcher, Manual Researcher, Passport, Pre-Sale, Buyer Matching, Exchange, Maintenance, Parts Recognition/Search/Compatibility/Matching/Quote Analyst/Market/Demand/Import, Insurance Quote/Coverage/Market/Renewal/Policy Reader/Claims Assistant, Commercial Intelligence, Fraud e Finance. Compartilham gateway, ferramentas, dados e permissões; não precisam de modelos independentes. Algoritmos tradicionais para cálculos, filtros e transações. Ações externas somente autorizadas, sem decisões financeiras/regulatórias autônomas. Citar evidências, distinguir inferência e fato, não inventar.

## 17. Critérios de produto e limites de fase
F1: todos os fluxos básicos acima; integração técnica comprovada, não somente telas. F2: 360°, captura em tempo real, inspeção avançada, análise de vídeos/web em escala, problemas crônicos avançados, interpretação automatizada de manuais, previsão de depreciação, vídeos comerciais, permutas B2B automáticas, previsões de demanda, manutenção automática autorizada, integrações de seguros, financiamento completo, identificação avançada de peças e radar de importação. FUT: desmanches, locação, marketplace transacional de peças. Gestão de frotas excluída.

Pendências: nome/logo, preços e duração exata dos pacotes, política de manuais, APIs automotivas definitivas, provedores de pagamento de serviços da plataforma, remuneração de seguros, infraestrutura de workers em produção, privacidade e requisitos legais locais. Não transformar sugestões de preços ou módulos em decisões aprovadas. Usar configurações de teste e feature flags; bloquear lançamento real dependente de pendências.
