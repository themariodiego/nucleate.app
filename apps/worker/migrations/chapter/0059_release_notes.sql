CREATE TABLE `release_note_opt_ins` (
	`member_id` text PRIMARY KEY NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `release_note_sends` (
	`version` text PRIMARY KEY NOT NULL,
	`sent_by_member_id` text,
	`recipient_count` integer NOT NULL,
	`sent_at` integer NOT NULL,
	FOREIGN KEY (`sent_by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE set null
);
