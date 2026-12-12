CREATE TABLE `partner_contact_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`partner_id` text NOT NULL,
	`contact_date` text NOT NULL,
	`summary` text NOT NULL,
	`logged_by_member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`partner_id`) REFERENCES `partners`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`logged_by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `partner_contact_logs_by_partner` ON `partner_contact_logs` (`partner_id`,`contact_date`,`created_at`);--> statement-breakpoint
CREATE TABLE `partner_reminders` (
	`id` text PRIMARY KEY NOT NULL,
	`partner_id` text NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`target_date` text NOT NULL,
	`created_at` integer NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`partner_id`) REFERENCES `partners`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `partner_reminders_once` ON `partner_reminders` (`partner_id`,`member_id`,`kind`,`target_date`);--> statement-breakpoint
CREATE INDEX `partner_reminders_by_member` ON `partner_reminders` (`member_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `partners` ADD `tier` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `partners` ADD `support_kind` text;--> statement-breakpoint
ALTER TABLE `partners` ADD `support_amount_minor` integer;--> statement-breakpoint
ALTER TABLE `partners` ADD `support_currency` text;--> statement-breakpoint
ALTER TABLE `partners` ADD `support_in_kind` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `partners` ADD `promises` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `partners` ADD `renewal_date` text;--> statement-breakpoint
ALTER TABLE `partners` ADD `next_step` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `partners` ADD `next_step_date` text;