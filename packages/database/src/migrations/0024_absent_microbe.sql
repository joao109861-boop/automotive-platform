CREATE TABLE `vehicle_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`vehicle_id` text NOT NULL,
	`draft_id` text,
	`listing_id` text,
	`owner_user_id` text NOT NULL,
	`organization_id` text,
	`document_category` text DEFAULT 'maintenance_receipt' NOT NULL,
	`original_filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`sha256_hash` text NOT NULL,
	`storage_scope` text DEFAULT 'private_document' NOT NULL,
	`storage_backend` text NOT NULL,
	`storage_key` text NOT NULL,
	`notes` text,
	`evidence_level` text DEFAULT 'declared_document' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`draft_id`) REFERENCES `listing_drafts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_vehicle_documents_vehicle` ON `vehicle_documents` (`vehicle_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_vehicle_documents_draft` ON `vehicle_documents` (`draft_id`);--> statement-breakpoint
CREATE INDEX `idx_vehicle_documents_listing` ON `vehicle_documents` (`listing_id`);