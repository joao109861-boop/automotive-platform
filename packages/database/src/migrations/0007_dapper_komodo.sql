CREATE TABLE `parts_catalog` (
	`id` text PRIMARY KEY NOT NULL,
	`category_code` text NOT NULL,
	`canonical_name` text NOT NULL,
	`oem_code` text NOT NULL,
	`equivalent_codes_json` text DEFAULT '[]' NOT NULL,
	`reference_price_min_minor` integer,
	`reference_price_max_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`is_authorized_fixture` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`category_code`) REFERENCES `parts_categories`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_parts_catalog_cat` ON `parts_catalog` (`category_code`);--> statement-breakpoint
CREATE INDEX `idx_parts_catalog_oem` ON `parts_catalog` (`oem_code`);--> statement-breakpoint
CREATE TABLE `parts_categories` (
	`code` text PRIMARY KEY NOT NULL,
	`name_pt` text NOT NULL,
	`name_es` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `parts_leads` (
	`id` text PRIMARY KEY NOT NULL,
	`parts_request_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`delivery_status` text DEFAULT 'delivered' NOT NULL,
	`delivered_at` text NOT NULL,
	`viewed_at` text,
	FOREIGN KEY (`parts_request_id`) REFERENCES `parts_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `parts_suppliers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_parts_lead_request_supplier` ON `parts_leads` (`parts_request_id`,`supplier_id`);--> statement-breakpoint
CREATE INDEX `idx_parts_leads_supplier` ON `parts_leads` (`supplier_id`,`delivery_status`);--> statement-breakpoint
CREATE TABLE `parts_oem_references` (
	`id` text PRIMARY KEY NOT NULL,
	`part_catalog_id` text NOT NULL,
	`code_value` text NOT NULL,
	`code_type` text DEFAULT 'oem' NOT NULL,
	`manufacturer_brand` text NOT NULL,
	FOREIGN KEY (`part_catalog_id`) REFERENCES `parts_catalog`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_parts_oem_ref_code` ON `parts_oem_references` (`code_value`);--> statement-breakpoint
CREATE TABLE `parts_quote_items` (
	`id` text PRIMARY KEY NOT NULL,
	`parts_quote_id` text NOT NULL,
	`description` text NOT NULL,
	`oem_code` text,
	`quantity` integer DEFAULT 1 NOT NULL,
	`unit_price_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	FOREIGN KEY (`parts_quote_id`) REFERENCES `parts_quotes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_parts_quote_items_quote` ON `parts_quote_items` (`parts_quote_id`);--> statement-breakpoint
CREATE TABLE `parts_quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`parts_lead_id` text NOT NULL,
	`parts_request_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`responder_user_id` text NOT NULL,
	`total_price_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`manufacturer_brand` text NOT NULL,
	`condition` text DEFAULT 'new_oem' NOT NULL,
	`oem_code_confirmed` text,
	`delivery_days` integer DEFAULT 2 NOT NULL,
	`warranty_days` integer DEFAULT 90 NOT NULL,
	`availability_confirmed_in_quote` integer DEFAULT true NOT NULL,
	`notes` text,
	`status` text DEFAULT 'submitted' NOT NULL,
	`payment_notice` text DEFAULT 'Pagamento externo direto ao fornecedor; sem custódia da plataforma.' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`parts_lead_id`) REFERENCES `parts_leads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parts_request_id`) REFERENCES `parts_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `parts_suppliers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`responder_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_parts_quote_request_supplier` ON `parts_quotes` (`parts_request_id`,`supplier_id`);--> statement-breakpoint
CREATE INDEX `idx_parts_quotes_req` ON `parts_quotes` (`parts_request_id`);--> statement-breakpoint
CREATE TABLE `parts_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`requester_user_id` text NOT NULL,
	`vehicle_id` text,
	`configuration_id` text,
	`category_code` text NOT NULL,
	`part_query` text NOT NULL,
	`oem_code` text,
	`vehicle_summary` text NOT NULL,
	`country_code` text NOT NULL,
	`city` text NOT NULL,
	`preferred_part_type` text DEFAULT 'any' NOT NULL,
	`compatibility_status` text DEFAULT 'probable_verify_vin' NOT NULL,
	`authorized_distribution` integer DEFAULT true NOT NULL,
	`idempotency_key` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`requester_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`category_code`) REFERENCES `parts_categories`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `parts_requests_idempotency_key_unique` ON `parts_requests` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_parts_requests_requester` ON `parts_requests` (`requester_user_id`);--> statement-breakpoint
CREATE INDEX `idx_parts_requests_geo` ON `parts_requests` (`country_code`,`city`);--> statement-breakpoint
CREATE TABLE `parts_sales_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`parts_request_id` text NOT NULL,
	`parts_quote_id` text,
	`supplier_id` text NOT NULL,
	`reported_by_user_id` text NOT NULL,
	`declared_amount_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`evidence_status` text DEFAULT 'declared_by_partner' NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`parts_request_id`) REFERENCES `parts_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parts_quote_id`) REFERENCES `parts_quotes`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`supplier_id`) REFERENCES `parts_suppliers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reported_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_parts_sales_reports_sup` ON `parts_sales_reports` (`supplier_id`);--> statement-breakpoint
CREATE TABLE `parts_search_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`input_mode` text DEFAULT 'text' NOT NULL,
	`raw_query` text NOT NULL,
	`extracted_oem_code` text,
	`configuration_id` text,
	`result_count` integer DEFAULT 0 NOT NULL,
	`paid_call_blocked` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_parts_search_events_user` ON `parts_search_events` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `parts_suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`name` text NOT NULL,
	`country_code` text NOT NULL,
	`city` text NOT NULL,
	`region_label` text NOT NULL,
	`delivery_modes_json` text NOT NULL,
	`modular_subscription_status` text DEFAULT 'active_sandbox' NOT NULL,
	`has_optional_catalog` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `parts_suppliers_organization_id_unique` ON `parts_suppliers` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_parts_suppliers_country_city` ON `parts_suppliers` (`country_code`,`city`);--> statement-breakpoint
CREATE TABLE `parts_vehicle_compatibility` (
	`id` text PRIMARY KEY NOT NULL,
	`part_catalog_id` text NOT NULL,
	`configuration_id` text,
	`make_name` text NOT NULL,
	`model_name` text NOT NULL,
	`year_from` integer,
	`year_to` integer,
	`compatibility_confidence` text DEFAULT 'probable_verify_vin' NOT NULL,
	`notes` text,
	FOREIGN KEY (`part_catalog_id`) REFERENCES `parts_catalog`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_parts_compat_part` ON `parts_vehicle_compatibility` (`part_catalog_id`,`configuration_id`);--> statement-breakpoint
CREATE TABLE `supplier_locations` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`country_code` text NOT NULL,
	`city` text NOT NULL,
	`region_label` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `parts_suppliers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_supplier_locations_sup` ON `supplier_locations` (`supplier_id`);--> statement-breakpoint
CREATE TABLE `supplier_products` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`category_code` text NOT NULL,
	`part_catalog_id` text,
	`title` text NOT NULL,
	`manufacturer_brand` text NOT NULL,
	`oem_code` text,
	`equivalent_codes_json` text DEFAULT '[]' NOT NULL,
	`application_summary` text NOT NULL,
	`condition` text DEFAULT 'new_oem' NOT NULL,
	`optional_price_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`warranty_days` integer DEFAULT 90 NOT NULL,
	`description` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `parts_suppliers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_code`) REFERENCES `parts_categories`(`code`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`part_catalog_id`) REFERENCES `parts_catalog`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_supplier_products_sup` ON `supplier_products` (`supplier_id`,`category_code`);--> statement-breakpoint
CREATE TABLE `supplier_specializations` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_id` text NOT NULL,
	`make_name` text,
	`model_name` text,
	`category_code` text NOT NULL,
	`part_type` text DEFAULT 'all' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `parts_suppliers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_code`) REFERENCES `parts_categories`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_supplier_specs_sup` ON `supplier_specializations` (`supplier_id`);