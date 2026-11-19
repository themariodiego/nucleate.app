import { z } from 'zod';

/** The roles a person can hold in a chapter. */
export const roles = ['lead', 'coordinator', 'member'] as const;

const chapterSchema = z.object({ slug: z.string(), name: z.string() });

/** The chapters in the directory, as the demo chapters route answers. Nothing from any chapter's store. */
export const chapterListSchema = z.array(chapterSchema);
export type ChapterList = z.infer<typeof chapterListSchema>;

/** One chapter with the people in its store, as the demo roster route answers. */
export const rosterSchema = chapterSchema.extend({
  members: z.array(z.object({ name: z.string(), role: z.enum(roles) })),
});
export type Roster = z.infer<typeof rosterSchema>;
