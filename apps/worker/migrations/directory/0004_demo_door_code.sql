CREATE TABLE `demo_devices` (
	`proof_hash` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tries` (
	`what` text PRIMARY KEY NOT NULL,
	`since` integer NOT NULL,
	`count` integer NOT NULL
);
--> statement-breakpoint
-- Written by hand (answer A18, docs/handoff/questions.md). Until this migration anybody could go
-- in as a demo person on the preview and connect an app as that person. As the door closes, what
-- the connector kept is cleared once: every registration, approval and token. A database that was
-- never open to anybody, such as production's on its first day, has nothing here to lose.
DELETE FROM `connector_records`;
