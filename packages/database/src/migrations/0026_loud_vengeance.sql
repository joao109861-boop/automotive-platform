CREATE TABLE `acquisition_evaluations` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`vehicle_id` text,
	`report_id` text,
	`masked_identifier` text,
	`vehicle_label` text NOT NULL,
	`purpose` text DEFAULT 'resale' NOT NULL,
	`currency_code` text DEFAULT 'BRL' NOT NULL,
	`estimated_resale_minor` integer NOT NULL,
	`acquisition_price_minor` integer NOT NULL,
	`preparation_cost_minor` integer DEFAULT 0 NOT NULL,
	`additional_expenses_minor` integer DEFAULT 0 NOT NULL,
	`gross_margin_minor` integer NOT NULL,
	`net_operational_margin_minor` integer NOT NULL,
	`expected_days_to_sell` integer,
	`buyer_demand_15d_count` integer DEFAULT 0 NOT NULL,
	`store_comparable_count` integer DEFAULT 0 NOT NULL,
	`auto_trust_score` integer,
	`risk_flags_json` text DEFAULT '[]' NOT NULL,
	`recommendations_json` text DEFAULT '[]' NOT NULL,
	`notes` text,
	`visibility` text DEFAULT 'private' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`report_id`) REFERENCES `vehicle_reports`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_acq_eval_user` ON `acquisition_evaluations` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_acq_eval_org` ON `acquisition_evaluations` (`organization_id`,`created_at`);