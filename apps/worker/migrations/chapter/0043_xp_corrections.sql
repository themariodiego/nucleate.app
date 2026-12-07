ALTER TABLE `xp_ledger` ADD `by_id` text REFERENCES members(id);--> statement-breakpoint
CREATE INDEX `xp_ledger_by_member` ON `xp_ledger` (`member_id`,`created_at`);