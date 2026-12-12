# PLANO_IMPLEMENTACAO_CADASTROS.md — Diagnóstico, Inventário e Marcos (Revisão 02)

**Data de referência:** 2026-12-12  
**Base técnica:** `automotive-platform` (branch `develop`)  
**Documento de origem:** `PLANO_IMPLEMENTACAO_CADASTROS_AUTOMOTIVO.md` (Revisão 02)

---

## 1. Diagnóstico do Código Existente (Etapa 0)

### 1.1 Inventário da Arquitetura Atual
- **Frontend Web:** Next.js 16.5.1 + React 19 + Tailwind CSS v4 + `next-intl` (`pt-BR` e `es-PY`), hospedado na Vercel (`apps/web`).
- **Backend API:** FastAPI (`apps/api`, Python 3.12 via `uv`), hospedado na Vercel (`apps/api/vercel.json`) com `APP_ENV=staging`, `AI_PAID_CALLS_ENABLED=false`, `NOTIFICATIONS_TEST_MODE=true`, `PAYMENTS_TEST_MODE=true`.
- **Banco de Dados:** Drizzle ORM + Turso/libSQL (`packages/database`). Estado pré-Marco 1: migrations `0000` a `0007` com **101 tabelas** cobrindo Auth, Identidade/Organizações, Vehicle Master, AutoStudio, Marketplace, Comercialização, AutoGarage/AutoService e AutoParts Connect.
- **Autenticação:** Better Auth com JWT `EdDSA` / JWKS (`/api/auth/jwks`) validado pelo FastAPI sem dependência de sessão na Vercel para chamadas API autenticadas.

### 1.2 Conflitos Resolvidos com Precedência da Revisão 02
| Tema | Estado anterior (Plano 01 / Etapas 01–09) | Regra vigente (Revisão 02) | Solução aplicada (Marco 1) |
|---|---|---|---|
| **Particular — Anúncio** | Pagamento por pacote em todos os anúncios | **1 anúncio ativo gratuito** por conta; histórico não consome quota | Quota transacional no backend (`0` ativos → publica grátis via `free_individual_active`; `>= 1` ativo → exige encerrar/vender ou pacote pago avulso / perfil profissional) |
| **Comunicação** | Chat interno + link WhatsApp | **Exclusivamente WhatsApp**; sem chat interno | Chat interno removido/ocultado da UI (`/marketplace/[id]` e `/app/commercial`); tabelas antigas preservadas no banco sem migração destrutiva |
| **Visitante (`GUEST`)** | Acessava busca IA e comparava até 4 itens; clicava WhatsApp | Compara até **3 veículos**; bloqueia WhatsApp, busca IA e financiamento | Endpoints `/marketplace/search/intent`, `/ai/voice-intent`, `/whatsapp-click`, `/financing/simulate` exigem usuário autenticado; `/marketplace/compare` limita visitante a 3 itens (`403` no 4º) |
| **Verificações e Selos** | Apenas `emailVerified` booleano e `organizations.verificationStatus` | Confirmação e-mail/telefone (OTP), identidade pessoal obrigatória para proposta formal, **zero verificação documental empresarial** | Tabelas `user_contact_profiles`, `user_verifications`, `verification_documents` (estritamente pessoais), `verification_badges` (nunca `company_verified`) |
| **Veículo de Troca** | Exigia veículo físico na quota geral | Cadastro de veículo de troca separado da quota de anúncio público | Tabela `vehicle_trade_ins` + `/api/v1/trade-ins` |

---

## 2. Divisão por Marcos Incrementais

- **Marco 1 (Etapas 0, 1 e 2 — Atual):** Backup local, inventário/documentação, schema aditivo `0008` (`cadastros-v2`), cadastro com telefone/cidade, OTP sandbox de e-mail/telefone, verificação documental pessoal opcional para anunciar / obrigatória para proposta formal, Visitante limitado a 3 comparativos sem WhatsApp/IA/financiamento, Particular com 1 anúncio ativo gratuito + encerramento/venda liberando quota, veículo de troca separado, simulador matemático de financiamento para cadastrados, WhatsApp sem chat interno na UI, e eventos `listing_events` / `search_events`.
- **Marco 2 (Etapas 3, 4 e 5):** Área de Hierarquia & RBAC configurável (`roles`, `permissions`, `member_scopes`, `hierarchy_links` anti-ciclo e proteção ao último proprietário), Mapa Leaflet + Geoapify por filial, Verificação de Existência Física por filial (sem verificação documental empresarial) e Matriz Editável de Planos × Funcionalidades.
- **Marco 3 (Etapas 6, 7 e 8):** Gestão de Estoque com `inventory_periods` / `inventory_movements` (`stock_entry_at`, `stock_exit_at`, transferências atômicas entre filiais, faixas de permanência), CRM completo (funil WhatsApp, atividades, perdas) e Dashboards reais.
- **Marco 4 (Etapas 9, 10, 11, 12 e 13):** Inteligência de mercado (IPD), B2B com visibilidade segmentada, Tarefa Diária IA Premium (`DAILY_AI_OPPORTUNITY_SCAN`) em worker server-side persistente, Reputação e Homologação final.
