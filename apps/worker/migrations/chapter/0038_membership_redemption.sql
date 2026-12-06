ALTER TABLE `members` ADD `redemption_ref` text;
--> statement-breakpoint
UPDATE `members` SET `redemption_ref` = lower(hex(randomblob(16)))
WHERE `name` = '' AND `status` != 'removed';
