CREATE TABLE `listing_qr_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`share_link_id` text NOT NULL,
	`qr_type` text DEFAULT 'vehicle_windshield' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`share_link_id`) REFERENCES `listing_share_links`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_listing_qr_codes_listing` ON `listing_qr_codes` (`listing_id`,`qr_type`);--> statement-breakpoint
CREATE TABLE `listing_share_links` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`public_token` text NOT NULL,
	`source` text DEFAULT 'qr_vehicle' NOT NULL,
	`seller_id` text,
	`created_by_user_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`seller_id`) REFERENCES `store_sellers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_listing_share_links_listing` ON `listing_share_links` (`listing_id`,`source`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_listing_share_links_token` ON `listing_share_links` (`public_token`);--> statement-breakpoint
CREATE TABLE `platform_message_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`template_key` text NOT NULL,
	`locale` text DEFAULT 'pt-BR' NOT NULL,
	`body_template` text NOT NULL,
	`updated_by_user_id` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`updated_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_platform_msg_tpl_key_locale` ON `platform_message_templates` (`template_key`,`locale`);--> statement-breakpoint
CREATE TABLE `seller_assignment_history` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`organization_id` text,
	`previous_seller_id` text,
	`new_seller_id` text,
	`previous_backup_seller_id` text,
	`new_backup_seller_id` text,
	`changed_by_user_id` text,
	`change_reason` text,
	`assigned_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`previous_seller_id`) REFERENCES `store_sellers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`new_seller_id`) REFERENCES `store_sellers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`previous_backup_seller_id`) REFERENCES `store_sellers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`new_backup_seller_id`) REFERENCES `store_sellers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`changed_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_seller_assignment_history_listing` ON `seller_assignment_history` (`listing_id`,`assigned_at`);--> statement-breakpoint
CREATE INDEX `idx_seller_assignment_history_org` ON `seller_assignment_history` (`organization_id`,`assigned_at`);--> statement-breakpoint
CREATE TABLE `store_sellers` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`branch_id` text,
	`user_id` text,
	`full_name` text NOT NULL,
	`display_name` text NOT NULL,
	`email` text,
	`phone_country_code` text DEFAULT '+55' NOT NULL,
	`phone_e164` text,
	`whatsapp_e164` text,
	`profile_photo_url` text,
	`job_title` text DEFAULT 'Consultor Comercial' NOT NULL,
	`manager_seller_id` text,
	`org_role_id` text,
	`permissions_json` text,
	`invitation_status` text DEFAULT 'not_invited' NOT NULL,
	`invitation_token` text,
	`status` text DEFAULT 'active' NOT NULL,
	`availability_status` text DEFAULT 'available' NOT NULL,
	`hired_at` text,
	`terminated_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`org_role_id`) REFERENCES `org_custom_roles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_store_sellers_org_status` ON `store_sellers` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_store_sellers_branch` ON `store_sellers` (`branch_id`);--> statement-breakpoint
CREATE INDEX `idx_store_sellers_user` ON `store_sellers` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_store_sellers_org_user_not_null` ON `store_sellers` (`organization_id`,`user_id`);--> statement-breakpoint
ALTER TABLE `listing_events` ADD `organization_id` text;--> statement-breakpoint
ALTER TABLE `listing_events` ADD `branch_id` text;--> statement-breakpoint
ALTER TABLE `listing_events` ADD `seller_id` text;--> statement-breakpoint
ALTER TABLE `listing_events` ADD `share_link_id` text;--> statement-breakpoint
ALTER TABLE `listing_events` ADD `anonymous_session_id` text;--> statement-breakpoint
ALTER TABLE `listing_events` ADD `is_bot_filtered` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_listing_events_org_source` ON `listing_events` (`organization_id`,`source_channel`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_listing_events_seller` ON `listing_events` (`seller_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `branches` ADD `commercial_whatsapp` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `commercial_whatsapp` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `default_seller_id` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `logo_url` text;--> statement-breakpoint
ALTER TABLE `crm_leads` ADD `seller_id` text;--> statement-breakpoint
ALTER TABLE `crm_leads` ADD `customer_user_id` text;--> statement-breakpoint
ALTER TABLE `crm_leads` ADD `source` text DEFAULT 'direct' NOT NULL;--> statement-breakpoint
ALTER TABLE `crm_leads` ADD `qualification_rule` text;--> statement-breakpoint
ALTER TABLE `crm_leads` ADD `closed_at` text;--> statement-breakpoint
ALTER TABLE `sales_records` ADD `seller_id` text;--> statement-breakpoint
ALTER TABLE `sales_records` ADD `listing_id` text;--> statement-breakpoint
ALTER TABLE `listings` ADD `branch_id` text REFERENCES branches(id);--> statement-breakpoint
ALTER TABLE `listings` ADD `public_id` text;--> statement-breakpoint
ALTER TABLE `listings` ADD `responsible_seller_id` text;--> statement-breakpoint
ALTER TABLE `listings` ADD `backup_seller_id` text;--> statement-breakpoint
ALTER TABLE `listings` ADD `stock_code` text;--> statement-breakpoint
ALTER TABLE `listings` ADD `sheet_generated_at` text;--> statement-breakpoint
ALTER TABLE `listings` ADD `sheet_generated_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_listings_public_id` ON `listings` (`public_id`);--> statement-breakpoint
CREATE INDEX `idx_listings_responsible_seller` ON `listings` (`responsible_seller_id`);