CREATE TABLE `file_links` (
	`id` text PRIMARY KEY NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`added_by_member_id` text,
	`client_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`added_by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `file_links_by_member_client` ON `file_links` (`added_by_member_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `file_links_by_target` ON `file_links` (`target_kind`,`target_id`,`created_at`);