ALTER TABLE `feedback` ADD `maintainer_delivered_at` integer;--> statement-breakpoint
UPDATE `feedback` SET `maintainer_delivered_at` = `passed_to_maintainers_at` WHERE `passed_to_maintainers_at` IS NOT NULL AND `maintainer_delivered_at` IS NULL;--> statement-breakpoint
ALTER TABLE `goals` ADD `client_id` text;--> statement-breakpoint
UPDATE `goals` SET `client_id` = `id` WHERE `client_id` IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `goals_by_member_client` ON `goals` (`member_id`,`client_id`);--> statement-breakpoint
INSERT OR IGNORE INTO `rank_choices` (`member_id`, `taking_part`) SELECT `id`, 0 FROM `members` WHERE `status` = 'removed' AND `user_id` NOT LIKE 'deleted:%';