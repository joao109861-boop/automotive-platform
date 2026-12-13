# DATABASE.md — Banco de Dados, Drizzle e Contrato com FastAPI

## 1. Política Única de Schema e Migrations

- **Fonte única de DDL:** `packages/database` (`drizzle-orm@0.45.4` + `drizzle-kit@0.31.11`).
- **Migrations aplicadas:**
  - `0000_hot_boomer.sql` (Etapa 01: `user`, `session`, `account`, `verification`, `jwks`, `foundation_probe_batches`, `foundation_probe_records`).
  - `0001_mean_pet_avengers.sql` (Etapa 03: `profiles`, `organizations`, `branches`, `roles`, `permissions`, `role_permissions`, `memberships`, `entitlements`, `user_consents`, `audit_logs`).
  - `0002_vengeful_robin_chapel.sql` (Etapa 04: `manufacturers`, `makes`, `vehicle_models`, `generations`, `markets`, `model_years`, `trims`, `engines`, `transmissions`, `vehicle_configurations`, `specification_sources`, `specifications`, `vehicles`, `vehicle_identifiers`).
  - `0003_noisy_swordsman.sql` (Etapa 05 — total 47 tabelas: `showroom_templates`, `showroom_branding`, `photo_capture_steps`, `listing_drafts`, `listing_draft_status_history`, `media_blobs`, `media_assets`, `credit_accounts`, `credit_reservations`, `credit_ledger`, `processing_jobs`, `media_versions`, `moderation_cases`, `approvals`, `presale_reports`, `presale_recommendations`).
  - `0004_quiet_kid_colt.sql` (Etapa 06 — total 57 tabelas: `listing_packages`, `listings`, `listing_prices`, `listing_conditions`, `listing_media`, `listing_publications`, `favorites`, `saved_searches`, `buyer_intents`, `ai_usage_events`).
  - `0005_little_jigsaw.sql` (Etapa 07 — total 74 tabelas: `plans`, `modules`, `plan_modules`, `subscriptions`, `publication_orders`, `payment_attempts`, `payment_webhook_events`, `private_offer_thresholds`, `offers`, `exchange_preferences`, `exchange_proposals`, `dealer_exchange_visibility`, `conversations`, `conversation_members`, `messages`, `notifications`, `outbox_events`).
  - `0006_flawless_lester.sql` (Etapa 08 — total 87 tabelas: `ownership_links`, `odometer_records`, `vehicle_history_events`, `manual_editions`, `maintenance_rules`, `workshops`, `workshop_specializations`, `service_catalog`, `service_requests`, `service_quotes`, `maintenance_records`, `maintenance_items`, `appointments`).
  - `0007_dapper_komodo.sql` (Etapa 09 — total 101 tabelas: `parts_categories`, `parts_suppliers`, `supplier_locations`, `supplier_specializations`, `parts_catalog`, `parts_oem_references`, `parts_vehicle_compatibility`, `supplier_products`, `parts_search_events`, `parts_requests`, `parts_leads`, `parts_quotes`, `parts_quote_items`, `parts_sales_reports`).
  - `0008`–`0011`: Marcos 1–4 (`cadastros-v2.ts`, `marco2-org-plans.ts`, `marco3-inventory-crm.ts`, `marco4-intelligence-radar.ts` — total 139 tabelas).
  - `0012_curious_susan_delgado.sql` (Módulo QR Code, Compartilhamento & Vendedores — total 144 tabelas): `store_sellers`, `listing_share_links`, `listing_qr_codes`, `seller_assignment_history`, `platform_message_templates`, além de colunas aditivas em `organizations`, `branches`, `listings`, `listing_events`, `crm_leads` e `sales_records`.
- **Proibição:** não introduzir Alembic ou segundo gerenciador de migrations no Python.
- **Execução controlada:** migrations são aplicadas explicitamente via `pnpm db:migrate` (`packages/database/src/migrate.ts`), nunca por request HTTP.
- **Acesso:** o frontend Web **não** consulta tabelas de domínio diretamente no Turso; Better Auth gerencia suas tabelas de identidade (`user`, `session`, `account`, `verification`, `jwks`) e o FastAPI gerencia dados de domínio através de repositórios parametrizados.

## 2. Driver Python (`libsql==0.1.11`) e Integridade Local/Remota

- `apps/api/app/core/database.py` suporta `file:` (desenvolvimento/testes locais) e `libsql://` / `https://` (Turso Cloud remoto com `TURSO_AUTH_TOKEN`).
- Em toda conexão são executados `PRAGMA foreign_keys = ON` e `PRAGMA busy_timeout = 5000`.
- Em banco local (`file:`), `PRAGMA journal_mode = WAL` e `PRAGMA synchronous = NORMAL` + `run_with_lock_retry` garantem segurança em acessos concorrentes.

## 3. Prova Técnica da Etapa 01

As tabelas `foundation_probe_batches` e `foundation_probe_records` (migration `0000_hot_boomer.sql`) comprovaram em testes automatizados (`Pytest` + `Vitest` integração):
1. Criação via Drizzle Kit em banco vazio.
2. Escrita parametrizada via FastAPI (Python) com inteiros monetários (`BRL`, `PYG`, `USD`), taxa de câmbio e timestamps UTC.
3. Rejeição de chave estrangeira inválida (`HTTP 422 foreign_key_violation`).
4. Rollback transacional explícito (`POST /api/v1/foundation/rollback-probe` com 0 linhas persistidas).
5. Escritas concorrentes (4 threads simultâneas) e leitura exata subsequente pelo SDK TypeScript (`@libsql/client` + Drizzle ORM).
