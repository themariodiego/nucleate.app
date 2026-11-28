ALTER TABLE `tasks` ADD `decided_by` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `tasks` ADD `decided_at` integer;