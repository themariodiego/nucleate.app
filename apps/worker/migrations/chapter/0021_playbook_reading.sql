ALTER TABLE `playbooks` ADD `category` text DEFAULT 'Getting started' NOT NULL;--> statement-breakpoint
ALTER TABLE `playbooks` ADD `purpose` text DEFAULT 'Find your first steps in the chapter.' NOT NULL;--> statement-breakpoint
ALTER TABLE `playbooks` ADD `owner_id` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `playbooks` ADD `reviewed_at` integer;