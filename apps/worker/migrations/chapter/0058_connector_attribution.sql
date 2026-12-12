ALTER TABLE `comments` ADD `via_claude` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `submissions` ADD `via_claude` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `task_events` ADD `via_claude` integer DEFAULT false NOT NULL;