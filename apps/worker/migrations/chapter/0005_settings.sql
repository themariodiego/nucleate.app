CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`time_zone` text NOT NULL,
	`week_start` text NOT NULL,
	`accent` text NOT NULL,
	`leaderboard` text NOT NULL,
	`xp_small` integer NOT NULL,
	`xp_medium` integer NOT NULL,
	`xp_large` integer NOT NULL,
	`updated_at` integer NOT NULL
);
