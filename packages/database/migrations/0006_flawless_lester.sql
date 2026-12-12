CREATE TABLE `appointments` (
	`id` text PRIMARY KEY NOT NULL,
	`service_request_id` text NOT NULL,
	`service_quote_id` text NOT NULL,
	`workshop_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`requester_user_id` text NOT NULL,
	`scheduled_for` text NOT NULL,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`completion_odometer_km` integer,
	`completion_notes` text,
	`proof_reference` text,
	`maintenance_record_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_quote_id`) REFERENCES `service_quotes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workshop_id`) REFERENCES `workshops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requester_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`maintenance_record_id`) REFERENCES `maintenance_records`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_appointments_workshop` ON `appointments` (`workshop_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_appointments_vehicle` ON `appointments` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `maintenance_items` (
	`id` text PRIMARY KEY NOT NULL,
	`maintenance_record_id` text NOT NULL,
	`item_type` text NOT NULL,
	`description` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`unit_cost_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	FOREIGN KEY (`maintenance_record_id`) REFERENCES `maintenance_records`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_maintenance_items_rec` ON `maintenance_items` (`maintenance_record_id`);--> statement-breakpoint
CREATE TABLE `maintenance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`workshop_id` text,
	`service_code` text,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`performed_at` text NOT NULL,
	`odometer_km` integer,
	`total_cost_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`evidence_level` text DEFAULT 'declared' NOT NULL,
	`proof_document_ref` text,
	`warranty_days` integer,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`workshop_id`) REFERENCES `workshops`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_maintenance_records_vehicle` ON `maintenance_records` (`vehicle_id`,`performed_at`);--> statement-breakpoint
CREATE TABLE `maintenance_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`manual_edition_id` text,
	`configuration_id` text,
	`service_code` text NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`interval_km` integer,
	`interval_months` integer,
	`severe_interval_km` integer,
	`severe_interval_months` integer,
	`source_section_ref` text,
	`is_authorized_fixture` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`manual_edition_id`) REFERENCES `manual_editions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_maintenance_rules_cfg` ON `maintenance_rules` (`configuration_id`,`service_code`);--> statement-breakpoint
CREATE TABLE `manual_editions` (
	`id` text PRIMARY KEY NOT NULL,
	`configuration_id` text,
	`market_code` text NOT NULL,
	`title` text NOT NULL,
	`edition_year` integer NOT NULL,
	`official_source_url` text,
	`distribution_policy_status` text DEFAULT 'reference_link_only' NOT NULL,
	`is_verified_source` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`market_code`) REFERENCES `markets`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_manual_editions_cfg` ON `manual_editions` (`configuration_id`,`market_code`);--> statement-breakpoint
CREATE TABLE `odometer_records` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`recorded_by_user_id` text NOT NULL,
	`reading_km` integer NOT NULL,
	`recorded_at` text NOT NULL,
	`evidence_level` text DEFAULT 'declared' NOT NULL,
	`source_label` text NOT NULL,
	`rollback_review_flagged` integer DEFAULT false NOT NULL,
	`review_note` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recorded_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_odometer_vehicle` ON `odometer_records` (`vehicle_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `ownership_links` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`organization_id` text,
	`started_at` text NOT NULL,
	`ended_at` text,
	`is_current` integer DEFAULT true NOT NULL,
	`transfer_note` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_ownership_vehicle` ON `ownership_links` (`vehicle_id`,`is_current`);--> statement-breakpoint
CREATE INDEX `idx_ownership_user` ON `ownership_links` (`owner_user_id`);--> statement-breakpoint
CREATE TABLE `service_catalog` (
	`id` text PRIMARY KEY NOT NULL,
	`workshop_id` text NOT NULL,
	`service_code` text NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`estimated_duration_minutes` integer DEFAULT 90 NOT NULL,
	`reference_price_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`warranty_days` integer DEFAULT 90 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`workshop_id`) REFERENCES `workshops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_service_catalog_workshop` ON `service_catalog` (`workshop_id`);--> statement-breakpoint
CREATE TABLE `service_quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`service_request_id` text NOT NULL,
	`workshop_id` text NOT NULL,
	`responder_user_id` text NOT NULL,
	`parts_cost_minor` integer NOT NULL,
	`labor_cost_minor` integer NOT NULL,
	`total_cost_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`estimated_days` integer DEFAULT 1 NOT NULL,
	`warranty_days` integer DEFAULT 90 NOT NULL,
	`notes` text,
	`status` text DEFAULT 'submitted' NOT NULL,
	`payment_notice` text DEFAULT 'Pagamento direto à oficina fora da plataforma.' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workshop_id`) REFERENCES `workshops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`responder_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_service_quote_request_workshop` ON `service_quotes` (`service_request_id`,`workshop_id`);--> statement-breakpoint
CREATE INDEX `idx_service_quotes_req` ON `service_quotes` (`service_request_id`);--> statement-breakpoint
CREATE TABLE `service_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`requester_user_id` text NOT NULL,
	`category` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`country_code` text NOT NULL,
	`city` text NOT NULL,
	`preferred_date` text,
	`odometer_km` integer,
	`authorized_share_vehicle_history` integer DEFAULT true NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requester_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_service_requests_vehicle` ON `service_requests` (`vehicle_id`);--> statement-breakpoint
CREATE INDEX `idx_service_requests_requester` ON `service_requests` (`requester_user_id`);--> statement-breakpoint
CREATE INDEX `idx_service_requests_status` ON `service_requests` (`status`);--> statement-breakpoint
CREATE TABLE `vehicle_history_events` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`actor_user_id` text,
	`event_type` text NOT NULL,
	`evidence_level` text NOT NULL,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`occurred_at` text NOT NULL,
	`metadata_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_vehicle_history_vehicle` ON `vehicle_history_events` (`vehicle_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `workshop_specializations` (
	`id` text PRIMARY KEY NOT NULL,
	`workshop_id` text NOT NULL,
	`make_name` text,
	`model_name` text,
	`system_category` text NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`workshop_id`) REFERENCES `workshops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_workshop_specs_workshop` ON `workshop_specializations` (`workshop_id`);--> statement-breakpoint
CREATE TABLE `workshops` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`name` text NOT NULL,
	`country_code` text NOT NULL,
	`city` text NOT NULL,
	`region_label` text NOT NULL,
	`commercial_address` text,
	`provider_categories_json` text NOT NULL,
	`certifications_json` text DEFAULT '[]' NOT NULL,
	`monthly_subscription_status` text DEFAULT 'active_sandbox' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workshops_organization_id_unique` ON `workshops` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_workshops_country_city` ON `workshops` (`country_code`,`city`);