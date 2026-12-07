ALTER TABLE `focus_sessions` ADD `done` text;--> statement-breakpoint
ALTER TABLE `focus_sessions` ADD `shared` integer DEFAULT false NOT NULL;