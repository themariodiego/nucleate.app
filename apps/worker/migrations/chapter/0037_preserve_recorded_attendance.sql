CREATE TABLE `event_attendance` (
	`event_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`event_id`, `member_id`),
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO event_attendance (event_id, member_id)
SELECT event_id, member_id FROM signups WHERE present = 1;
--> statement-breakpoint
ALTER TABLE `signups` DROP COLUMN `present`;