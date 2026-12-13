# MATRIZ_PERMISSOES_PERFIS.md — Perfis Canônicos e Elegibilidade

**Última atualização:** 2026-12-12 (Marco 1)

## 1. Perfis Canônicos (Revisão 02) e Mapeamento no Banco

| Código Canônico | `profile_type` no banco (`profiles`) | Descrição | Cadastro Público |
|---|---|---|---|
| `GUEST` | *(não autenticado)* | Visitante anônimo | Não exige conta |
| `INDIVIDUAL` | `buyer` / `private_seller` | Pessoa física compradora e/ou anunciante particular | Sim (progressivo) |
| `PHYSICAL_DEALER` | `dealer` | Lojista / Concessionária com estabelecimento físico | Sim (progressivo) |
| `VIRTUAL_DEALER` | `independent_pro` | Vendedor independente profissional sem loja física | Sim (progressivo) |
| `PARTNER` | `workshop` / `parts_supplier` / `insurance_broker` | Parceiros operacionais (oficinas, autopeças, seguradoras) | Sim (módulos específicos) |
| `PLATFORM_ADMIN` | `admin` | Administração interna da plataforma | Não (atribuição interna) |

---

## 2. Matriz de Elegibilidade por Perfil (Marco 1 + Alvos dos Próximos Marcos)

Legenda: `S` = disponível | `N` = indisponível | `L` = limitado | `V` = verificação exigida | `P` = Premium/plano aplicável.

| Funcionalidade | `GUEST` | `INDIVIDUAL` | `PHYSICAL_DEALER` | `VIRTUAL_DEALER` | Enforcement Backend (Marco 1) |
|---|---|---|---|---|---|
| Pesquisa, fotos, preços e páginas públicas | S | S | S | S | Público (`GET /api/v1/marketplace/listings*`) |
| Contato via WhatsApp | **N** | **S** | **S** | **S** | `POST /api/v1/listings/{id}/whatsapp-click` exige `ActiveUserDep` (`401` visitante) |
| Comparação de veículos | **3 veículos** | **S** | **S** | **S** | `POST /api/v1/marketplace/compare` bloqueia `> 3` sem JWT (`403`) |
| Assistente IA de busca (texto/voz) | **N** | **S** | **S** | **S** | `POST /marketplace/search/intent` e `/ai/voice-intent` exigem `ActiveUserDep` (`401`) |
| Simulação matemática de financiamento | **N** | **S** | **S** | **S** | `POST /api/v1/marketplace/financing/simulate` exige `ActiveUserDep` (`401`) |
| Favoritos e buscas salvas | **N** | **S** | **S** | **S** | Endpoints exigem `ActiveUserDep` (`401`) |
| Proposta financeira formal | **N** | **V** | **V** | **V** | `POST /api/v1/offers` exige selo ativo `identity_verified` (`403`) |
| Veículo oferecido na troca | **N** | **S** | **S** | **S** | `/api/v1/trade-ins` separado da quota de anúncios |
| Anúncio público ativo | **N** | **1 gratuito** (+ pacote pago opcional para adicionais) | **P** | **P** | `publish_draft` aplica quota transacional por `owner_user_id` (`422`) |
| Chat interno na plataforma | **N** | **N** | **N** | **N** | Removido da UI; comunicação via WhatsApp |
| Loja Física Verificada (existência física) | N | N | V (Marco 2) | N | Sem selo documental empresarial |
| Hierarquia & RBAC / Estoque Entrada-Saída / Radar IA | N | P (Radar Marco 4) | S / P (Marcos 2–4) | S / P (Marcos 2–4) | Planejado para Marcos 2–4 |
| URL pública permanente (`/v/{publicId}`) e QR Code | **S** (somente dados públicos) | **S** | **S** | **S** | Acesso direto sem login; telefone/WhatsApp do vendedor nunca expostos em APIs públicas não autenticadas |
| Geração de fichas comerciais (PDF A4/A5/Etiqueta/lote) e PNG/SVG | **N** | **S** (anúncio próprio) | **S** | **S** (via RBAC da loja) | Registra indicador administrativo de geração (`sheet_generated_at`), sem presumir instalação física |
| Gestão da Equipe Comercial (`/app/team`, vendedores e transferências) | **N** | **N** | **S** (`sellers.manage`) | **S/V** (conforme RBAC) | Cadastro comercial separado da conta Better Auth; limite guiado pelo plano (`commercial_sellers`) |
