import type { roles } from '@nucleate/shared';

function demoChapter(
  slug: string,
  name: string,
  people: [string, (typeof roles)[number], string][],
) {
  return {
    id: `demo-${slug}`,
    slug,
    name,
    people: people.map(([key, role, fullName]) => ({
      // The name a demo person is signed in by: `alpha.lead`.
      person: `${slug}.${key}`,
      userId: `demo-${slug}.${key}`,
      email: `${slug}.${key}@nucleate.test`,
      name: fullName,
      role,
    })),
  };
}

/** Invented people on a reserved test domain. Tests sign in as `alpha.lead`, `beta.member2` and so on. */
export const demoChapters = [
  demoChapter('alpha', 'Alpha', [
    ['lead', 'lead', 'Asta Example'],
    ['coordinator', 'coordinator', 'Aksel Example'],
    ['member1', 'member', 'Alma Example'],
    ['member2', 'member', 'Anton Example'],
    ['member3', 'member', 'Agnes Example'],
  ]),
  demoChapter('beta', 'Beta', [
    ['lead', 'lead', 'Bodil Sample'],
    ['coordinator', 'coordinator', 'Bjarke Sample'],
    ['member1', 'member', 'Birk Sample'],
    ['member2', 'member', 'Bente Sample'],
    ['member3', 'member', 'Bo Sample'],
  ]),
];
