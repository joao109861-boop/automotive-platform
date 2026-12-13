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
5. **QR Code, Compartilhamento e Equipe Comercial (`qr-sellers.ts`, migration `0012_curious_susan_delgado.sql`, total 144 tabelas):**
   - `store_sellers`: cadastro comercial de vendedores (`organization_id`, `branch_id`, `user_id` nullable desacoplado da autenticação, `full_name`, `display_name`, `phone_country_code`, `phone_e164`, `whatsapp_e164`, `job_title`, `manager_seller_id`, `org_role_id`, `permissions_json`, `invitation_status`, `status`, `availability_status`, `hired_at`, `terminated_at`).
   - `listing_share_links`: links rastreáveis com `public_token` único e `source` (`qr_vehicle`, `dealer_share`, `seller_share`, `whatsapp`, `social`, `internal_search`, `direct`, `campaign`).
   - `listing_qr_codes`: registro dos QR Codes permanentes vinculados ao `share_link_id` (`qr_type`: `vehicle_windshield`, `sheet_a4`, `sheet_a5`, `label_100x100`, `standalone`).
   - `seller_assignment_history`: histórico preservado de atribuições e transferências de vendedores (`previous_seller_id`, `new_seller_id`, `changed_by_user_id`, `change_reason`, `assigned_at`).
   - `platform_message_templates`: templates multilíngues configuráveis de contato WhatsApp (`template_key`, `locale`, `body_template`).
   - Colunas aditivas em `organizations` (`commercial_whatsapp`, `default_seller_id`, `logo_url`), `branches` (`commercial_whatsapp`, `status`), `listings` (`public_id` único permanente, `branch_id`, `responsible_seller_id`, `backup_seller_id`, `stock_code`, `sheet_generated_at`, `sheet_generated_count`), `listing_events` (`organization_id`, `branch_id`, `seller_id`, `share_link_id`, `anonymous_session_id`, `is_bot_filtered`), `crm_leads` (`seller_id`, `customer_user_id`, `source`, `qualification_rule`, `closed_at`) e `sales_records` (`seller_id`, `listing_id`).

## 3. Segurança & Isolamento
- Todas as queries de leitura e escrita multi-tenant filtram por `organization_id` (e `branch_id` conforme `member_scopes`) ou por `owner_user_id` em lojas virtuais (`independent_pro`), negando acesso cruzado (`403`) no FastAPI antes de qualquer retorno.
- Não existem colunas, filas ou tabelas de verificação documental empresarial nem chat interno no CRM.
