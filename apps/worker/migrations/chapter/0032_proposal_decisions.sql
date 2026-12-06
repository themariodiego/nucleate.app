ALTER TABLE `events` ADD `approved_budget_minor` integer;--> statement-breakpoint
ALTER TABLE `events` ADD `budget_currency` text DEFAULT 'DKK' NOT NULL;--> statement-breakpoint
ALTER TABLE `events` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `proposals` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `proposals` ADD `first_lead_id` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `proposals` ADD `last_decision` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `budget_limit_minor` integer;