CREATE TABLE `weekly_goals` (
	`member_id` text PRIMARY KEY NOT NULL,
	`hours` integer NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
