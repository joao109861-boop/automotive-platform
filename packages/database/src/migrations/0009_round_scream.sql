CREATE TABLE `add_on_products` (
	`code` text PRIMARY KEY NOT NULL,
	`name_pt` text NOT NULL,
	`name_es` text NOT NULL,
	`feature_key` text,
	`quota_increment` integer,
	`amount_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`feature_key`) REFERENCES `features`(`key`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `branch_locations` (
	`branch_id` text PRIMARY KEY NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`formatted_address` text NOT NULL,
	`city` text NOT NULL,
	`state_region` text,
	`postal_code` text,
	`country_code` text DEFAULT 'BR' NOT NULL,
	`geocode_source` text DEFAULT 'manual_pin' NOT NULL,
	`pin_confirmed_at` text,
	`confirmed_by_user_id` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`confirmed_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_branch_locations_country_city` ON `branch_locations` (`country_code`,`city`);--> statement-breakpoint
CREATE TABLE `branch_physical_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`branch_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`submitted_by_user_id` text NOT NULL,
	`responsible_user_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`facade_photo_key` text,
	`address_evidence_key` text,
	`notes` text,
	`location_pin_confirmed` integer DEFAULT false NOT NULL,
	`reviewer_user_id` text,
	`review_reason` text,
	`reviewed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`submitted_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`responsible_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_branch_phys_verif_branch` ON `branch_physical_verifications` (`branch_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_branch_phys_verif_org` ON `branch_physical_verifications` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_branch_phys_verif_status` ON `branch_physical_verifications` (`status`);--> statement-breakpoint
CREATE TABLE `features` (
	`key` text PRIMARY KEY NOT NULL,
	`category` text NOT NULL,
	`name_pt` text NOT NULL,
	`name_es` text NOT NULL,
	`description_pt` text DEFAULT '' NOT NULL,
	`description_es` text DEFAULT '' NOT NULL,
	`value_type` text DEFAULT 'boolean' NOT NULL,
	`requires_verification` integer DEFAULT false NOT NULL,
	`is_premium_flag` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_features_category` ON `features` (`category`);--> statement-breakpoint
CREATE TABLE `hierarchy_links` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`subordinate_membership_id` text NOT NULL,
	`supervisor_membership_id` text NOT NULL,
	`created_by_user_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subordinate_membership_id`) REFERENCES `memberships`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supervisor_membership_id`) REFERENCES `memberships`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_hierarchy_links_subordinate` ON `hierarchy_links` (`subordinate_membership_id`);--> statement-breakpoint
CREATE INDEX `idx_hierarchy_links_org` ON `hierarchy_links` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_hierarchy_links_supervisor` ON `hierarchy_links` (`supervisor_membership_id`);--> statement-breakpoint
CREATE TABLE `member_scopes` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`scope_type` text DEFAULT 'organization' NOT NULL,
	`branch_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`membership_id`) REFERENCES `memberships`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_member_scopes_membership` ON `member_scopes` (`membership_id`);--> statement-breakpoint
CREATE INDEX `idx_member_scopes_org_branch` ON `member_scopes` (`organization_id`,`branch_id`);--> statement-breakpoint
CREATE TABLE `org_custom_roles` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`is_system` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`rank_level` integer DEFAULT 50 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_org_custom_roles_org_code` ON `org_custom_roles` (`organization_id`,`code`);--> statement-breakpoint
CREATE INDEX `idx_org_custom_roles_org` ON `org_custom_roles` (`organization_id`);--> statement-breakpoint
CREATE TABLE `org_member_roles` (
	`membership_id` text NOT NULL,
	`org_role_id` text NOT NULL,
	PRIMARY KEY(`membership_id`, `org_role_id`),
	FOREIGN KEY (`membership_id`) REFERENCES `memberships`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_role_id`) REFERENCES `org_custom_roles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `org_role_permissions` (
	`role_id` text NOT NULL,
	`permission_key` text NOT NULL,
	PRIMARY KEY(`role_id`, `permission_key`),
	FOREIGN KEY (`role_id`) REFERENCES `org_custom_roles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `plan_feature_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_code` text NOT NULL,
	`feature_key` text NOT NULL,
	`version_number` integer NOT NULL,
	`previous_json` text,
	`new_json` text NOT NULL,
	`effective_policy` text DEFAULT 'immediate' NOT NULL,
	`changed_by_user_id` text,
	`reason` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`changed_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_plan_feature_versions_cell` ON `plan_feature_versions` (`plan_code`,`feature_key`,`version_number`);--> statement-breakpoint
CREATE TABLE `plan_features` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_code` text NOT NULL,
	`feature_key` text NOT NULL,
	`access_mode` text DEFAULT 'excluded' NOT NULL,
	`quota_limit` integer,
	`is_public_visible` integer DEFAULT true NOT NULL,
	`effective_policy` text DEFAULT 'immediate' NOT NULL,
	`version_number` integer DEFAULT 1 NOT NULL,
	`updated_by_user_id` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`plan_code`) REFERENCES `plans`(`code`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`feature_key`) REFERENCES `features`(`key`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_plan_features_plan_feature` ON `plan_features` (`plan_code`,`feature_key`);--> statement-breakpoint
CREATE INDEX `idx_plan_features_plan` ON `plan_features` (`plan_code`);--> statement-breakpoint
CREATE TABLE `subscription_add_ons` (
	`id` text PRIMARY KEY NOT NULL,
	`subscription_id` text NOT NULL,
	`add_on_code` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`add_on_code`) REFERENCES `add_on_products`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_subscription_add_ons_sub` ON `subscription_add_ons` (`subscription_id`);--> statement-breakpoint
CREATE TABLE `usage_counters` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`feature_key` text NOT NULL,
	`period_key` text NOT NULL,
	`used_count` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`feature_key`) REFERENCES `features`(`key`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_usage_counters_subject_feature_period` ON `usage_counters` (`subject_type`,`subject_id`,`feature_key`,`period_key`);