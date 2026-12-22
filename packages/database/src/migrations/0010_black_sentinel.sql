CREATE TABLE `crm_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`organization_id` text,
	`actor_user_id` text,
	`activity_type` text NOT NULL,
	`summary` text NOT NULL,
	`whatsapp_payload_text` text,
	`scheduled_for` text,
	`completed_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `crm_leads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_crm_activities_lead` ON `crm_activities` (`lead_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `crm_contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`owner_user_id` text NOT NULL,
	`name` text NOT NULL,
	`phone_e164` text,
	`email` text,
	`city` text,
	`country_code` text DEFAULT 'BR' NOT NULL,
	`origin_channel` text DEFAULT 'whatsapp' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_crm_contacts_org` ON `crm_contacts` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_crm_contacts_owner` ON `crm_contacts` (`owner_user_id`);--> statement-breakpoint
CREATE TABLE `crm_leads` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`branch_id` text,
	`owner_user_id` text NOT NULL,
	`assigned_user_id` text,
	`contact_id` text NOT NULL,
	`vehicle_id` text,
	`listing_id` text,
	`stage` text DEFAULT 'interest' NOT NULL,
	`budget_min_minor` integer,
	`budget_max_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`has_trade_in` integer DEFAULT false NOT NULL,
	`trade_in_notes` text,
	`loss_reason` text,
	`whatsapp_click_count` integer DEFAULT 0 NOT NULL,
	`last_activity_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assigned_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`contact_id`) REFERENCES `crm_contacts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_crm_leads_org_stage` ON `crm_leads` (`organization_id`,`stage`);--> statement-breakpoint
CREATE INDEX `idx_crm_leads_owner_stage` ON `crm_leads` (`owner_user_id`,`stage`);--> statement-breakpoint
CREATE INDEX `idx_crm_leads_branch` ON `crm_leads` (`branch_id`);--> statement-breakpoint
CREATE TABLE `inventory_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`period_id` text NOT NULL,
	`organization_id` text,
	`branch_id` text,
	`vehicle_id` text NOT NULL,
	`movement_type` text NOT NULL,
	`occurred_at` text NOT NULL,
	`actor_user_id` text,
	`reason` text,
	`metadata_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`period_id`) REFERENCES `inventory_periods`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_inventory_movements_period` ON `inventory_movements` (`period_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_inventory_movements_vehicle` ON `inventory_movements` (`vehicle_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `inventory_periods` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`owner_user_id` text NOT NULL,
	`branch_id` text,
	`vehicle_id` text NOT NULL,
	`cycle_number` integer DEFAULT 1 NOT NULL,
	`origin_cycle_id` text,
	`stock_category` text DEFAULT 'owned' NOT NULL,
	`third_party_authorization_ref` text,
	`third_party_authorization_expires_at` text,
	`stock_status` text DEFAULT 'in_stock' NOT NULL,
	`stock_entry_at` text NOT NULL,
	`stock_exit_at` text,
	`exit_reason` text,
	`listing_id` text,
	`listing_published_at` text,
	`sale_at` text,
	`acquisition_cost_minor` integer,
	`prep_cost_minor` integer DEFAULT 0 NOT NULL,
	`holding_daily_cost_minor` integer DEFAULT 0 NOT NULL,
	`asking_price_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`retroactive_reason` text,
	`created_by_user_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_inventory_periods_org_status` ON `inventory_periods` (`organization_id`,`stock_status`);--> statement-breakpoint
CREATE INDEX `idx_inventory_periods_branch_status` ON `inventory_periods` (`branch_id`,`stock_status`);--> statement-breakpoint
CREATE INDEX `idx_inventory_periods_vehicle_exit` ON `inventory_periods` (`vehicle_id`,`stock_exit_at`);--> statement-breakpoint
CREATE INDEX `idx_inventory_periods_owner_status` ON `inventory_periods` (`owner_user_id`,`stock_status`);--> statement-breakpoint
CREATE INDEX `idx_inventory_periods_origin_cycle` ON `inventory_periods` (`origin_cycle_id`);--> statement-breakpoint
CREATE TABLE `sales_records` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`branch_id` text,
	`owner_user_id` text NOT NULL,
	`seller_user_id` text,
	`period_id` text,
	`lead_id` text,
	`vehicle_id` text NOT NULL,
	`sale_at` text NOT NULL,
	`sale_price_minor` integer NOT NULL,
	`discount_minor` integer DEFAULT 0 NOT NULL,
	`acquisition_cost_minor` integer DEFAULT 0 NOT NULL,
	`prep_cost_minor` integer DEFAULT 0 NOT NULL,
	`holding_cost_minor` integer DEFAULT 0 NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`physical_exit_confirmed` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`seller_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`period_id`) REFERENCES `inventory_periods`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`lead_id`) REFERENCES `crm_leads`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_sales_records_org_sale` ON `sales_records` (`organization_id`,`sale_at`);--> statement-breakpoint
CREATE INDEX `idx_sales_records_owner_sale` ON `sales_records` (`owner_user_id`,`sale_at`);--> statement-breakpoint
CREATE TABLE `store_events` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`branch_id` text,
	`seller_user_id` text,
	`actor_user_id` text,
	`event_type` text NOT NULL,
	`source_channel` text DEFAULT 'web' NOT NULL,
	`country_code` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`seller_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_store_events_org` ON `store_events` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_store_events_seller` ON `store_events` (`seller_user_id`,`created_at`);