CREATE TABLE `event_wraps` (
	`event_id` text PRIMARY KEY NOT NULL,
	`attended` integer NOT NULL,
	`worked` text NOT NULL,
	`change` text NOT NULL,
	`published_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `signups` ADD `present` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `xp_ledger` ADD `event_id` text REFERENCES events(id);--> statement-breakpoint
CREATE UNIQUE INDEX `event_crew_xp_once` ON `xp_ledger` (`kind`,`event_id`,`member_id`);