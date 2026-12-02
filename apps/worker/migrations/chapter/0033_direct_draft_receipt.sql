ALTER TABLE `events` ADD `creation_title` text;
--> statement-breakpoint
UPDATE events SET creation_title = title WHERE substr(id, 1, 6) = 'draft-';
