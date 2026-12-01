import { z } from './zod';

export const playbooksSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    category: z.string(),
    purpose: z.string(),
    body: z.string(),
    owner: z.string().nullable(),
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
