ALTER TABLE `notifications` ADD `day` text;--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_once` ON `notifications` (`kind`,`task_id`,`member_id`,`day`);--> statement-breakpoint
ALTER TABLE `tasks` ADD `snoozed_until` integer;