CREATE TABLE `consent_records` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`vehicle_id` text,
	`listing_id` text,
	`purpose` text NOT NULL,
	`scope` text NOT NULL,
	`terms_version` text NOT NULL,
	`accepted_at` text NOT NULL,
	`revoked_at` text,
	`metadata_json` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_consent_records_user_purpose` ON `consent_records` (`user_id`,`purpose`);--> statement-breakpoint
CREATE INDEX `idx_consent_records_listing` ON `consent_records` (`listing_id`);--> statement-breakpoint
CREATE TABLE `vehicle_attribute_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`attribute_key` text NOT NULL,
	`value_text` text,
	`masked_value` text,
	`hmac_digest` text,
	`hmac_key_version` integer,
	`source_type` text NOT NULL,
	`source_id` text,
	`observed_at` text NOT NULL,
	`recorded_at` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_veh_attr_obs_vehicle_key_time` ON `vehicle_attribute_observations` (`vehicle_id`,`attribute_key`,`observed_at`);--> statement-breakpoint
CREATE TABLE `vehicle_identity_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`provisional_vehicle_id` text,
	`canonical_vehicle_id` text NOT NULL,
	`draft_id` text,
	`actor_user_id` text NOT NULL,
	`resolution_action` text NOT NULL,
	`mismatch_json` text,
	`review_status` text DEFAULT 'none' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`canonical_vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_veh_id_audit_canonical` ON `vehicle_identity_audit` (`canonical_vehicle_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_veh_id_audit_review_status` ON `vehicle_identity_audit` (`review_status`);--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `wizard_step` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `revision` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `idempotency_key` text;--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `wizard_payload_json` text;--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `identity_resolution_status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `identity_mismatch_json` text;--> statement-breakpoint
CREATE INDEX `idx_listing_drafts_idempotency` ON `listing_drafts` (`owner_user_id`,`idempotency_key`);--> statement-breakpoint
ALTER TABLE `listings` ADD `report_sponsorship_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `listings` ADD `report_sponsorship_max_reports` integer;--> statement-breakpoint
ALTER TABLE `vehicle_identifiers` ADD `hmac_digest` text;--> statement-breakpoint
ALTER TABLE `vehicle_identifiers` ADD `hmac_key_version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `vehicle_identifiers` ADD `market_code` text;--> statement-breakpoint
CREATE INDEX `idx_vehicle_identifiers_hmac` ON `vehicle_identifiers` (`identifier_type`,`hmac_digest`);--> statement-breakpoint
ALTER TABLE `vehicles` ADD `interior_color` text;--> statement-breakpoint
ALTER TABLE `vehicles` ADD `odometer_unit` text DEFAULT 'km' NOT NULL;--> statement-breakpoint
ALTER TABLE `vehicles` ADD `merged_into_vehicle_id` text;--> statement-breakpoint
CREATE INDEX `idx_vehicles_status` ON `vehicles` (`status`);