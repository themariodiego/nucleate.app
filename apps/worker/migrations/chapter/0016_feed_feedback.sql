CREATE TABLE `feed_feedback` (
	`item_id` text NOT NULL,
	`member_id` text NOT NULL,
	`key` text NOT NULL,
	`body` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`item_id`, `member_id`, `key`),
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
