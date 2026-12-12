CREATE TABLE `feedback_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`feedback_id` text NOT NULL,
	`member_id` text NOT NULL,
	`by_id` text NOT NULL,
	`status` text NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`feedback_id`) REFERENCES `feedback`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`by_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `feedback_notifications_by_member` ON `feedback_notifications` (`member_id`,`read`,`created_at`);