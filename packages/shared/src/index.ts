import { z } from 'zod';
import { appNameShown } from './app-name';

export { appNameShown, isAppName, longestAppName, plainPunctuation } from './app-name';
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

/** What the connector's `who_am_i` tool answers: the member's name and their chapter's, and nothing else. */
export const whoAmISchema = z.object({ name: z.string(), chapter: z.string() });
export type WhoAmI = z.infer<typeof whoAmISchema>;

/**
 * Where the browser goes next, when the consent screen has nothing to show or the member has
 * answered: an address of the web, and never one that a browser would run as a script.
 */
export const consentAnswerSchema = z.object({ continueAt: z.url({ protocol: /^https?$/ }) });
export type ConsentAnswer = z.infer<typeof consentAnswerSchema>;

/**
 * The two places a member's access can be sent to: Claude's own apps on the web, and an app on
 * the member's own device. The screen says which in words; an address would tell a member nothing.
 */
export const destinations = ['claude', 'this-device'] as const;

/**
 * What the consent screen is told of a request to connect: who asks, by the name it gives itself,
 * and where its access would be sent; who the member is, in which chapter; and the handle that the
 * member's answer is sent back with. Or, for a request that cannot be shown and whose client must
 * be told so, where to send the browser on.
 *
 * The name is a stranger's words. The Worker hands out none that is not fit to show, and whatever
 * is read here is cleaned once more: no screen draws a name that did not come through this. An
 * app that gives no name has none here, and is never called by its id.
 */
export const consentSchema = z.union([
  z.object({
    client: z.object({
      name: z.string().optional().transform(appNameShown),
      sendsTo: z.enum(destinations),
    }),
    chapter: chapterSchema,
    member: memberSchema,
    handle: z.string(),
  }),
  consentAnswerSchema,
]);
export type Consent = z.infer<typeof consentSchema>;

/** The member's answer on the consent screen. */
export const consentDecisionSchema = z.object({
  handle: z.string().min(1).max(256),
  allow: z.boolean(),
});
export type ConsentDecision = z.infer<typeof consentDecisionSchema>;
