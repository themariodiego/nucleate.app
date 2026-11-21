import { z } from 'zod';

export { apiHeaders, fileHeaders, forbidsChange, notIndexed, pageHeaders } from './headers';

// zod makes a faster parser by evaluating a string, where that is allowed, and finds out by trying.
// The pages' content security policy does not allow it and reports every try, so zod is told not to.
z.config({ jitless: true });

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

/** The people of the demo data, chapter by chapter, as the demo page offers them. Each has the name they are signed in by, such as `alpha.lead`. */
export const demoPeopleSchema = z.array(
  chapterSchema.extend({ people: z.array(memberSchema.extend({ person: z.string() })) }),
);
export type DemoPeople = z.infer<typeof demoPeopleSchema>;
