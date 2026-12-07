import { z } from './zod';

/**
 * A chapter's short name is the first word of its addresses, `/<short name>/home`: 2 to 32 small
 * letters, digits and hyphens, starting with a letter, with no hyphen at its end or twice in a row.
 * Nothing of that form can leave the app's own address or be read as a path.
 */
const slugForm = /^(?=.{2,32}$)[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * First words of an address that the app keeps for itself: those it answers at today, and those
 * it is likely to want. No chapter gets one as its short name.
 */
export const reservedSlugs = [
  ...['api', 'assets', 'authorize', 'components', 'demo', 'mcp', 'oauth', 'sign-in', 'ws'],
  ...['about', 'admin', 'help', 'invitation', 'new', 'nucleate', 'privacy', 'settings', 'terms'],
];

/**
 * Why a chapter was not started: which of the four things asked cannot be used, that the short
 * name or the lead is the demo data's, or that the short name is another chapter's.
 */
export const chapterRefusals = [
  'name',
  'slug',
  'reserved',
  'country',
  'lead',
  'demo',
  'taken',
] as const;
export type ChapterRefusal = (typeof chapterRefusals)[number];

/**
 * An email address, read without its capitals and outer spaces. The one form an email is read in,
 * wherever one is taken: two readings of one address must never differ. `refusal` is what a
 * failed check says, where the caller tells its refusals apart.
 */
export const emailSchema = (refusal?: string) =>
  z.string(refusal).trim().toLowerCase().pipe(z.email(refusal).max(254, refusal));

/** A chapter's short name, as every answer that names a chapter is read: in the form above. */
export const chapterSlugSchema = z.string('slug').regex(slugForm, 'slug');

/** The most letters a chapter's name has. */
export const chapterNameMost = 60;

/**
 * A chapter's name, as it is taken when the chapter is started and when a lead changes it: read
 * without its outer spaces, never spaces alone, and one line of plain text. It stands in sentences
 * that people and a member's connector are told, so a line break, a tab or any other control
 * character inside it is refused.
 */
export const chapterNameSchema = z
  .string('name')
  .trim()
  .min(1, 'name')
  .max(chapterNameMost, 'name')
  .regex(/^[^\p{Cc}\u2028\u2029]*$/u, 'name');

/**
 * A chapter's home country, as it is said once when the chapter is started: the two letters of its
 * ISO 3166-1 code, read without outer spaces and in capitals. The form alone: whether the two
 * letters are a country with a currency is asked where the chapter is started
 * (`chapterStartSchema`).
 */
const homeCountrySchema = z
  .string('country')
  .trim()
  .regex(/^[A-Za-z]{2}$/, 'country')
  .toUpperCase();

/**
 * What starting a chapter takes: its name, its short name, its home country and the email of its
 * first lead. Each check fails with the refusal it stands for, so that `refusalOf` can say which
 * it was.
 */
export const newChapterSchema = z.object({
  name: chapterNameSchema,
  slug: chapterSlugSchema.refine((slug) => !reservedSlugs.includes(slug), 'reserved'),
  country: homeCountrySchema,
  lead: emailSchema('lead'),
});
export type NewChapter = z.infer<typeof newChapterSchema>;

/**
 * The same as it is read where a chapter is started: with the currency the home country stands
 * for by `currencyOf`, and no country, which is kept nowhere (answer A50). The caller hands the
 * table in, because it is no part of the web app. Two letters that are no country, and a country
 * with no currency, are refused as a home country is and in its place among the four, so that the
 * first thing wrong is still the one named.
 */
export const chapterStartSchema = (currencyOf: (country: string) => string | undefined) =>
  newChapterSchema
    .extend({ country: homeCountrySchema.transform(currencyOf).pipe(z.string('country')) })
    .transform(({ country: currency, ...chapter }) => ({ ...chapter, currency }));
export type ChapterStart = z.infer<ReturnType<typeof chapterStartSchema>>;

/** Why what was asked cannot start a chapter: the first thing wrong with it. Nothing for what is not four things at all. */
export const refusalOf = (error: z.ZodError): ChapterRefusal | undefined =>
  chapterRefusals.find((refusal) => refusal === error.issues[0]?.message);

/** How the route that starts a chapter answers one it does not start. */
export const chapterRefusalSchema = z.object({ refused: z.enum(chapterRefusals) });
export type ChapterRefused = z.infer<typeof chapterRefusalSchema>;

const titled = z.object({ title: z.string() });

/**
 * What a chapter holds of playbooks, onboarding steps and tasks, as a member of it reads them
 * until each has routes of its own (Epics 3 and 5).
 */
export const chapterContentsSchema = z.object({
  playbooks: z.array(titled),
  onboardingSteps: z.array(titled),
  tasks: z.array(titled.extend({ example: z.boolean() })),
});
export type ChapterContents = z.infer<typeof chapterContentsSchema>;
