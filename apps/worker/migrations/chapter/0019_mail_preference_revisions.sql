CREATE TABLE `mail_preference_revisions` (
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`generation` integer NOT NULL,
	PRIMARY KEY(`member_id`, `kind`),
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
