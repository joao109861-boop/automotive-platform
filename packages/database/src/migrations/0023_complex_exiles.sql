ALTER TABLE `vehicle_damage_records` ADD `damage_group_id` text;--> statement-breakpoint
ALTER TABLE `vehicle_damage_records` ADD `is_repaired` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `vehicle_damage_records` ADD `before_photo_history_id` text REFERENCES vehicle_photo_history(id);--> statement-breakpoint
ALTER TABLE `vehicle_damage_records` ADD `after_photo_history_id` text REFERENCES vehicle_photo_history(id);--> statement-breakpoint
ALTER TABLE `media_assets` ADD `damage_repaired` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `media_assets` ADD `damage_photo_stage` text;--> statement-breakpoint
ALTER TABLE `media_assets` ADD `damage_group_id` text;