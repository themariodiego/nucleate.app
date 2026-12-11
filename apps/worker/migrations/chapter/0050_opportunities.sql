CREATE TABLE `opportunities` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`link` text NOT NULL,
	`closing_date` text NOT NULL,
	`posted_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`posted_by_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `opportunities_by_closing` ON `opportunities` (`closing_date`,`created_at`);--> statement-breakpoint
CREATE TABLE `opportunity_saves` (
	`opportunity_id` text NOT NULL,
	`member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`opportunity_id`, `member_id`),
	FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade
);
