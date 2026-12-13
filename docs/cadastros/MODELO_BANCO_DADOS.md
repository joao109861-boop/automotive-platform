# MODELO_BANCO_DADOS.md — Arquitetura Drizzle + Turso/libSQL (Marcos 1–3)

**Última atualização:** 2026-12-12 (Marco 3)

## 1. Fonte Única de Esquema e Migrações
- Todos os schemas residem em `packages/database/src/schema/*.ts` com migrations SQL geradas via `drizzle-kit generate` em `packages/database/migrations/0000`–`0010`.
- Toda evolução entre marcos é **estritamente aditiva** para preservar histórico, chaves estrangeiras e dados existentes.
- Timestamps são armazenados em ISO-8601 UTC (`...Z`), com conversão para fuso local apenas na exibição, e valores monetários em inteiros (`..._minor`, centavos/guaranis) com `currency_code`.

## 2. Domínios de Tabelas
1. **Autenticação & Identidade (`auth.ts`, `identity.ts`, `cadastros-v2.ts`):**
   - `user`, `session`, `account`, `verification`, `jwks`, `profiles`, `organizations`, `branches`, `memberships`, `entitlements`, `audit_logs`, `user_contact_profiles`, `user_verifications`, `verification_documents` (somente tipos pessoais/físicos), `verification_badges`.
2. **Hierarquia, RBAC & Planos (`marco2-org-plans.ts`):**
   - `branch_locations`, `branch_physical_verifications`, `org_custom_roles`, `org_role_permissions`, `org_member_roles`, `member_scopes`, `hierarchy_links`, `features`, `plan_features`, `plan_feature_versions`, `add_on_products`, `subscription_add_ons`, `usage_counters`.
3. **Catálogo, AutoStudio, Marketplace, Comercial & Garagem (`vehicle-master.ts`, `autostudio.ts`, `marketplace.ts`, `commercial.ts`, `garage-service.ts`, `autoparts.ts`):**
   - `vehicles`, `vehicle_identifiers`, `listing_drafts`, `listings`, `vehicle_trade_ins`, `plans`, `subscriptions`, `publication_orders`, `offers`, `listing_events`, `search_events`.
4. **Estoque, Permanência, Vendas & CRM WhatsApp (`marco3-inventory-crm.ts`):**
   - `inventory_periods`, `inventory_movements`, `crm_contacts`, `crm_leads`, `crm_activities`, `sales_records`, `store_events`.

## 3. Segurança & Isolamento
- Todas as queries de leitura e escrita multi-tenant filtram por `organization_id` (e `branch_id` conforme `member_scopes`) ou por `owner_user_id` em lojas virtuais (`independent_pro`), negando acesso cruzado (`403`) no FastAPI antes de qualquer retorno.
- Não existem colunas, filas ou tabelas de verificação documental empresarial nem chat interno no CRM.
