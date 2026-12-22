CREATE TABLE `conversation_members` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role_in_conversation` text NOT NULL,
	`joined_at` text NOT NULL,
	`last_read_at` text,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_conversation_members_pair` ON `conversation_members` (`conversation_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `idx_conversation_members_user` ON `conversation_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`buyer_user_id` text NOT NULL,
	`seller_user_id` text NOT NULL,
	`organization_id` text,
	`subject` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`buyer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`seller_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_conversations_listing` ON `conversations` (`listing_id`);--> statement-breakpoint
CREATE INDEX `idx_conversations_buyer` ON `conversations` (`buyer_user_id`);--> statement-breakpoint
CREATE INDEX `idx_conversations_seller` ON `conversations` (`seller_user_id`);--> statement-breakpoint
CREATE TABLE `dealer_exchange_visibility` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`enabled_for_b2b` integer DEFAULT true NOT NULL,
	`wholesale_notes` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dealer_exchange_visibility_listing_id_unique` ON `dealer_exchange_visibility` (`listing_id`);--> statement-breakpoint
CREATE INDEX `idx_dealer_b2b_org` ON `dealer_exchange_visibility` (`organization_id`);--> statement-breakpoint
CREATE TABLE `exchange_preferences` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`accepts_exchange` integer DEFAULT false NOT NULL,
	`accepted_makes_json` text,
	`min_model_year` integer,
	`max_odometer_km` integer,
	`max_value_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`accepts_higher_value` integer DEFAULT false NOT NULL,
	`accepts_any_for_evaluation` integer DEFAULT false NOT NULL,
	`notes` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_preferences_listing_id_unique` ON `exchange_preferences` (`listing_id`);--> statement-breakpoint
CREATE TABLE `exchange_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`target_listing_id` text NOT NULL,
	`proposer_user_id` text NOT NULL,
	`proposer_organization_id` text,
	`target_owner_user_id` text NOT NULL,
	`offered_vehicle_id` text,
	`offered_listing_id` text,
	`offered_summary` text NOT NULL,
	`estimated_value_minor` integer,
	`cash_difference_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`is_b2b` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'received' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`target_listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`proposer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`proposer_organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`target_owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`offered_vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`offered_listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_exchange_proposals_target` ON `exchange_proposals` (`target_listing_id`);--> statement-breakpoint
CREATE INDEX `idx_exchange_proposals_proposer` ON `exchange_proposals` (`proposer_user_id`);--> statement-breakpoint
CREATE INDEX `idx_exchange_proposals_owner` ON `exchange_proposals` (`target_owner_user_id`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`sender_user_id` text NOT NULL,
	`body` text NOT NULL,
	`attachment_url` text,
	`is_flagged_abuse` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sender_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_messages_conversation` ON `messages` (`conversation_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `modules` (
	`key` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`category` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`is_read` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_notifications_user` ON `notifications` (`user_id`,`is_read`,`created_at`);--> statement-breakpoint
CREATE TABLE `offers` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`buyer_user_id` text NOT NULL,
	`seller_user_id` text NOT NULL,
	`organization_id` text,
	`amount_minor` integer NOT NULL,
	`currency_code` text NOT NULL,
	`message` text,
	`status` text DEFAULT 'received' NOT NULL,
	`met_private_threshold` integer DEFAULT false NOT NULL,
	`viewed_at` text,
	`archived_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`buyer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`seller_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_offers_listing` ON `offers` (`listing_id`);--> statement-breakpoint
CREATE INDEX `idx_offers_buyer` ON `offers` (`buyer_user_id`);--> statement-breakpoint
CREATE INDEX `idx_offers_seller` ON `offers` (`seller_user_id`);--> statement-breakpoint
CREATE TABLE `outbox_events` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text NOT NULL,
	`recipient_user_id` text,
	`payload_json` text NOT NULL,
	`status` text DEFAULT 'sandbox_logged' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`recipient_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_outbox_channel` ON `outbox_events` (`channel`,`created_at`);--> statement-breakpoint
CREATE TABLE `payment_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`provider` text DEFAULT 'sandbox_mock' NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency_code` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`idempotency_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_attempts_idempotency_key_unique` ON `payment_attempts` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_payment_attempts_user` ON `payment_attempts` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_payment_attempts_target` ON `payment_attempts` (`target_type`,`target_id`);--> statement-breakpoint
CREATE TABLE `payment_webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`provider_event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`signature_valid` integer NOT NULL,
	`payload_json` text NOT NULL,
	`processed_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_webhook_events_provider_event_id_unique` ON `payment_webhook_events` (`provider_event_id`);--> statement-breakpoint
CREATE INDEX `idx_webhook_events_provider` ON `payment_webhook_events` (`provider`,`event_type`);--> statement-breakpoint
CREATE TABLE `plan_modules` (
	`plan_code` text NOT NULL,
	`module_key` text NOT NULL,
	PRIMARY KEY(`plan_code`, `module_key`),
	FOREIGN KEY (`plan_code`) REFERENCES `plans`(`code`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`module_key`) REFERENCES `modules`(`key`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `plans` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`target_profile_type` text NOT NULL,
	`billing_cycle` text DEFAULT 'monthly' NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`unlimited_listings` integer DEFAULT false NOT NULL,
	`ai_credits_monthly_allowance` integer DEFAULT 0 NOT NULL,
	`pricing_status` text DEFAULT 'sandbox_pending_commercial_approval' NOT NULL,
	`is_sandbox` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `private_offer_thresholds` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`offers_enabled` integer DEFAULT true NOT NULL,
	`min_interesting_amount_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `private_offer_thresholds_listing_id_unique` ON `private_offer_thresholds` (`listing_id`);--> statement-breakpoint
CREATE TABLE `publication_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`package_code` text NOT NULL,
	`listing_id` text,
	`amount_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`paid_at` text,
	`published_at` text,
	`expires_at` text,
	`idempotency_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`package_code`) REFERENCES `listing_packages`(`code`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `publication_orders_idempotency_key_unique` ON `publication_orders` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_pub_orders_user` ON `publication_orders` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_pub_orders_status` ON `publication_orders` (`status`);--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`plan_code` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`starts_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`grace_until` text,
	`auto_renew` integer DEFAULT false NOT NULL,
	`is_sandbox` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`plan_code`) REFERENCES `plans`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_subscriptions_user` ON `subscriptions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_subscriptions_org` ON `subscriptions` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_subscriptions_status` ON `subscriptions` (`status`);