CREATE TABLE `focus_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`label` text NOT NULL,
	`task_id` text,
	`minutes` integer,
	`started_at` integer NOT NULL,
	`paused_at` integer,
	`paused_ms` integer DEFAULT 0 NOT NULL,
	`ended_at` integer,
	`worked_seconds` integer,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `focus_session_current` ON `focus_sessions` (`member_id`) WHERE ended_at is null;--> statement-breakpoint
CREATE INDEX `focus_sessions_by_member` ON `focus_sessions` (`member_id`,`started_at`);