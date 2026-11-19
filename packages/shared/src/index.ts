import { z } from 'zod';

/** The roles a person can hold in a chapter. */
export const roles = ['lead', 'coordinator', 'member'] as const;

const chapterSchema = z.object({ slug: z.string(), name: z.string() });

/** The chapters in the directory, as the demo chapters route answers. Nothing from any chapter's store. */
export const chapterListSchema = z.array(chapterSchema);
export type ChapterList = z.infer<typeof chapterListSchema>;

const memberSchema = z.object({ name: z.string(), role: z.enum(roles) });

/** One chapter with the people in its store, as the demo roster route answers. */
export const rosterSchema = chapterSchema.extend({ members: z.array(memberSchema) });
export type Roster = z.infer<typeof rosterSchema>;

/** What a signed-in person is told before any chapter is opened: the chapters they belong to. */
export const sessionSchema = z.object({ chapters: chapterListSchema });
export type Session = z.infer<typeof sessionSchema>;

/** Who the signed-in person is in one chapter, from that chapter's store. */
export const meSchema = z.object({ chapter: chapterSchema, member: memberSchema });
export type Me = z.infer<typeof meSchema>;
