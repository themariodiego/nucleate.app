CREATE TABLE `onboarding_progress` (
	`member_id` text NOT NULL,
	`step_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`member_id`, `step_id`),
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`step_id`) REFERENCES `onboarding_steps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `onboarding_steps` ADD `kind` text DEFAULT 'custom' NOT NULL;--> statement-breakpoint
ALTER TABLE `onboarding_steps` ADD `playbook_id` text REFERENCES playbooks(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `onboarding_xp_once` ON `xp_ledger` (`member_id`) WHERE kind = 'onboarding';
--> statement-breakpoint
-- Chapters before this migration have exactly the five original steps, in starter order.
UPDATE onboarding_steps SET kind = CASE position
  WHEN 0 THEN 'profile' WHEN 1 THEN 'welcome' WHEN 2 THEN 'team'
  WHEN 3 THEN 'claim' WHEN 4 THEN 'claude' ELSE 'custom' END;
--> statement-breakpoint
UPDATE onboarding_steps SET playbook_id = (SELECT id FROM playbooks ORDER BY rowid LIMIT 1)
  WHERE kind = 'welcome';
--> statement-breakpoint
INSERT INTO onboarding_progress (member_id, step_id, created_at)
SELECT m.id, s.id, coalesce(m.updated_at, m.created_at) FROM members m JOIN onboarding_steps s ON s.kind = 'profile' WHERE m.name != ''
UNION ALL SELECT t.member_id, s.id, min(t.created_at) FROM team_members t JOIN onboarding_steps s ON s.kind = 'team' GROUP BY t.member_id, s.id
UNION ALL SELECT e.member_id, s.id, min(e.created_at) FROM task_events e JOIN onboarding_steps s ON s.kind = 'claim' WHERE e.kind = 'claimed' GROUP BY e.member_id, s.id;
