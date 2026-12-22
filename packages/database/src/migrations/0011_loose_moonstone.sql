CREATE TABLE `ai_agent_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`user_id` text,
	`organization_id` text,
	`is_active` integer DEFAULT true NOT NULL,
	`assigned_at` text NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_ai_agent_assignments_agent` ON `ai_agent_assignments` (`agent_id`,`is_active`);--> statement-breakpoint
CREATE INDEX `idx_ai_agent_assignments_user` ON `ai_agent_assignments` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_ai_agent_assignments_org` ON `ai_agent_assignments` (`organization_id`);--> statement-breakpoint
CREATE TABLE `ai_agents` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`category` text NOT NULL,
	`min_tier` text DEFAULT 'pro' NOT NULL,
	`is_enabled` integer DEFAULT true NOT NULL,
	`default_prompt_template` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_ai_agents_code` ON `ai_agents` (`code`);--> statement-breakpoint
CREATE TABLE `ai_execution_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`date_key` text NOT NULL,
	`input_sanitized` text NOT NULL,
	`output_summary` text NOT NULL,
	`quota_used_after` integer DEFAULT 1 NOT NULL,
	`quota_limit` integer DEFAULT 5 NOT NULL,
	`requires_human_approval` integer DEFAULT true NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_ai_execution_logs_user_date` ON `ai_execution_logs` (`user_id`,`date_key`);--> statement-breakpoint
CREATE INDEX `idx_ai_execution_logs_agent` ON `ai_execution_logs` (`agent_id`);--> statement-breakpoint
CREATE TABLE `ai_recommendations` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`recommendation_title` text NOT NULL,
	`recommendation_body` text NOT NULL,
	`requires_human_approval` integer DEFAULT true NOT NULL,
	`status` text DEFAULT 'pending_review' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_ai_recommendations_user_status` ON `ai_recommendations` (`user_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_ai_recommendations_org` ON `ai_recommendations` (`organization_id`);--> statement-breakpoint
CREATE TABLE `b2b_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`branch_id` text,
	`owner_user_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`listing_id` text,
	`visibility` text DEFAULT 'network_verified' NOT NULL,
	`b2b_price_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`condition_notes` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_b2b_offers_visibility_status` ON `b2b_offers` (`visibility`,`status`);--> statement-breakpoint
CREATE INDEX `idx_b2b_offers_org_status` ON `b2b_offers` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_b2b_offers_owner` ON `b2b_offers` (`owner_user_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_b2b_offers_vehicle` ON `b2b_offers` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `job_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`scheduled_job_id` text,
	`job_type` text NOT NULL,
	`beneficiary_user_id` text NOT NULL,
	`local_date_key` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`error_message` text,
	`started_at` text,
	`finished_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`scheduled_job_id`) REFERENCES `scheduled_jobs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`beneficiary_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_job_runs_type_user_date` ON `job_runs` (`job_type`,`beneficiary_user_id`,`local_date_key`);--> statement-breakpoint
CREATE INDEX `idx_job_runs_user_date` ON `job_runs` (`beneficiary_user_id`,`local_date_key`);--> statement-breakpoint
CREATE TABLE `opportunity_preferences` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`is_enabled` integer DEFAULT true NOT NULL,
	`target_countries_json` text DEFAULT '["BR","PY"]' NOT NULL,
	`target_makes_json` text DEFAULT '[]' NOT NULL,
	`target_models_json` text DEFAULT '[]' NOT NULL,
	`max_price_minor` integer,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`min_estimated_margin_pct` real DEFAULT 10 NOT NULL,
	`preferred_fuel_types_json` text DEFAULT '[]' NOT NULL,
	`preferred_transmissions_json` text DEFAULT '[]' NOT NULL,
	`min_year` integer,
	`max_year` integer,
	`timezone` text DEFAULT 'America/Sao_Paulo' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_opportunity_preferences_user` ON `opportunity_preferences` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_opportunity_preferences_org` ON `opportunity_preferences` (`organization_id`);--> statement-breakpoint
CREATE TABLE `opportunity_results` (
	`id` text PRIMARY KEY NOT NULL,
	`job_run_id` text,
	`beneficiary_user_id` text NOT NULL,
	`organization_id` text,
	`local_date_key` text NOT NULL,
	`vehicle_id` text,
	`listing_id` text,
	`b2b_offer_id` text,
	`title` text NOT NULL,
	`sanitized_summary` text NOT NULL,
	`market_avg_price_minor` integer,
	`offer_price_minor` integer NOT NULL,
	`estimated_profit_minor` integer NOT NULL,
	`estimated_margin_pct` real NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`ipd_score` real,
	`confidence_score` real DEFAULT 0.7 NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`requires_human_approval` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`job_run_id`) REFERENCES `job_runs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`beneficiary_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`b2b_offer_id`) REFERENCES `b2b_offers`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_opportunity_results_user_date` ON `opportunity_results` (`beneficiary_user_id`,`local_date_key`);--> statement-breakpoint
CREATE INDEX `idx_opportunity_results_user_status` ON `opportunity_results` (`beneficiary_user_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_opportunity_results_org` ON `opportunity_results` (`organization_id`);--> statement-breakpoint
CREATE TABLE `scheduled_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`job_type` text NOT NULL,
	`beneficiary_user_id` text NOT NULL,
	`organization_id` text,
	`subscription_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`cron_expression` text DEFAULT '0 7 * * *' NOT NULL,
	`timezone` text DEFAULT 'America/Sao_Paulo' NOT NULL,
	`next_run_at` text,
	`last_run_at` text,
	`last_success_at` text,
	`pause_reason` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`beneficiary_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_scheduled_jobs_type_user` ON `scheduled_jobs` (`job_type`,`beneficiary_user_id`);--> statement-breakpoint
CREATE INDEX `idx_scheduled_jobs_status_next` ON `scheduled_jobs` (`status`,`next_run_at`);--> statement-breakpoint
CREATE TABLE `seller_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`reviewer_user_id` text NOT NULL,
	`listing_id` text,
	`rating` integer NOT NULL,
	`comment` text NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`moderation_reason` text,
	`moderated_by_user_id` text,
	`moderated_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`reviewer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`moderated_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_seller_reviews_subject_status` ON `seller_reviews` (`subject_type`,`subject_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_seller_reviews_reviewer` ON `seller_reviews` (`reviewer_user_id`);--> statement-breakpoint
CREATE TABLE `trust_scores` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`score` real DEFAULT 50 NOT NULL,
	`identity_verified_component` real DEFAULT 0 NOT NULL,
	`physical_branch_component` real DEFAULT 0 NOT NULL,
	`review_average_component` real DEFAULT 0 NOT NULL,
	`review_count` integer DEFAULT 0 NOT NULL,
	`response_history_component` real DEFAULT 0 NOT NULL,
	`breakdown_json` text DEFAULT '{}' NOT NULL,
	`computed_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_trust_scores_subject` ON `trust_scores` (`subject_type`,`subject_id`);