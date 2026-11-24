import type { roles } from '@nucleate/shared';

/**
 * The domain of every demo person's email. Its last part is reserved for tests, so no mailbox can
 * be at an address on it: such an address is nobody's real one.
 */
export const demoDomain = 'nucleate.test';

/** A demo team: its name, what it is for, and its people by the key they are signed in by, its team coordinator first. */
type Team = [name: string, purpose: string, coordinator: string, ...others: string[]];

function demoChapter(
  slug: string,
  name: string,
  people: [string, (typeof roles)[number], string][],
  teams: Team[],
) {
  const memberId = (key: string) => `member-demo-${slug}.${key}`;
  return {
    id: `demo-${slug}`,
    slug,
    name,
    // Ids that every reset gives again, as it gives its people theirs.
    teams: teams.map(([teamName, purpose, coordinator, ...others], at) => ({
      id: `demo-${slug}-team-${at + 1}`,
      name: teamName,
      purpose,
      coordinatorId: memberId(coordinator),
      memberIds: [coordinator, ...others].map(memberId),
    })),
    people: people.map(([key, role, fullName]) => ({
      // The name a demo person is signed in by: `alpha.lead`.
      person: `${slug}.${key}`,
      userId: `demo-${slug}.${key}`,
      email: `${slug}.${key}@${demoDomain}`,
      name: fullName,
      role,
    })),
  };
}

/**
 * Invented people on a reserved test domain. Tests sign in as `alpha.lead`, `beta.member2` and so on.
 * Each chapter has two teams: one coordinated by the chapter's coordinator, one by a member, so that
 * the chapter's role and the team's are seen apart. Nobody is on a team as `member1`, who is the
 * person most specs change.
 */
export const demoChapters = [
  demoChapter(
    'alpha',
    'Alpha',
    [
      ['lead', 'lead', 'Asta Example'],
      ['coordinator', 'coordinator', 'Aksel Example'],
      ['member1', 'member', 'Alma Example'],
      ['member2', 'member', 'Anton Example'],
      ['member3', 'member', 'Agnes Example'],
    ],
    [
      [
        'Events',
        'Plans the chapter’s meetups, talks and socials.',
        'coordinator',
        'member2',
        'lead',
      ],
      ['Partnerships', 'Finds sponsors and partners, and keeps them close.', 'member3', 'lead'],
    ],
  ),
  demoChapter(
    'beta',
    'Beta',
    [
      ['lead', 'lead', 'Bodil Sample'],
      ['coordinator', 'coordinator', 'Bjarke Sample'],
      ['member1', 'member', 'Birk Sample'],
      ['member2', 'member', 'Bente Sample'],
      ['member3', 'member', 'Bo Sample'],
    ],
    [
      ['Outreach', 'Brings new members to the chapter’s events.', 'coordinator', 'member2', 'lead'],
      [
        'Communications',
        'Writes the newsletter and keeps the pages up to date.',
        'member3',
        'lead',
      ],
    ],
  ),
];
