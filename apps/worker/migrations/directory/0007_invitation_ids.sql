ALTER TABLE `invitations` ADD `invitation_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `invitations_invitationId_unique` ON `invitations` (`invitation_id`);