CREATE TABLE `photos` (
	`member_id` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`jpeg` blob NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `photos_id_unique` ON `photos` (`id`);--> statement-breakpoint
ALTER TABLE `members` ADD `email` text;--> statement-breakpoint
ALTER TABLE `members` ADD `line` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `work` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `skills` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `wants` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `time_zone` text;--> statement-breakpoint
ALTER TABLE `members` ADD `show_email` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `updated_at` integer;--> statement-breakpoint
-- Until story 2.4 a member who joined by invitation went by their email, kept as their name. It
-- moves to where an email belongs, and the name is empty until they say it. Only the local app's
-- stores can hold such a row, and no demo person's name holds an @.
UPDATE `members` SET `email` = `name`, `name` = '' WHERE instr(`name`, '@') > 0;
