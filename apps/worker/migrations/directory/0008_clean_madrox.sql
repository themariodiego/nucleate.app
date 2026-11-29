CREATE TABLE `mail_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`stop_hash` text NOT NULL,
	`chapter_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mail_receipts_stopHash_unique` ON `mail_receipts` (`stop_hash`);--> statement-breakpoint
ALTER TABLE `outbox` ADD `message` text;