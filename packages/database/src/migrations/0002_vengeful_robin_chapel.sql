CREATE TABLE `engines` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`displacement_cc` integer,
	`cylinders` integer,
	`aspiration` text,
	`fuel_type` text NOT NULL,
	`power_kw_x10` integer,
	`power_hp` integer,
	`torque_nm` integer,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `engines_code_unique` ON `engines` (`code`);--> statement-breakpoint
CREATE TABLE `generations` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`start_year` integer NOT NULL,
	`end_year` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`model_id`) REFERENCES `vehicle_models`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_generations_model_code` ON `generations` (`model_id`,`code`);--> statement-breakpoint
CREATE INDEX `idx_generations_model_id` ON `generations` (`model_id`);--> statement-breakpoint
CREATE TABLE `makes` (
	`id` text PRIMARY KEY NOT NULL,
	`manufacturer_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`manufacturer_id`) REFERENCES `manufacturers`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `makes_slug_unique` ON `makes` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_makes_manufacturer_id` ON `makes` (`manufacturer_id`);--> statement-breakpoint
CREATE TABLE `manufacturers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`country_code` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `manufacturers_name_unique` ON `manufacturers` (`name`);--> statement-breakpoint
CREATE TABLE `markets` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`default_steering` text NOT NULL,
	`unit_system` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `model_years` (
	`id` text PRIMARY KEY NOT NULL,
	`generation_id` text NOT NULL,
	`model_year` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`generation_id`) REFERENCES `generations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_model_years_gen_year` ON `model_years` (`generation_id`,`model_year`);--> statement-breakpoint
CREATE INDEX `idx_model_years_gen_id` ON `model_years` (`generation_id`);--> statement-breakpoint
CREATE TABLE `specification_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`source_key` text NOT NULL,
	`name` text NOT NULL,
	`source_type` text NOT NULL,
	`license_status` text NOT NULL,
	`source_url` text,
	`version_tag` text NOT NULL,
	`ingested_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `specification_sources_source_key_unique` ON `specification_sources` (`source_key`);--> statement-breakpoint
CREATE TABLE `specifications` (
	`id` text PRIMARY KEY NOT NULL,
	`configuration_id` text NOT NULL,
	`field_key` text NOT NULL,
	`value_raw` text,
	`raw_unit` text,
	`value_normalized` text,
	`normalized_unit` text,
	`availability` text NOT NULL,
	`source_id` text NOT NULL,
	`confidence` text NOT NULL,
	`evidence_ref` text NOT NULL,
	`observed_at` text NOT NULL,
	`is_editorial_override` integer DEFAULT false NOT NULL,
	`reviewed_by_user_id` text,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_id`) REFERENCES `specification_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_specifications_config_field_source` ON `specifications` (`configuration_id`,`field_key`,`source_id`);--> statement-breakpoint
CREATE INDEX `idx_specifications_config_id` ON `specifications` (`configuration_id`);--> statement-breakpoint
CREATE TABLE `transmissions` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`transmission_type` text NOT NULL,
	`gears` integer,
	`drivetrain` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transmissions_code_unique` ON `transmissions` (`code`);--> statement-breakpoint
CREATE TABLE `trims` (
	`id` text PRIMARY KEY NOT NULL,
	`model_year_id` text NOT NULL,
	`market_code` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`model_year_id`) REFERENCES `model_years`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`market_code`) REFERENCES `markets`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_trims_year_market_slug` ON `trims` (`model_year_id`,`market_code`,`slug`);--> statement-breakpoint
CREATE INDEX `idx_trims_market_code` ON `trims` (`market_code`);--> statement-breakpoint
CREATE TABLE `vehicle_configurations` (
	`id` text PRIMARY KEY NOT NULL,
	`trim_id` text NOT NULL,
	`market_code` text NOT NULL,
	`engine_id` text NOT NULL,
	`transmission_id` text NOT NULL,
	`body_style` text NOT NULL,
	`steering_default` text NOT NULL,
	`urban_consumption_kml_x10` integer,
	`highway_consumption_kml_x10` integer,
	`range_km` integer,
	`length_mm` integer,
	`width_mm` integer,
	`height_mm` integer,
	`wheelbase_mm` integer,
	`curb_weight_kg` integer,
	`payload_kg` integer,
	`towing_capacity_kg` integer,
	`equipment_json` text DEFAULT '[]' NOT NULL,
	`safety_json` text DEFAULT '[]' NOT NULL,
	`options_json` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`trim_id`) REFERENCES `trims`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`market_code`) REFERENCES `markets`(`code`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`engine_id`) REFERENCES `engines`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`transmission_id`) REFERENCES `transmissions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_vehicle_configurations_market` ON `vehicle_configurations` (`market_code`);--> statement-breakpoint
CREATE INDEX `idx_vehicle_configurations_trim` ON `vehicle_configurations` (`trim_id`);--> statement-breakpoint
CREATE TABLE `vehicle_identifiers` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`identifier_type` text NOT NULL,
	`normalized_hash` text NOT NULL,
	`masked_value` text NOT NULL,
	`is_iso_standard` integer NOT NULL,
	`validation_status` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_vehicle_identifiers_type_hash` ON `vehicle_identifiers` (`identifier_type`,`normalized_hash`);--> statement-breakpoint
CREATE INDEX `idx_vehicle_identifiers_vehicle_id` ON `vehicle_identifiers` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `vehicle_models` (
	`id` text PRIMARY KEY NOT NULL,
	`make_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`body_style` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`make_id`) REFERENCES `makes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_vehicle_models_make_slug` ON `vehicle_models` (`make_id`,`slug`);--> statement-breakpoint
CREATE INDEX `idx_vehicle_models_make_id` ON `vehicle_models` (`make_id`);--> statement-breakpoint
CREATE TABLE `vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`configuration_id` text,
	`owner_user_id` text NOT NULL,
	`organization_id` text,
	`manufacture_year` integer NOT NULL,
	`model_year` integer NOT NULL,
	`origin_market_code` text NOT NULL,
	`sale_country_code` text NOT NULL,
	`steering_position` text NOT NULL,
	`steering_conversion_status` text NOT NULL,
	`exterior_color` text,
	`current_odometer_km` integer,
	`status` text DEFAULT 'registered' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`configuration_id`) REFERENCES `vehicle_configurations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`origin_market_code`) REFERENCES `markets`(`code`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_vehicles_owner_user` ON `vehicles` (`owner_user_id`);--> statement-breakpoint
CREATE INDEX `idx_vehicles_organization` ON `vehicles` (`organization_id`);