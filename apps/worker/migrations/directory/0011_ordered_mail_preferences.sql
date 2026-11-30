CREATE TABLE `mail_preference_intents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`chapter_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`enabled` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mail_preference_intents_scope` ON `mail_preference_intents` (`chapter_id`,`user_id`,`kind`);--> statement-breakpoint
INSERT INTO `mail_preference_intents` (`chapter_id`, `user_id`, `kind`, `enabled`)
SELECT `chapter_id`, `user_id`, `kind`, false FROM `mail_receipts`
WHERE `stop_pending` = true GROUP BY `chapter_id`, `user_id`, `kind`;
--> statement-breakpoint
DROP INDEX `mail_receipts_stops`;--> statement-breakpoint
ALTER TABLE `mail_receipts` DROP COLUMN `stop_pending`;