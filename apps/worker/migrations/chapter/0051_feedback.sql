CREATE TABLE `feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`client_id` text NOT NULL,
	`kind` text NOT NULL,
	`body` text NOT NULL,
	`page` text NOT NULL,
	`app_version` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`reply` text,
	`replied_at` integer,
	`replied_by` text,
	`share_name_with_maintainers` integer DEFAULT false NOT NULL,
	`passed_to_maintainers_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`replied_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `feedback_by_member_client` ON `feedback` (`member_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `feedback_by_member_created` ON `feedback` (`member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `feedback_by_created` ON `feedback` (`created_at`);