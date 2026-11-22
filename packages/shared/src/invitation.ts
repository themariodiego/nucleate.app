import { chapterSlugSchema, emailSchema } from './chapter';
import { roles } from './permissions';
import { z } from './zod';

/**
 * The most people one request invites. Nothing limits how often a lead asks (question Q48), so
 * what one request can write and send is bounded here: fifty emails, and every statement it makes
 * of them stays far below the hundred values the platform lets one statement bind.
 */
export const mostInvitedAtOnce = 50;

const everyEmailOnce = (people: { email: string }[]) =>
  new Set(people.map(({ email }) => email)).size === people.length;

/** What inviting sends: who, each with the role they are invited to, and nobody twice. */
export const inviteSchema = z.object({
  people: z
    .array(z.object({ email: emailSchema(), role: z.enum(roles) }))
    .min(1)
    .max(mostInvitedAtOnce)
    .refine(everyEmailOnce),
});
export type Invite = z.infer<typeof inviteSchema>;

/**
 * Why an address was not invited: its owner is a member of this chapter already, it has an
 * invitation to this chapter already, or it cannot be invited here. None says anything about an
 * address beyond this chapter.
 */
export const inviteRefusals = ['member', 'invited', 'address'] as const;

/** How inviting answers when it invites nobody: every address it refused, each with the reason. */
export const inviteRefusedSchema = z.object({
  refused: z.array(z.object({ email: z.string(), reason: z.enum(inviteRefusals) })),
});
export type InviteRefused = z.infer<typeof inviteRefusedSchema>;

/**
 * Who is invited to a chapter and has not joined, as its leads see them, newest first. `daysLeft`
 * is how long the invitation still works, in days begun: 14 when it is sent, 0 once it has expired.
 */
export const pendingInvitationsSchema = z.object({
  invitations: z.array(
    z.object({
      id: z.string(),
      email: z.string(),
      role: z.enum(roles),
      daysLeft: z.number().int().min(0),
    }),
  ),
});
export type PendingInvitations = z.infer<typeof pendingInvitationsSchema>;

/**
 * What opening an invitation answers: the chapter its opener is now a member of, and whether
 * this browser was signed in with it, which it is for somebody the directory did not know before.
 */
export const invitationOpenedSchema = z.object({
  chapter: z.object({ slug: chapterSlugSchema, name: z.string() }),
  signedIn: z.boolean(),
});
export type InvitationOpened = z.infer<typeof invitationOpenedSchema>;
