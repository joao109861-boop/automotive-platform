CREATE TABLE `admin_security_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`pin_hash` text,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`elevated_until` text,
	`last_method` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
