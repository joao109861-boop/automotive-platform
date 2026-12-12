CREATE TABLE `approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`media_version_id` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`decision` text NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_version_id`) REFERENCES `media_versions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_approvals_draft` ON `approvals` (`draft_id`);--> statement-breakpoint
CREATE INDEX `idx_approvals_version` ON `approvals` (`media_version_id`);--> statement-breakpoint
CREATE TABLE `credit_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_type` text NOT NULL,
	`owner_id` text NOT NULL,
	`available_credits` integer DEFAULT 0 NOT NULL,
	`reserved_credits` integer DEFAULT 0 NOT NULL,
	`is_sandbox` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_credit_accounts_owner` ON `credit_accounts` (`owner_type`,`owner_id`);--> statement-breakpoint
CREATE TABLE `credit_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`reservation_id` text,
	`entry_type` text NOT NULL,
	`delta_available` integer NOT NULL,
	`delta_reserved` integer NOT NULL,
	`balance_available_after` integer NOT NULL,
	`balance_reserved_after` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`description` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `credit_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reservation_id`) REFERENCES `credit_reservations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `credit_ledger_idempotency_key_unique` ON `credit_ledger` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_credit_ledger_account` ON `credit_ledger` (`account_id`);--> statement-breakpoint
CREATE TABLE `credit_reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`amount_credits` integer NOT NULL,
	`status` text DEFAULT 'reserved' NOT NULL,
	`reason` text NOT NULL,
	`reference_type` text NOT NULL,
	`reference_id` text NOT NULL,
	`created_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`account_id`) REFERENCES `credit_accounts`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `credit_reservations_idempotency_key_unique` ON `credit_reservations` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_credit_reservations_account` ON `credit_reservations` (`account_id`);--> statement-breakpoint
CREATE INDEX `idx_credit_reservations_status` ON `credit_reservations` (`status`);--> statement-breakpoint
CREATE TABLE `listing_draft_status_history` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`actor_user_id` text,
	`reason` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_draft_status_history_draft` ON `listing_draft_status_history` (`draft_id`);--> statement-breakpoint
CREATE TABLE `listing_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`organization_id` text,
	`title` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`asking_price_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`selected_template_id` text,
	`notes` text,
	`auto_saved_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`selected_template_id`) REFERENCES `showroom_templates`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_listing_drafts_owner` ON `listing_drafts` (`owner_user_id`);--> statement-breakpoint
CREATE INDEX `idx_listing_drafts_org` ON `listing_drafts` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_listing_drafts_vehicle` ON `listing_drafts` (`vehicle_id`);--> statement-breakpoint
CREATE INDEX `idx_listing_drafts_status` ON `listing_drafts` (`status`);--> statement-breakpoint
CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`organization_id` text,
	`capture_step_code` text NOT NULL,
	`storage_scope` text DEFAULT 'private' NOT NULL,
	`storage_backend` text NOT NULL,
	`storage_key` text NOT NULL,
	`original_filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`width_px` integer NOT NULL,
	`height_px` integer NOT NULL,
	`sha256_hash` text NOT NULL,
	`exif_stripped` integer DEFAULT true NOT NULL,
	`upload_status` text DEFAULT 'pending_upload' NOT NULL,
	`moderation_status` text DEFAULT 'pending' NOT NULL,
	`detected_vehicle_count` integer DEFAULT 1 NOT NULL,
	`plate_detected` integer DEFAULT false NOT NULL,
	`plate_bbox_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`capture_step_code`) REFERENCES `photo_capture_steps`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_media_assets_draft` ON `media_assets` (`draft_id`);--> statement-breakpoint
CREATE INDEX `idx_media_assets_owner` ON `media_assets` (`owner_user_id`);--> statement-breakpoint
CREATE INDEX `idx_media_assets_moderation` ON `media_assets` (`moderation_status`);--> statement-breakpoint
CREATE TABLE `media_blobs` (
	`storage_key` text PRIMARY KEY NOT NULL,
	`storage_scope` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`content_b64` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `media_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`media_asset_id` text NOT NULL,
	`version_kind` text NOT NULL,
	`template_id` text,
	`job_id` text,
	`storage_scope` text NOT NULL,
	`storage_key` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`width_px` integer NOT NULL,
	`height_px` integer NOT NULL,
	`sha256_hash` text NOT NULL,
	`is_virtual_environment` integer DEFAULT false NOT NULL,
	`plate_anonymized` integer DEFAULT false NOT NULL,
	`vehicle_preservation_score` integer DEFAULT 10000 NOT NULL,
	`approval_status` text DEFAULT 'pending_approval' NOT NULL,
	`approved_by_user_id` text,
	`approved_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`template_id`) REFERENCES `showroom_templates`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`job_id`) REFERENCES `processing_jobs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`approved_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_media_versions_asset` ON `media_versions` (`media_asset_id`);--> statement-breakpoint
CREATE INDEX `idx_media_versions_kind` ON `media_versions` (`version_kind`);--> statement-breakpoint
CREATE INDEX `idx_media_versions_approval` ON `media_versions` (`approval_status`);--> statement-breakpoint
CREATE TABLE `moderation_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`media_asset_id` text,
	`case_type` text NOT NULL,
	`severity` text NOT NULL,
	`status` text NOT NULL,
	`summary` text NOT NULL,
	`suggested_action` text NOT NULL,
	`reviewed_by_user_id` text,
	`review_notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_moderation_cases_draft` ON `moderation_cases` (`draft_id`);--> statement-breakpoint
CREATE INDEX `idx_moderation_cases_status` ON `moderation_cases` (`status`);--> statement-breakpoint
CREATE TABLE `photo_capture_steps` (
	`code` text PRIMARY KEY NOT NULL,
	`sort_order` integer NOT NULL,
	`is_required` integer DEFAULT true NOT NULL,
	`angle_group` text NOT NULL,
	`title_pt` text NOT NULL,
	`title_es` text NOT NULL,
	`guide_pt` text NOT NULL,
	`guide_es` text NOT NULL,
	`silhouette_key` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_photo_capture_steps_sort` ON `photo_capture_steps` (`sort_order`);--> statement-breakpoint
CREATE TABLE `presale_recommendations` (
	`id` text PRIMARY KEY NOT NULL,
	`report_id` text NOT NULL,
	`category` text NOT NULL,
	`priority` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`evidence_ref` text NOT NULL,
	`service_link_type` text NOT NULL,
	`is_optional` integer DEFAULT true NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`report_id`) REFERENCES `presale_reports`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_presale_recs_report` ON `presale_recommendations` (`report_id`);--> statement-breakpoint
CREATE TABLE `presale_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`version_number` integer NOT NULL,
	`completeness_score` integer NOT NULL,
	`photo_coverage_pct` integer NOT NULL,
	`price_guidance_status` text NOT NULL,
	`price_min_minor` integer,
	`price_max_minor` integer,
	`price_avg_minor` integer,
	`price_median_minor` integer,
	`price_sample_size` integer DEFAULT 0 NOT NULL,
	`price_currency_code` text NOT NULL,
	`price_region_label` text NOT NULL,
	`price_observed_at` text NOT NULL,
	`disclaimer_text` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_presale_reports_draft` ON `presale_reports` (`draft_id`);--> statement-breakpoint
CREATE TABLE `processing_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`media_asset_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`organization_id` text,
	`job_type` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`idempotency_key` text NOT NULL,
	`template_id` text,
	`reservation_id` text,
	`quoted_credits` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`lease_owner` text,
	`lease_expires_at` text,
	`heartbeat_at` text,
	`progress_pct` integer DEFAULT 0 NOT NULL,
	`simulate_failure` integer DEFAULT false NOT NULL,
	`error_code` text,
	`error_message_sanitized` text,
	`result_version_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_asset_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`template_id`) REFERENCES `showroom_templates`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`reservation_id`) REFERENCES `credit_reservations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `processing_jobs_idempotency_key_unique` ON `processing_jobs` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_processing_jobs_draft` ON `processing_jobs` (`draft_id`);--> statement-breakpoint
CREATE INDEX `idx_processing_jobs_asset` ON `processing_jobs` (`media_asset_id`);--> statement-breakpoint
CREATE INDEX `idx_processing_jobs_status` ON `processing_jobs` (`status`);--> statement-breakpoint
CREATE TABLE `showroom_branding` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`brand_label` text NOT NULL,
	`primary_color_hex` text NOT NULL,
	`accent_color_hex` text NOT NULL,
	`logo_text_override` text,
	`updated_by_user_id` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `showroom_branding_organization_id_unique` ON `showroom_branding` (`organization_id`);--> statement-breakpoint
CREATE TABLE `showroom_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name_pt` text NOT NULL,
	`name_es` text NOT NULL,
	`category_tags_json` text NOT NULL,
	`supported_angles_json` text NOT NULL,
	`palette_top_hex` text NOT NULL,
	`palette_bottom_hex` text NOT NULL,
	`floor_hex` text NOT NULL,
	`accent_hex` text NOT NULL,
	`license_status` text DEFAULT 'licensed_internal' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `showroom_templates_slug_unique` ON `showroom_templates` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_showroom_templates_active` ON `showroom_templates` (`is_active`);