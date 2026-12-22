CREATE TABLE `listing_events` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`actor_user_id` text,
	`visitor_fingerprint_hash` text,
	`event_type` text NOT NULL,
	`source_channel` text DEFAULT 'web' NOT NULL,
	`country_code` text,
	`metadata_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_listing_events_listing_type` ON `listing_events` (`listing_id`,`event_type`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_listing_events_actor` ON `listing_events` (`actor_user_id`);--> statement-breakpoint
CREATE TABLE `search_events` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text,
	`visitor_fingerprint_hash` text,
	`query_text` text,
	`filters_json` text NOT NULL,
	`results_count` integer NOT NULL,
	`is_zero_results` integer DEFAULT false NOT NULL,
	`search_mode` text DEFAULT 'structured' NOT NULL,
	`country_code` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_search_events_created_at` ON `search_events` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_search_events_zero_results` ON `search_events` (`is_zero_results`);--> statement-breakpoint
CREATE TABLE `user_contact_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`phone_e164` text,
	`city` text,
	`country_code` text DEFAULT 'BR' NOT NULL,
	`email_confirmed_at` text,
	`phone_confirmed_at` text,
	`canonical_profile_code` text DEFAULT 'INDIVIDUAL' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`channel_or_kind` text NOT NULL,
	`target_value` text,
	`code_hash` text,
	`sandbox_code_preview` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`reviewer_user_id` text,
	`review_reason` text,
	`expires_at` text,
	`verified_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_user_verifications_user_kind` ON `user_verifications` (`user_id`,`channel_or_kind`);--> statement-breakpoint
CREATE INDEX `idx_user_verifications_status` ON `user_verifications` (`status`);--> statement-breakpoint
CREATE TABLE `vehicle_trade_ins` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`vehicle_id` text,
	`title` text NOT NULL,
	`make_model_summary` text NOT NULL,
	`model_year` integer NOT NULL,
	`odometer_km` integer,
	`condition_notes` text NOT NULL,
	`estimated_value_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`photo_urls_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_vehicle_trade_ins_user_status` ON `vehicle_trade_ins` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `verification_badges` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`badge_code` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`granted_by_user_id` text,
	`reason` text,
	`granted_at` text NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`granted_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_verification_badges_subject_code` ON `verification_badges` (`subject_type`,`subject_id`,`badge_code`);--> statement-breakpoint
CREATE INDEX `idx_verification_badges_subject` ON `verification_badges` (`subject_type`,`subject_id`);--> statement-breakpoint
CREATE TABLE `verification_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`verification_id` text NOT NULL,
	`user_id` text NOT NULL,
	`document_kind` text NOT NULL,
	`storage_key` text NOT NULL,
	`mime_type` text NOT NULL,
	`sha256_hex` text NOT NULL,
	`status` text DEFAULT 'uploaded' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`verification_id`) REFERENCES `user_verifications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_verification_docs_verif` ON `verification_documents` (`verification_id`);--> statement-breakpoint
CREATE INDEX `idx_verification_docs_user` ON `verification_documents` (`user_id`);