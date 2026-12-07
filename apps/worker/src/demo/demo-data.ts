import { addDays, dateIn, currencyWithoutHome, type roles } from '@nucleate/shared';

/**
 * The domain of every demo person's email. Its last part is reserved for tests, so no mailbox can
 * be at an address on it: such an address is nobody's real one.
 */
export const demoDomain = 'nucleate.test';

/** A demo team: its name, what it is for, and its people by the key they are signed in by, its team coordinator first. */
type Team = [name: string, purpose: string, coordinator: string, ...others: string[]];

/** What a demo chapter's own task says: its title, why it matters and what done looks like. */
type Task = [title: string, why: string, done: string];

function demoChapter(
  slug: string,
  name: string,
  people: [string, (typeof roles)[number], string][],
  teams: Team[],
  [title, why, done]: Task,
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
    // One task beside the three every chapter starts with, under an id that every reset gives
    // again: its first team's, published by its lead, and due three weeks after the reset.
    task: {
      id: `demo-${slug}-task-1`,
      title,
      why,
      done,
      teamId: `demo-${slug}-team-1`,
      publishedBy: memberId('lead'),
    },
    playbook: {
      id: `demo-${slug}-meetup`,
      title: 'Prepare a meetup room',
      category: 'Events',
      purpose: 'Set up a room before members arrive.',
      ownerId: memberId('coordinator'),
      reviewedAt: new Date('2026-10-12T12:00:00Z'),
      body: '## Before the meetup\nWalk through the room as a guest. Check that the entrance and aisles are clear.\n\nConnect the projector and open the slides. Check the sound from the back row.\n\n## Open the doors\nPut a welcome sign at the entrance.\n\nAsk a teammate to greet each guest and point out seats.',
    },
    finished: {
      id: `demo-${slug}-finished`,
      title: slug === 'alpha' ? 'Finish the welcome guide' : 'Finish the open house guide',
      publishedBy: memberId('lead'),
      holderId: memberId('member2'),
    },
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

/** The read-only slices of events and sessions until their creation stories (answer A4). */
export function demoPublications(slug: string, now: Date) {
  const alpha = slug === 'alpha';
  const row = (
    id: string,
    kind: 'event' | 'session',
    title: string,
    body: string,
    days: number | null,
  ) => ({
    id: slug + '-' + id,
    kind,
    title,
    body,
    memberId: `member-demo-${slug}.${kind === 'event' ? 'lead' : 'member1'}`,
    publishedAt: days === null ? null : new Date(now.getTime() - days * 86_400_000),
  });
  return [
    row(
      'welcome',
      'event',
      alpha ? 'Winter welcome evening' : 'Spring open house',
      'Meet the team and find a first task together.',
      1,
    ),
    row(
      'outline',
      'session',
      alpha ? 'Outline the welcome talk' : 'Prepare the open house',
      'Drafted the introduction and collected questions for the team.',
      2,
    ),
    row(
      'social',
      'event',
      alpha ? 'Team coffee morning' : 'Meet the outreach team',
      'An informal morning for members to meet.',
      10,
    ),
    row(
      'autumn',
      'session',
      alpha ? 'Plan the autumn workshop' : 'Review the spring programme',
      'Wrote a first agenda for the chapter to discuss.',
      12,
    ),
    row('private', 'session', 'Private planning notes', 'For the session owner.', null),
    row('draft', 'event', 'Draft event proposal', 'Still being planned.', null),
  ];
}

/**
 * Invented people on a reserved test domain. Tests sign in as `alpha.lead`, `beta.member2` and so on.
 * Each chapter has two teams: one coordinated by the chapter's coordinator, one by a member, so that
 * the chapter's role and the team's are seen apart. Nobody is on a team as `member1`, who is the
 * person most specs change. Each chapter has one finished task and one open task with a team and a
 * due date, so that a board shows what a task with both looks like.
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
    [
      'Book a room for the winter meetup',
      'Without a room there is no meetup, and the good rooms go early.',
      'A room for 40 people is booked, and its confirmation is in the shared folder.',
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
    [
      'Invite the new students to the first talk',
      'A first talk is where most members decide to come back.',
      'Every new student has had an invitation by name, and the list says who answered.',
    ],
  ),
];

/** Resets put two events ahead of today and one in the past, regardless of the reset date. */
export function demoSchedule(slug: string, now: Date, news: ReturnType<typeof demoPublications>) {
  const member = (key: string) => 'member-demo-' + slug + '.' + key;
  const scheduled = (
    id: string,
    title: string,
    description: string,
    days: number,
    publishedAt: Date | null,
  ) => {
    const startsAt = new Date(now);
    startsAt.setUTCDate(startsAt.getUTCDate() + days);
    startsAt.setUTCHours(id.endsWith('-social') ? 8 : 18, 0, 0, 0);
    return {
      id,
      title,
      description,
      ownerId: member(id.endsWith('-poster') ? 'member1' : 'lead'),
      approvedBudgetMinor: id.endsWith('-poster') ? 20_000 : null,
      location: 'Commons, room 2',
      audience: 'New and returning members',
      capacity: 4,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 90 * 60_000),
      publishedAt,
    };
  };
  const events = news
    .filter((item) => item.kind === 'event')
    .map((item) =>
      scheduled(
        item.id,
        item.title,
        item.body,
        item.id.endsWith('-social') ? -4 : 5,
        item.publishedAt,
      ),
    );
  events.unshift(
    scheduled(
      slug + '-poster',
      slug === 'alpha' ? 'Poster exchange' : 'Volunteer roundtable',
      'Share work in progress with your chapter.',
      12,
      now,
    ),
  );
  const signups = [
    {
      eventId: slug + '-welcome',
      memberId: member('coordinator'),
      status: 'confirmed' as const,
      createdAt: now,
    },
  ];
  // Beta has a door to staff on reset day and a finished coffee morning to write about.
  const roles = [];
  if (slug === 'beta') {
    const day = scheduled(
      'beta-open-house',
      'Volunteer open house',
      'Meet volunteers from across the chapter.',
      0,
      now,
    );
    day.startsAt = new Date(now);
    day.endsAt = new Date(now);
    day.endsAt.setUTCHours(24, 0, 0, 0);
    events.push(day);
    for (const id of [day.id, 'beta-social']) {
      roles.push({
        id: id + '-host',
        eventId: id,
        name: 'Welcome desk',
        holderId: member('coordinator'),
      });
      signups.push({
        eventId: id,
        memberId: member('member1'),
        status: 'confirmed',
        createdAt: now,
      });
    }
  }
  const proposal = {
    id: slug + '-lab',
    proposerId: member('member1'),
    title: slug === 'alpha' ? 'Open lab afternoon' : 'Volunteer welcome lunch',
    goal: 'Introduce volunteers to the chapter.',
    audience: 'New volunteers',
    needs: 'A meeting room and tables',
    roughDate: addDays(dateIn(now, 'UTC'), 21),
    budgetMinor: 25000,
    currency: currencyWithoutHome,
    status: 'question' as const,
    createdAt: now,
  };
  const comment = {
    id: slug + '-lab-question',
    proposalId: proposal.id,
    authorId: member('lead'),
    body: 'How many tables will you need?',
    createdAt: now,
  };
  return { events, signups, roles, proposal, comment };
}
