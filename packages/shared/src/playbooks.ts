import { oneLine } from './teams';
import { z } from './zod';

export const guideLimits = {
  title: 120,
  category: 60,
  purpose: 200,
  body: 16000,
  suggestion: 1500,
};
export const guideContentSchema = z.object({
  title: oneLine(guideLimits.title),
  category: oneLine(guideLimits.category),
  purpose: oneLine(guideLimits.purpose),
  body: z.string().trim().min(1).max(guideLimits.body),
});
export type GuideContent = z.infer<typeof guideContentSchema>;
const number = z.number().int().positive();
// A browser draft deliberately accepts incomplete fields and whitespace.
export const guideDraftSchema = z.object({
  submissionId: z.uuid(),
  id: z.string(),
  base: number.nullable(),
  content: z.object({
    title: z.string(),
    category: z.string(),
    purpose: z.string(),
    body: z.string(),
  }),
});
// The browser binds a draft to the chapter member who composed it. Older clients omit the precondition.
const expectedMember = z.string().min(1).optional();
export const createGuideSchema = z.object({
  id: z.uuid(),
  content: guideContentSchema,
  expectedMember,
});
export const changeGuideSchema = z.union([
  z.object({ base: number, content: guideContentSchema, expectedMember }),
  z.object({ base: number, restore: number, expectedMember }),
]);
export type GuideChange = z.infer<typeof changeGuideSchema>;
const publicationSchema = z.object({
  by: z.string(),
  at: z.iso.datetime(),
  restoredFrom: number.nullable(),
});
export type GuidePublication = z.infer<typeof publicationSchema>;
export const versionsSchema = z.array(
  z.object({
    version: number,
    publication: publicationSchema.nullable(),
    title: z.string(),
    category: z.string(),
    purpose: z.string(),
    body: z.string(),
  }),
);
export type GuideVersion = z.infer<typeof versionsSchema>[number];
export const suggestionSchema = z.object({
  expectedMember,
  id: z.uuid(),
  body: z.string().trim().min(1).max(guideLimits.suggestion),
});
export const suggestionsSchema = z.array(
  z.object({ id: z.string(), by: z.string(), body: z.string() }),
);

/** A guide is due on its six-month anniversary, or the last day of a shorter month. */
export function reviewDueAt(last: Date) {
  const end = new Date(last);
  end.setUTCMonth(end.getUTCMonth() + 7, 0);
  end.setUTCDate(Math.min(last.getUTCDate(), end.getUTCDate()));
  return end.toISOString();
}

/** Readers and previews create anchors only for explicit web addresses. */
export function safeGuideLink(address: string) {
  if (!/^https?:\/\//i.test(address)) return null;
  try {
    return new URL(address).href;
  } catch {
    return null;
  }
}

export const playbooksSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    category: z.string(),
    purpose: z.string(),
    body: z.string(),
    owner: z.string().nullable(),
    version: number,
    reviewDue: z.iso.datetime().nullable(),
    reviewedAt: z.iso.datetime().nullable(),
  }),
);
export type Playbook = z.infer<typeof playbooksSchema>[number];

/** A guide can begin with ordinary paragraphs, including starter guides written before headings. */
export function sectionsOf(body: string) {
  const [intro, ...headed] = body.replace(/\r\n?/g, '\n').split(/^##[ \t]+(.+?)[ \t]*$/gm);
  const sections: { heading: string | null; body: string }[] = [];
  if (intro?.trim()) sections.push({ heading: null, body: intro.trim() });
  for (let i = 0; i < headed.length; i += 2) {
    sections.push({ heading: headed[i]?.trim() ?? null, body: headed[i + 1]?.trim() ?? '' });
  }
  return sections;
}
