import { roles, type Role } from './permissions';
import { shownMemberSchema } from './tasks';
import { oneLine } from './teams';
import { z } from './zod';

// Perks (story 8.5; docs/GAMIFICATION.md, "Perks"): what a chapter offers for good work, and how
// to qualify. It loads with its screen: values come from `@nucleate/shared/perks`.

/** A perk's name and what it is are one line each of this many letters at most; its XP at most `xp`. */
export const perkLimits = { name: 60, what: 200, xp: 10_000 } as const;

/** How to qualify for a perk: by holding a role in the chapter, or by XP in the season that runs. */
export const perkRuleSchema = z.discriminatedUnion('by', [
  z.object({ by: z.literal('role'), role: z.enum(roles) }),
  z.object({ by: z.literal('xp'), xp: z.int().min(1).max(perkLimits.xp) }),
]);
export type PerkRule = z.infer<typeof perkRuleSchema>;

/** What a lead sends to list a perk: the id their page made, so that one sent twice is one perk. */
export const newPerkSchema = z.strictObject({
  id: z.uuid(),
  name: oneLine(perkLimits.name),
  what: oneLine(perkLimits.what),
  rule: perkRuleSchema,
});
export type NewPerk = z.infer<typeof newPerkSchema>;

/** Who confirmed a request, and when. */
const confirmedSchema = z.object({ at: z.iso.datetime(), by: shownMemberSchema }).nullable();

/** A perk as one member is told it: whether they qualify now, and their own request, if any. */
const perkSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  what: z.string(),
  rule: perkRuleSchema,
  qualifies: z.boolean(),
  mine: z.object({ at: z.iso.datetime(), confirmed: confirmedSchema }).nullable(),
});
export type Perk = z.infer<typeof perkSchema>;

/** A member's request for a perk, as a lead who may confirm it is told it. */
const perkRequestSchema = z.object({
  id: z.string().min(1),
  perk: z.string(),
  member: shownMemberSchema,
  at: z.iso.datetime(),
  confirmed: confirmedSchema,
});
export type PerkRequest = z.infer<typeof perkRequestSchema>;

/**
 * What the Perks page tells a member: the chapter's time zone, which its days are said in; their
 * own XP in the season that runs, or none; every perk, newest first; and the requests they may
 * confirm, newest first, so that a confirmation moves none.
 */
export const perksSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  season: z.object({ xp: z.int() }).nullable(),
  perks: z.array(perkSchema),
  requests: z.array(perkRequestSchema),
});
export type Perks = z.infer<typeof perksSchema>;

/**
 * Why a perk was not listed or asked for: one was listed under its id with other words, or the
 * asker does not qualify for it now.
 */
export const perkRefusedSchema = z.object({ refused: z.enum(['changed', 'not-qualified']) });
export type PerkRefusal = z.infer<typeof perkRefusedSchema>['refused'];

/**
 * A perk as a lead's page keeps it while it is written, through a reload, with the id it is sent
 * under. The XP is kept as typed, so that an emptied field is said, not lost.
 */
export const perkDraftSchema = z.object({
  submissionId: z.uuid(),
  name: z.string(),
  what: z.string(),
  by: z.enum(['role', 'xp']),
  role: z.enum(roles),
  xp: z.string(),
});
export type PerkDraft = z.infer<typeof perkDraftSchema>;

/**
 * Whether a member qualifies for a perk: by their role in the chapter, the very one the perk
 * names, or by their XP in the season that runs, `null` where none runs. It allows nobody
 * anything a role does not, so it is the perk's rule and not `can`'s.
 */
export const qualifiesFor = (rule: PerkRule, role: Role, seasonXp: number | null): boolean =>
  rule.by === 'role' ? rule.role === role : seasonXp !== null && seasonXp >= rule.xp;
