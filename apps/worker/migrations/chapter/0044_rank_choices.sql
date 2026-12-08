CREATE TABLE `rank_choices` (
	`member_id` text PRIMARY KEY NOT NULL,
	`taking_part` integer NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
