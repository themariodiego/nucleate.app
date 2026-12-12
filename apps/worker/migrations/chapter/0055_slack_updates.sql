CREATE TABLE `slack_config` (
	`id` text PRIMARY KEY NOT NULL,
	`webhook_url` text,
	`task_published` integer DEFAULT true NOT NULL,
	`task_completed` integer DEFAULT true NOT NULL,
	`event_published` integer DEFAULT true NOT NULL,
	`playbook_published` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `slack_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`retry_at` integer,
	`delivered_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `slack_posts_by_status` ON `slack_posts` (`status`,`retry_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `slack_posts_by_created` ON `slack_posts` (`created_at`);--> statement-breakpoint
ALTER TABLE `tasks` ADD `from_one_on_one` integer DEFAULT false NOT NULL;