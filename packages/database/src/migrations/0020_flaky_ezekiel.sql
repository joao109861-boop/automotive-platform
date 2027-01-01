ALTER TABLE `listing_drafts` ADD `no_damages_declared` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `front_tires_condition` text;--> statement-breakpoint
ALTER TABLE `listing_drafts` ADD `rear_tires_condition` text;--> statement-breakpoint
ALTER TABLE `media_assets` ADD `damage_markers_json` text;--> statement-breakpoint
ALTER TABLE `listing_conditions` ADD `no_damages_declared` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `listing_conditions` ADD `front_tires_condition` text;--> statement-breakpoint
ALTER TABLE `listing_conditions` ADD `rear_tires_condition` text;