CREATE TABLE `ai_usage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`task_name` text NOT NULL,
	`user_id` text,
	`organization_id` text,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`latency_ms` integer NOT NULL,
	`estimated_cost_micros` integer DEFAULT 0 NOT NULL,
	`paid_call_blocked` integer DEFAULT true NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_ai_usage_events_task` ON `ai_usage_events` (`task_name`);--> statement-breakpoint
CREATE TABLE `buyer_intents` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`input_mode` text NOT NULL,
	`raw_query` text NOT NULL,
	`extracted_intent_json` text NOT NULL,
	`ai_provider_used` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_buyer_intents_user` ON `buyer_intents` (`user_id`);--> statement-breakpoint
CREATE TABLE `favorites` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`listing_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_favorites_user_listing` ON `favorites` (`user_id`,`listing_id`);--> statement-breakpoint
CREATE INDEX `idx_favorites_user` ON `favorites` (`user_id`);--> statement-breakpoint
CREATE TABLE `listing_conditions` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`condition_summary` text NOT NULL,
	`accepts_financing_external` integer DEFAULT true NOT NULL,
	`has_service_records` integer DEFAULT false NOT NULL,
	`declared_annual_insurance_minor` integer,
	`declared_insurance_currency` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `listing_conditions_listing_id_unique` ON `listing_conditions` (`listing_id`);--> statement-breakpoint
CREATE TABLE `listing_media` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`media_version_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_cover` integer DEFAULT false NOT NULL,
	`is_virtual_environment` integer DEFAULT false NOT NULL,
	`plate_anonymized` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_version_id`) REFERENCES `media_versions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_listing_media_listing` ON `listing_media` (`listing_id`);--> statement-breakpoint
CREATE TABLE `listing_packages` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`seller_scope` text NOT NULL,
	`name_pt` text NOT NULL,
	`name_es` text NOT NULL,
	`duration_days` integer NOT NULL,
	`is_sandbox` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `listing_packages_code_unique` ON `listing_packages` (`code`);--> statement-breakpoint
CREATE TABLE `listing_prices` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency_code` text NOT NULL,
	`fx_rate_micros` integer,
	`fx_quoted_at` text,
	`is_current` integer DEFAULT true NOT NULL,
	`recorded_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_listing_prices_listing` ON `listing_prices` (`listing_id`);--> statement-breakpoint
CREATE INDEX `idx_listing_prices_current` ON `listing_prices` (`is_current`);--> statement-breakpoint
CREATE TABLE `listing_publications` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`package_id` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`is_sandbox` integer DEFAULT true NOT NULL,
	`started_at` text NOT NULL,
	`expires_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`package_id`) REFERENCES `listing_packages`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `listing_publications_idempotency_key_unique` ON `listing_publications` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_listing_publications_listing` ON `listing_publications` (`listing_id`);--> statement-breakpoint
CREATE TABLE `listings` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`configuration_id` text,
	`owner_user_id` text NOT NULL,
	`organization_id` text,
	`seller_profile_type` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`country_code` text NOT NULL,
	`region_label` text NOT NULL,
	`city` text NOT NULL,
	`approximate_location_only` integer DEFAULT true NOT NULL,
	`accepts_exchange` integer DEFAULT false NOT NULL,
	`exchange_notes` text,
	`published_at` text NOT NULL,
	`expires_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `listings_draft_id_unique` ON `listings` (`draft_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `listings_slug_unique` ON `listings` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_listings_status` ON `listings` (`status`);--> statement-breakpoint
CREATE INDEX `idx_listings_country` ON `listings` (`country_code`);--> statement-breakpoint
CREATE INDEX `idx_listings_owner` ON `listings` (`owner_user_id`);--> statement-breakpoint
CREATE INDEX `idx_listings_vehicle` ON `listings` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `saved_searches` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`label` text NOT NULL,
	`query_text` text NOT NULL,
	`filters_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_saved_searches_user` ON `saved_searches` (`user_id`);