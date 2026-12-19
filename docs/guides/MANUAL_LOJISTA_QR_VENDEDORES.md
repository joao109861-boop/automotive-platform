# Manual de Utilização para Lojistas — QR Code, Compartilhamento e Equipe Comercial

## 1. Visão Geral

Este módulo integra os anúncios digitais publicados na plataforma com o atendimento presencial no pátio da loja, oferecendo:
- **QR Code e URL pública permanente (`/v/{publicId}`)** gerados automaticamente na publicação do veículo.
- **Fichas comerciais imprimíveis (PDF e impressão via navegador)** em 4 formatos (A4 completo, A5 compacto, etiqueta 100 × 100 mm e QR individual), com personalização e impressão em lote.
- **Gestão da Equipe Comercial (`/app/team` e aba Equipe Comercial em `/app/organization`)** separada da conta de autenticação Better Auth.
- **Direcionamento dinâmico via WhatsApp** com cadeia automática de substituição (vendedor responsável → substituto → responsável padrão da loja → WhatsApp da filial → WhatsApp geral da loja).
- **Dashboard de Métricas QR & Vendedores** integrado em `/app/inventory` e recomendações consultivas de IA (Premium).

---

## 2. Cadastrando sua Equipe Comercial

1. Acesse **Minha Conta (`/app`)** → clique em **Equipe Comercial & WhatsApp** (ou acesse diretamente `/app/team` ou `/app/organization` → aba **Equipe Comercial**).
2. No bloco **Fallback Comercial & WhatsApp da Loja**, informe o WhatsApp comercial geral da loja (formato internacional E.164, ex.: `+5511999990000`) e, opcionalmente, escolha o vendedor padrão.
3. No formulário **Cadastrar Vendedor**:
   - Preencha nome completo, nome de apresentação comercial, cargo, filial e WhatsApp (ex.: `+5511988887777`).
   - O vendedor pode ser cadastrado **antes** de possuir conta na plataforma; quando informar um e-mail, clique em **Convidar** para gerar convite (ou vincular automaticamente caso a conta já exista).
4. Para transferir veículos entre vendedores (ex.: férias ou desligamento), utilize **Transferência de Veículos em Lote**. Os QR Codes e links públicos **não mudam** após a transferência.

---

## 3. Publicando Veículos com Vendedor e QR Code Automático

1. Acesse **Vender / Anunciar (`/app/sell`)**.
2. Na etapa de publicação (Passo 4), selecione:
   - **Vendedor responsável pelo anúncio** (apenas vendedores ativos da sua loja).
   - **Vendedor substituto (opcional)** para cobertura automática em caso de ausência.
   - **Filial** e **Código interno em estoque** (opcional).
3. Ao publicar, o sistema exibe imediatamente a **Área de Compartilhamento**, contendo:
   - Código público permanente (`AF-XXXXXXXX`) e URL `/v/AF-XXXXXXXX`.
   - QR Code pronto para leitura em smartphones (Android e iOS) sem exigir aplicativo.
   - Botões **Copiar link**, **Compartilhar** (compartilhamento nativo no celular), **Compartilhar via WhatsApp**, **Baixar QR PNG/SVG**, **Imprimir ficha do veículo** e **Visualizar anúncio**.

---

## 4. Gerando Fichas Comerciais Individuais e em Lote

1. Na área de compartilhamento do anúncio ou em **Estoque (`/app/inventory`)**:
   - Clique em **Ficha** em um veículo específico, ou marque múltiplos veículos e clique em **Imprimir Fichas em Lote**.
2. Escolha o modelo desejado:
   - **Modelo A — Ficha completa (A4)**
   - **Modelo B — Ficha compacta (A5)**
   - **Modelo C — Etiqueta (100 × 100 mm)**
   - **Modelo D — QR Code individual**
3. Personalize os campos visíveis (preço, fotografia, nome do vendedor, telefone/WhatsApp, características técnicas, logotipo da loja, orientação retrato/paisagem).
4. Confira a pré-visualização e clique em **Baixar PDF** (ou **Imprimir**).
   > **Observação administrativa:** o sistema registra quantas vezes a ficha foi gerada/impressa, mas isso **não** presume que o papel foi efetivamente colado no veículo.

---

## 5. Experiência do Cliente na Loja Física & WhatsApp

- Ao apontar a câmera para o QR Code no para-brisa, o cliente abre diretamente `/v/{publicId}?src=qr_vehicle` em página responsiva mobile-first, sem redirecionamento para a página inicial e sem login obrigatório para ver fotos, especificações e preço atualizado.
- Visitantes **não** visualizam o telefone pessoal/comercial do vendedor. Ao clicar em **Falar com vendedor (WhatsApp)** após login, o sistema direciona ao WhatsApp do responsável ativo (ou aplica o fallback automático) com mensagem pré-preenchida editável contendo a identificação da visita na loja.
- Se o veículo for vendido, reservado, pausado, expirado ou removido, o QR Code antigo continua funcionando e exibe uma mensagem clara de indisponibilidade com sugestões de outros veículos disponíveis da mesma loja.

---

## 6. Métricas QR, Vendedores e Radar IA (Premium)

- Em **Estoque (`/app/inventory`) → aba Métricas QR & Vendedores**, acompanhe:
  - Leituras via QR Code (com filtragem automática de robôs/bots e deduplicação).
  - Sessões QR distintas estimadas (com aviso transparente de que o QR pode ser fotografado ou compartilhado fora da loja).
  - Comparativo entre interesse digital e QR, horários de pico, conversão por origem, desempenho por vendedor e por filial.
- Assinantes com direito **Premium** podem acionar o **Radar de Oportunidades Comerciais (QR & Estoque)** para receber recomendações fundamentadas em dados (ex.: muitos acessos QR com poucos cliques de contato, alto tempo em pátio), sempre com aprovação humana obrigatória.
