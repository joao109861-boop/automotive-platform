CREATE TABLE `listing_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`version` integer NOT NULL,
	`trigger_event` text NOT NULL,
	`status` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency_code` text NOT NULL,
	`country_code` text NOT NULL,
	`city` text NOT NULL,
	`region_label` text NOT NULL,
	`odometer_km` integer,
	`odometer_unit` text DEFAULT 'km' NOT NULL,
	`front_tires_condition` text,
	`rear_tires_condition` text,
	`no_damages_declared` integer DEFAULT false NOT NULL,
	`seller_profile_type` text NOT NULL,
	`organization_id` text,
	`consent_record_id` text,
	`payload_json` text NOT NULL,
	`effective_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`consent_record_id`) REFERENCES `consent_records`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_listing_snapshots_listing_version` ON `listing_snapshots` (`listing_id`,`version`);--> statement-breakpoint
CREATE INDEX `idx_listing_snapshots_vehicle_time` ON `listing_snapshots` (`vehicle_id`,`effective_at`);--> statement-breakpoint
CREATE TABLE `vehicle_commercial_passages` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`passage_type` text NOT NULL,
	`actor_account_ref` text NOT NULL,
	`organization_id` text,
	`listing_id` text,
	`country_code` text NOT NULL,
	`region_generalized` text,
	`started_at` text NOT NULL,
	`ended_at` text,
	`end_reason` text,
	`start_odometer_km` integer,
	`end_odometer_km` integer,
	`evidence_level` text DEFAULT 'commercial' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_veh_comm_passages_vehicle_start` ON `vehicle_commercial_passages` (`vehicle_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `idx_veh_comm_passages_listing` ON `vehicle_commercial_passages` (`listing_id`);--> statement-breakpoint
CREATE TABLE `vehicle_damage_records` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`listing_id` text,
	`event_id` text,
	`photo_history_id` text,
	`component_zone` text NOT NULL,
	`damage_type` text NOT NULL,
	`severity` text DEFAULT 'minor' NOT NULL,
	`status` text DEFAULT 'current_damage' NOT NULL,
	`notes` text,
	`markers_json` text,
	`evidence_level` text DEFAULT 'declared' NOT NULL,
	`observed_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`event_id`) REFERENCES `vehicle_history_events`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`photo_history_id`) REFERENCES `vehicle_photo_history`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_veh_damage_records_vehicle_time` ON `vehicle_damage_records` (`vehicle_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE `vehicle_data_disputes` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`claimant_user_id` text NOT NULL,
	`reason` text NOT NULL,
	`evidence_notes` text,
	`status` text DEFAULT 'open' NOT NULL,
	`reviewer_user_id` text,
	`resolution_notes` text,
	`superseding_event_id` text,
	`created_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`claimant_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reviewer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_veh_data_disputes_status_time` ON `vehicle_data_disputes` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_veh_data_disputes_vehicle_status` ON `vehicle_data_disputes` (`vehicle_id`,`status`);--> statement-breakpoint
CREATE TABLE `vehicle_inspection_measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`inspection_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`component_key` text NOT NULL,
	`metric_type` text NOT NULL,
	`measured_value` text NOT NULL,
	`unit` text NOT NULL,
	`method` text,
	`equipment` text,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`inspection_id`) REFERENCES `vehicle_inspections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_veh_insp_meas_inspection` ON `vehicle_inspection_measurements` (`inspection_id`);--> statement-breakpoint
CREATE INDEX `idx_veh_insp_meas_vehicle` ON `vehicle_inspection_measurements` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `vehicle_inspections` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`event_id` text,
	`inspector_user_id` text NOT NULL,
	`organization_id` text,
	`inspection_type` text NOT NULL,
	`country_code` text DEFAULT 'BR' NOT NULL,
	`odometer_km` integer,
	`summary` text NOT NULL,
	`evidence_level` text DEFAULT 'partner_verified' NOT NULL,
	`performed_at` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`event_id`) REFERENCES `vehicle_history_events`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`inspector_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_veh_inspections_vehicle_time` ON `vehicle_inspections` (`vehicle_id`,`performed_at`);--> statement-breakpoint
CREATE TABLE `vehicle_photo_history` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`listing_id` text,
	`event_id` text,
	`media_version_id` text NOT NULL,
	`capture_step_code` text NOT NULL,
	`captured_at` text NOT NULL,
	`sha256_hash` text NOT NULL,
	`plate_anonymized` integer DEFAULT true NOT NULL,
	`is_virtual_environment` integer DEFAULT false NOT NULL,
	`consent_record_id` text,
	`authorization_scope` text DEFAULT 'anonymized_history_autoreport' NOT NULL,
	`redaction_status` text DEFAULT 'verified' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`event_id`) REFERENCES `vehicle_history_events`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`consent_record_id`) REFERENCES `consent_records`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_veh_photo_history_veh_listing_ver` ON `vehicle_photo_history` (`vehicle_id`,`listing_id`,`media_version_id`);--> statement-breakpoint
CREATE INDEX `idx_veh_photo_history_veh_step_time` ON `vehicle_photo_history` (`vehicle_id`,`capture_step_code`,`captured_at`);--> statement-breakpoint
ALTER TABLE `odometer_records` ADD `source_id` text;--> statement-breakpoint
ALTER TABLE `odometer_records` ADD `raw_value` integer;--> statement-breakpoint
ALTER TABLE `odometer_records` ADD `original_unit` text DEFAULT 'km' NOT NULL;--> statement-breakpoint
ALTER TABLE `vehicle_history_events` ADD `source_type` text DEFAULT 'platform' NOT NULL;--> statement-breakpoint
ALTER TABLE `vehicle_history_events` ADD `source_id` text;--> statement-breakpoint
ALTER TABLE `vehicle_history_events` ADD `organization_id` text REFERENCES organizations(id);--> statement-breakpoint
ALTER TABLE `vehicle_history_events` ADD `country_code` text;--> statement-breakpoint
ALTER TABLE `vehicle_history_events` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `vehicle_history_events` ADD `supersedes_event_id` text;