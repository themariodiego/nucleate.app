CREATE TABLE `import_requests` (
	`actor_id` text NOT NULL,
	`kind` text NOT NULL,
	`request_id` text NOT NULL,
	`result` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`actor_id`, `kind`, `request_id`),
	FOREIGN KEY (`actor_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `events` ADD `imported_attendance` integer;--> statement-breakpoint
ALTER TABLE `events` ADD `imported_signups` integer;