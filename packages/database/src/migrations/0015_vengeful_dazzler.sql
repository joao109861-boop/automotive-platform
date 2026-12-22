CREATE TABLE `user_face_descriptors` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`descriptor_json` text NOT NULL,
	`label` text DEFAULT 'Rosto principal' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_face_descriptors_user_id_unique` ON `user_face_descriptors` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_user_face_descriptors_user_id` ON `user_face_descriptors` (`user_id`);