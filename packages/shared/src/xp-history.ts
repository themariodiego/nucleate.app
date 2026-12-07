import { oneLine } from './teams';
import { awardSchema } from './xp';
import { z } from './zod';

// A member's XP history, focus time's XP and a lead's correction (story 8.1). These load with
// their screens: values come from `@nucleate/shared/xp-history`.

/**
 * What focus time earns (docs/GAMIFICATION.md): one XP for each ten minutes, and at most six a
 * day, so that one hour counts and more adds nothing. Finished work always counts for more.
 */
export const focusXp = { everyMinutes: 10, mostADay: 6 } as const;

/** The XP a day's focus time comes to: one for each whole ten minutes of it, up to the day's most. */
export const focusXpOf = (minutes: number): number =>
  Math.min(focusXp.mostADay, Math.floor(Math.max(0, minutes) / focusXp.everyMinutes));

/** The last entry's moment and its place in the ledger: where the next page of a history starts. */
export const xpCursorSchema = z.string().regex(/^\d{1,15}\|\d{1,15}$/);

/**
 * A member's own XP history, which nobody else is told: their total, and their ledger's entries,
 * newest first, each with what earned it. `next` leads to the entries before these, or is null
 * when these are the oldest.
 */
export const xpHistorySchema = z.object({
  memberId: z.string().min(1),
  xp: z.int(),
  entries: z.array(awardSchema),
  next: xpCursorSchema.nullable(),
});
export type XpHistory = z.infer<typeof xpHistorySchema>;

/** A correction adds or takes away at most this much at once, and its reason is one line. */
export const xpCorrectionLimits = { most: 500, reason: 140 } as const;

/**
 * What a lead's correction of a member's XP says: how much is added, or taken away where it is
 * under nought, and why. Never nothing, and never without a reason: the member reads both. What is
 * taken away is taken whatever the member holds, so a member's XP may be under nought.
 */
export const xpCorrectionSchema = z.strictObject({
  xp: z
    .int()
    .min(-xpCorrectionLimits.most)
    .max(xpCorrectionLimits.most)
    .refine((xp) => xp !== 0),
  reason: oneLine(xpCorrectionLimits.reason),
});
export type XpCorrection = z.infer<typeof xpCorrectionSchema>;

/**
 * Why a correction was not made: one was made under its id already, with other words. Nothing
 * else refuses a correction with a reason, so that no answer depends on what the member holds.
 */
export const xpCorrectionRefusedSchema = z.object({ refused: z.enum(['changed']) });
export type XpCorrectionRefusal = z.infer<typeof xpCorrectionRefusedSchema>['refused'];

/**
 * A correction as a lead's page keeps it while it is written, through a reload: the id it will be
 * sent under, so that one sent twice is one correction, whether it adds, and both fields as typed.
 * The id stays until the server's answer is known, also when the fields change after a send whose
 * answer never came: sent with other words, it is refused (`changed`), never made twice.
 */
export const xpCorrectionDraftSchema = z.object({
  submissionId: z.uuid(),
  adds: z.boolean(),
  amount: z.string(),
  reason: z.string(),
});
export type XpCorrectionDraft = z.infer<typeof xpCorrectionDraftSchema>;
