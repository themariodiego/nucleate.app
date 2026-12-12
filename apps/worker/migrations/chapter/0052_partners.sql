CREATE TABLE `partner_contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`partner_id` text NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`source` text NOT NULL,
	`last_contacted_at` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`partner_id`) REFERENCES `partners`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `partner_contacts_by_partner` ON `partner_contacts` (`partner_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `partner_requests` (
	`actor_id` text NOT NULL,
	`kind` text NOT NULL,
	`request_id` text NOT NULL,
	`partner_id` text,
	`result_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`actor_id`, `kind`, `request_id`),
	FOREIGN KEY (`actor_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `partners` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`stage` text DEFAULT 'lead' NOT NULL,
	`ask` text DEFAULT '' NOT NULL,
	`owner_id` text,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `partners_nameKey_unique` ON `partners` (`name_key`);--> statement-breakpoint
CREATE INDEX `partners_by_stage` ON `partners` (`stage`,`updated_at`);--> statement-breakpoint
CREATE INDEX `partners_by_owner` ON `partners` (`owner_id`);