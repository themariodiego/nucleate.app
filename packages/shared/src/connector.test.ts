import { describe, expect, it } from 'vitest';
import {
  claimTaskInputSchema,
  claudeTaskPrompt,
  claudeTaskUrl,
  commentOnTaskInputSchema,
  connectorAddressFor,
  connectorStatusSchema,
  filterOpenTasks,
  findPlaybookInputSchema,
  formatCommentMentions,
  getTaskInputSchema,
  listOpenTasksInputSchema,
  matchPlaybooks,
  normalizeConnectorScopes,
  submitTaskInputSchema,
} from './connector';
import type { Playbook } from './playbooks';
import type { Task } from './tasks';

function sampleTask(overrides: Partial<Task>): Task {
  return {
    id: 'task-1',
    title: 'Sample task',
    why: 'Matters for the chapter.',
    done: 'Confirmed and posted.',
    teamId: 'team-events',
    size: 'medium',
    due: null,
    playbookId: null,
    state: 'open',
    example: false,
    suggestedBy: null,
    yours: false,
    holder: null,
    givenBack: null,
    reviewer: null,
    submission: null,
    sentBack: null,
    approved: null,
    asked: null,
    snoozedUntil: null,
    ...overrides,
  };
}

function samplePlaybook(overrides: Partial<Playbook>): Playbook {
  return {
    id: 'pb-1',
    title: 'Welcome to Nucleate',
    category: 'Onboarding',
    purpose: 'How our chapter works together.',
    body: 'Read the board and claim a small starter task.',
    owner: 'Asta Example',
    version: 1,
    reviewDue: null,
    reviewedAt: '2026-10-12T12:00:00.000Z',
    ...overrides,
  };
}

describe('connector input schemas', () => {
  it('validates list_open_tasks inputs and rejects invalid sizes or overly long team filters', () => {
    expect(listOpenTasksInputSchema.parse({})).toEqual({});
    expect(listOpenTasksInputSchema.parse({ team: '  Events ', size: 'small' })).toEqual({
      team: 'Events',
      size: 'small',
    });
    expect(listOpenTasksInputSchema.safeParse({ size: 'huge' }).success).toBe(false);
    expect(listOpenTasksInputSchema.safeParse({ team: 'x'.repeat(81) }).success).toBe(false);
  });

  it('validates get_task inputs and rejects blank or overly long task IDs', () => {
    expect(getTaskInputSchema.parse({ taskId: '  demo-alpha-task-1 ' })).toEqual({
      taskId: 'demo-alpha-task-1',
    });
    expect(getTaskInputSchema.safeParse({ taskId: '   ' }).success).toBe(false);
    expect(getTaskInputSchema.safeParse({ taskId: 'x'.repeat(129) }).success).toBe(false);
    expect(getTaskInputSchema.safeParse({}).success).toBe(false);
  });

  it('validates find_playbook inputs and rejects empty or overly long topics', () => {
    expect(findPlaybookInputSchema.parse({ topic: '  meetup room ' })).toEqual({
      topic: 'meetup room',
    });
    expect(findPlaybookInputSchema.safeParse({ topic: '' }).success).toBe(false);
    expect(findPlaybookInputSchema.safeParse({ topic: '   ' }).success).toBe(false);
    expect(findPlaybookInputSchema.safeParse({ topic: 'x'.repeat(121) }).success).toBe(false);
  });

  it('validates write tool inputs and connector status schema', () => {
    expect(claimTaskInputSchema.parse({ taskId: ' task-1 ' })).toEqual({ taskId: 'task-1' });
    expect(
      claimTaskInputSchema.parse({ taskId: 'task-1', confirmed: true, confirmToken: '  tok-1  ' }),
    ).toEqual({
      taskId: 'task-1',
      confirmed: true,
      confirmToken: 'tok-1',
    });
    expect(claimTaskInputSchema.safeParse({ taskId: '   ' }).success).toBe(false);
    expect(claimTaskInputSchema.safeParse({ taskId: 'task-1', confirmed: 'yes' }).success).toBe(
      false,
    );
    expect(claimTaskInputSchema.safeParse({ taskId: 'task-1', confirmToken: '   ' }).success).toBe(
      false,
    );
    expect(
      claimTaskInputSchema.safeParse({ taskId: 'task-1', confirmToken: 'x'.repeat(129) }).success,
    ).toBe(false);

    expect(commentOnTaskInputSchema.parse({ taskId: 'task-1', body: '  Update  ' })).toEqual({
      taskId: 'task-1',
      body: 'Update',
    });
    expect(
      commentOnTaskInputSchema.parse({
        taskId: 'task-1',
        body: 'Update',
        confirmed: true,
        confirmToken: 'tok-2',
      }),
    ).toEqual({
      taskId: 'task-1',
      body: 'Update',
      confirmed: true,
      confirmToken: 'tok-2',
    });
    expect(commentOnTaskInputSchema.safeParse({ taskId: 'task-1', body: '   ' }).success).toBe(
      false,
    );
    expect(
      commentOnTaskInputSchema.safeParse({ taskId: 'task-1', body: 'a'.repeat(601) }).success,
    ).toBe(false);

    expect(
      submitTaskInputSchema.parse({
        taskId: 'task-1',
        note: '  Done  ',
        links: ['https://example.com/proof'],
        confirmed: false,
      }),
    ).toEqual({
      taskId: 'task-1',
      note: 'Done',
      links: ['https://example.com/proof'],
      confirmed: false,
    });
    expect(
      submitTaskInputSchema.parse({
        taskId: 'task-1',
        note: 'Done',
        links: ['https://example.com/proof'],
        confirmed: true,
        confirmToken: 'tok-3',
      }),
    ).toEqual({
      taskId: 'task-1',
      note: 'Done',
      links: ['https://example.com/proof'],
      confirmed: true,
      confirmToken: 'tok-3',
    });
    expect(
      submitTaskInputSchema.safeParse({
        taskId: 'task-1',
        note: 'Done',
        links: ['http://example.com/proof'],
      }).success,
    ).toBe(false);
    expect(
      submitTaskInputSchema.safeParse({
        taskId: 'task-1',
        note: 'Done',
        links: ['https://example.com/a', 'https://example.com/a'],
      }).success,
    ).toBe(false);

    expect(
      connectorStatusSchema.parse({
        connected: true,
        approvalCount: 1,
        lastUsedAt: '2026-12-12T08:00:00.000Z',
      }),
    ).toEqual({
      connected: true,
      approvalCount: 1,
      lastUsedAt: '2026-12-12T08:00:00.000Z',
    });
    expect(
      connectorStatusSchema.safeParse({ connected: true, approvalCount: -1, lastUsedAt: null })
        .success,
    ).toBe(false);
  });
});

describe('formatCommentMentions', () => {
  it('replaces known member mentions with display names and leaves unknown tokens intact', () => {
    expect(
      formatCommentMentions('Thanks @[member-1] and @[member-2]!', [
        { id: 'member-1', name: 'Alma Example' },
      ]),
    ).toBe('Thanks @Alma Example and @[member-2]!');
  });
});

describe('filterOpenTasks', () => {
  const teams = new Map([
    ['team-events', 'Events'],
    ['team-partners', 'Partnerships'],
  ]);
  const tasks = [
    sampleTask({ id: 'open-events-sm', state: 'open', teamId: 'team-events', size: 'small' }),
    sampleTask({ id: 'open-events-md', state: 'open', teamId: 'team-events', size: 'medium' }),
    sampleTask({ id: 'open-partners-lg', state: 'open', teamId: 'team-partners', size: 'large' }),
    sampleTask({ id: 'draft-events', state: 'draft', teamId: 'team-events', size: 'small' }),
    sampleTask({ id: 'held-events', state: 'in progress', teamId: 'team-events', size: 'small' }),
  ];

  it('returns only open tasks when no filters are given', () => {
    expect(filterOpenTasks(tasks, teams, {}).map((t) => t.id)).toEqual([
      'open-events-sm',
      'open-events-md',
      'open-partners-lg',
    ]);
  });

  it('filters by case-insensitive team name and size', () => {
    expect(
      filterOpenTasks(tasks, teams, { team: 'events', size: 'medium' }).map((t) => t.id),
    ).toEqual(['open-events-md']);
    expect(filterOpenTasks(tasks, teams, { team: 'partner' }).map((t) => t.id)).toEqual([
      'open-partners-lg',
    ]);
    expect(filterOpenTasks(tasks, teams, { team: 'nonexistent' })).toEqual([]);
  });
});

describe('matchPlaybooks', () => {
  const guides = [
    samplePlaybook({
      id: 'welcome',
      title: 'Welcome to Nucleate',
      category: 'Onboarding',
      purpose: 'How our chapter works together.',
      body: 'Introduce yourself and pick a starter task.',
    }),
    samplePlaybook({
      id: 'meetup',
      title: 'Prepare a meetup room',
      category: 'Events',
      purpose: 'Set up a room before members arrive.',
      body: 'Connect the projector and check sound from the back row.',
    }),
    samplePlaybook({
      id: 'sponsors',
      title: 'Sponsor outreach guide',
      category: 'Partnerships',
      purpose: 'How we approach local biotech sponsors.',
      body: 'Lead with student impact and confirm catering.',
    }),
  ];

  it('matches by title, category, purpose, body, and simple word variants', () => {
    expect(matchPlaybooks(guides, 'meetup').map((g) => g.id)).toEqual(['meetup']);
    expect(matchPlaybooks(guides, 'projector').map((g) => g.id)).toEqual(['meetup']);
    expect(matchPlaybooks(guides, 'sponsorship').map((g) => g.id)).toEqual(['sponsors']);
    expect(matchPlaybooks(guides, 'sponsorships').map((g) => g.id)).toEqual(['sponsors']);
    expect(matchPlaybooks(guides, 'onboarding').map((g) => g.id)).toEqual(['welcome']);

    const sponsorshipGuide = [
      samplePlaybook({
        id: 'sponsorship-only',
        title: 'Sponsorship deck checklist',
        category: 'Partnerships',
        purpose: 'Prepare sponsorship tiers before outreach.',
        body: 'Update last season sponsorship numbers.',
      }),
    ];
    expect(matchPlaybooks(sponsorshipGuide, 'sponsor').map((g) => g.id)).toEqual([
      'sponsorship-only',
    ]);
  });

  it('does not falsely match unrelated 6-letter words by blind prefix truncation', () => {
    const traps = [
      samplePlaybook({
        id: 'trap',
        title: 'Reviewing a comment',
        category: 'Board',
        purpose: 'Check every section before publishing.',
        body: 'Leave a comment in every section that needs edits.',
      }),
    ];
    expect(matchPlaybooks(traps, 'mentor')).toEqual([]);
    expect(matchPlaybooks(traps, 'events')).toEqual([]);
    expect(matchPlaybooks(traps, 'secret')).toEqual([]);
  });

  it('returns empty when nothing matches', () => {
    expect(matchPlaybooks(guides, 'demo-beta')).toEqual([]);
    expect(matchPlaybooks(guides, '   ')).toEqual([]);
  });
});

describe('connectorAddressFor', () => {
  it('returns the /mcp address for an origin, normalizing trailing slashes and paths', () => {
    expect(connectorAddressFor('https://demo.nucleate.app')).toBe('https://demo.nucleate.app/mcp');
    expect(connectorAddressFor('https://demo.nucleate.app/')).toBe('https://demo.nucleate.app/mcp');
    expect(connectorAddressFor('http://localhost:5173/alpha/profile/claude')).toBe(
      'http://localhost:5173/mcp',
    );
    expect(connectorAddressFor('  https://demo.nucleate.app  ')).toBe(
      'https://demo.nucleate.app/mcp',
    );
  });
});

describe('claudeTaskPrompt and claudeTaskUrl', () => {
  it('builds a plain-English prompt naming the task title, ID, and chapter for get_task', () => {
    const prompt = claudeTaskPrompt({
      chapterName: 'Alpha',
      taskId: 'demo-alpha-task-1',
      taskTitle: 'Book workshop room',
    });
    expect(prompt).toContain('Book workshop room');
    expect(prompt).toContain('demo-alpha-task-1');
    expect(prompt).toContain('Alpha');
    expect(prompt).toContain('get_task');
    expect(prompt.length).toBeLessThanOrEqual(480);
  });

  it('bounds overly long titles and chapters and strips control characters', () => {
    const longTitle = `${'Plan '.repeat(45)}\n\twith\r\nbreaks`;
    const longChapter = `Chapter ${'Name '.repeat(20)}`;
    const prompt = claudeTaskPrompt({
      chapterName: longChapter,
      taskId: '  task-42\n ',
      taskTitle: longTitle,
    });
    expect(prompt).not.toMatch(/[\r\n\t]/);
    expect(prompt).toContain('…');
    expect(prompt).toContain('task-42');
    expect(prompt.length).toBeLessThanOrEqual(480);
  });

  it('handles blank inputs safely without throwing', () => {
    const prompt = claudeTaskPrompt({ chapterName: '  ', taskId: '  ', taskTitle: '   ' });
    expect(prompt).toContain('this task');
    expect(prompt).toContain('get_task');
  });

  it('builds an https://claude.ai/new?q=... URL whose decoded q matches claudeTaskPrompt', () => {
    const input = {
      chapterName: 'Alpha',
      taskId: 'demo-alpha-task-1',
      taskTitle: 'Draft speaker invites & schedule',
    };
    const url = claudeTaskUrl(input);
    expect(url.startsWith('https://claude.ai/new?q=')).toBe(true);
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://claude.ai');
    expect(parsed.pathname).toBe('/new');
    expect(parsed.searchParams.get('q')).toBe(claudeTaskPrompt(input));
  });

  it('truncates non-BMP characters by code point without splitting surrogate pairs or throwing URIError', () => {
    const cases = [
      // 158 ASCII chars + 1 emoji (2 UTF-16 code units, straddling index 159) + tail
      {
        chapterName: `${'c'.repeat(58)}🧬xyz`,
        taskId: 'task-emoji-1',
        taskTitle: `${'a'.repeat(158)}🧬xyz`,
      },
      // 159 ASCII chars + emoji right at the truncation boundary
      {
        chapterName: 'Alpha',
        taskId: 'task-emoji-2',
        taskTitle: `${'a'.repeat(159)}🧬b`,
      },
      // All non-BMP emoji exceeding maxLength
      {
        chapterName: '🧬'.repeat(70),
        taskId: 'task-emoji-3',
        taskTitle: '🧬'.repeat(170),
      },
    ];

    for (const input of cases) {
      expect(() => claudeTaskUrl(input)).not.toThrow();
      const url = claudeTaskUrl(input);
      const parsed = new URL(url);
      expect(parsed.searchParams.get('q')).toBe(claudeTaskPrompt(input));
      expect(parsed.searchParams.get('q')).toContain('…');
    }
  });

  it('strips lone UTF-16 surrogates so claudeTaskUrl never throws URIError', () => {
    const input = {
      chapterName: 'Alpha \ud83e\ud83e chapter',
      taskId: 'task-\uddec-1',
      taskTitle: 'Review 🚀 \ud83e lone \uddec and reversed \udc00\ud83d surrogates',
    };
    expect(() => claudeTaskUrl(input)).not.toThrow();
    const prompt = claudeTaskPrompt(input);
    expect(prompt).toContain('🚀');
    expect(prompt).not.toMatch(
      /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/,
    );
    expect(new URL(claudeTaskUrl(input)).searchParams.get('q')).toBe(prompt);

    const onlySurrogates = {
      chapterName: '\ud83d',
      taskId: '\udc00',
      taskTitle: '\ud83e\ud83e',
    };
    expect(() => claudeTaskUrl(onlySurrogates)).not.toThrow();
    expect(claudeTaskPrompt(onlySurrogates)).toContain('this task');
  });
});

describe('normalizeConnectorScopes', () => {
  it('defaults empty or blank scope lists to all three supported connector scopes', () => {
    expect(normalizeConnectorScopes([])).toEqual(['identity', 'chapter:read', 'tasks:write']);
    expect(normalizeConnectorScopes(['', '   '])).toEqual([
      'identity',
      'chapter:read',
      'tasks:write',
    ]);
  });

  it('honors narrow explicit subsets without escalating and deduplicates in canonical order', () => {
    expect(normalizeConnectorScopes(['identity'])).toEqual(['identity']);
    expect(normalizeConnectorScopes(['chapter:read'])).toEqual(['chapter:read']);
    expect(normalizeConnectorScopes(['tasks:write', 'identity', 'tasks:write'])).toEqual([
      'identity',
      'tasks:write',
    ]);
    expect(normalizeConnectorScopes(['chapter:read', 'identity'])).toEqual([
      'identity',
      'chapter:read',
    ]);
  });

  it('returns null whenever any unknown or unsupported scope is requested', () => {
    expect(normalizeConnectorScopes(['admin'])).toBeNull();
    expect(normalizeConnectorScopes(['identity', 'chapter:admin'])).toBeNull();
    expect(normalizeConnectorScopes(['identity', 'offline_access'])).toBeNull();
  });
});
