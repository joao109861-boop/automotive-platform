# BUSINESS_RULES.md — Resumo Normativo de Regras de Negócio

A fonte normativa integral é [`docs/implementation/01_Master_Product_Specification.md`](../implementation/01_Master_Product_Specification.md). Na Etapa 01 nenhuma regra comercial foi antecipada em telas; apenas a fundação de tipos e banco já respeita as restrições abaixo:

- **Países e Moedas:** Brasil e Paraguai; idiomas `pt-BR` e `es-PY`; moedas `BRL`, `PYG` e `USD` armazenadas em **inteiros de unidade monetária mínima** (`amount_minor`), preservando moeda original ISO e opcionalmente taxa (`fx_rate_micros`) e timestamp UTC da cotação (`fx_quoted_at`).
- **Veículo Físico vs Anúncio vs Configuração:** entidades independentes (implementação a partir da Etapa 04).
- **Perfis e Permissões:** contas com múltiplos perfis e isolamento estrito entre organizações/filiais (Etapa 03).
- **Comercialização e Limites (Etapas 05–10):**
  - Particular paga por anúncio; assinante independente PRO tem anúncios ilimitados sem IA ilimitada; loja física e autopeças com assinatura modular; oficina assinatura mensal.
  - Mesa de negócios apenas recebimento de ofertas (limiar privado, sem contraproposta/leilão/aceite automático).
  - Pagamentos de compra de veículos e peças sempre externos à plataforma (sem custódia).
  - Venda declarada pelo vendedor (nunca rotular como transação comprovada sem prova).
  - Autopeças sem controle de estoque e sem recomendações/avaliações públicas.
  - Seguros Modelo B com corretora habilitada; gestão de frotas **excluída**; locação/desmanches **FUT**.
