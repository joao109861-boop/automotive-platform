CREATE TABLE `listing_report_sponsorships` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`sponsor_user_id` text NOT NULL,
	`organization_id` text,
	`max_reports` integer,
	`consumed_reports` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sponsor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_listing_report_sponsorships_listing` ON `listing_report_sponsorships` (`listing_id`);--> statement-breakpoint
CREATE INDEX `idx_listing_report_sponsorships_vehicle` ON `listing_report_sponsorships` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `report_access_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text,
	`action` text NOT NULL,
	`report_id` text,
	`vehicle_id` text,
	`identifier_hash_prefix` text,
	`client_key_hash` text,
	`outcome` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`report_id`) REFERENCES `vehicle_reports`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_report_access_logs_report` ON `report_access_logs` (`report_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_report_access_logs_actor` ON `report_access_logs` (`actor_user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `report_entitlements` (
	`id` text PRIMARY KEY NOT NULL,
	`report_id` text NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`order_id` text,
	`access_type` text DEFAULT 'free_beta' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`granted_at` text NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`report_id`) REFERENCES `vehicle_reports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`order_id`) REFERENCES `report_orders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_report_entitlements_report_user` ON `report_entitlements` (`report_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `idx_report_entitlements_user` ON `report_entitlements` (`user_id`,`granted_at`);--> statement-breakpoint
CREATE TABLE `report_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`vehicle_id` text NOT NULL,
	`listing_id` text,
	`access_mode` text DEFAULT 'free_beta' NOT NULL,
	`amount_minor` integer DEFAULT 0 NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`idempotency_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_report_orders_idempotency` ON `report_orders` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_report_orders_user` ON `report_orders` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `vehicle_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`report_code` text NOT NULL,
	`authenticity_token` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`listing_id` text,
	`order_id` text,
	`version_number` integer DEFAULT 1 NOT NULL,
	`pipeline_version` text DEFAULT 'autoreport-v1.0' NOT NULL,
	`access_mode` text DEFAULT 'free_beta' NOT NULL,
	`sponsored_by_listing_id` text,
	`cutoff_at` text NOT NULL,
	`masked_identifier` text NOT NULL,
	`vehicle_summary_json` text NOT NULL,
	`dataset_json` text NOT NULL,
	`pdf_storage_key` text,
	`pdf_sha256` text,
	`status` text DEFAULT 'ready' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`order_id`) REFERENCES `report_orders`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`sponsored_by_listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_vehicle_reports_code` ON `vehicle_reports` (`report_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_vehicle_reports_auth_token` ON `vehicle_reports` (`authenticity_token`);--> statement-breakpoint
CREATE INDEX `idx_vehicle_reports_vehicle` ON `vehicle_reports` (`vehicle_id`,`created_at`);