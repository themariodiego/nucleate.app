ALTER TABLE `tasks` ADD `why` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `done` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `team_id` text REFERENCES teams(id);--> statement-breakpoint
ALTER TABLE `tasks` ADD `size` text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `due` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `playbook_id` text REFERENCES playbooks(id);--> statement-breakpoint
ALTER TABLE `tasks` ADD `state` text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `suggested_by` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `tasks` ADD `published_by` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `tasks` ADD `published_at` integer;--> statement-breakpoint
ALTER TABLE `tasks` ADD `updated_at` integer;