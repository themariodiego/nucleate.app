CREATE TABLE `event_budget_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`name` text NOT NULL,
	`planned` integer NOT NULL,
	`spent` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `event_roles` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`name` text NOT NULL,
	`holder_id` text,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`holder_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `event_tasks` (
	`task_id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`item` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_checklist_item` ON `event_tasks` (`event_id`,`item`);--> statement-breakpoint
ALTER TABLE `events` ADD `budget_currency` text DEFAULT 'DKK' NOT NULL;--> statement-breakpoint
ALTER TABLE `events` ADD `approved_budget_minor` integer;