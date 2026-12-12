import { randomUUID } from 'node:crypto';
import { UnauthorizedError } from '@modelcontextprotocol/client';
import { meSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { atTheClient, connectorClient } from './support/connector-client';
import { openEvidencePage, show, test } from './support/evidence';
import { gammaWith } from './support/gamma';

// Story 11.1 (NA-69): Use my chapter's context in Claude (R25, NF1).
// Proven with a real MCP SDK client (@modelcontextprotocol/client) approved through /authorize.

test.describe.configure({ mode: 'parallel', timeout: 60_000 });

const allow = (page: Page) => page.getByRole('button', { name: 'Allow access' });

/** Approves a fresh MCP client for whichever member the page is currently signed in as. */
async function connectCurrentMember(page: Page, label = 'Claude (test client)') {
  const client = connectorClient(label);
  const consent = await client.askToConnect();
  const cameBackTo = await atTheClient(page, async () => {
    await page.goto(consent.href);
    await allow(page).click();
  });
  await client.takeAnswer(cameBackTo);
  return { client, connected: await client.connect() };
}

/** ISO datetimes for a future event starting `daysAhead` days from now. */
function futureWindow(daysAhead: number) {
  const start = new Date(Date.now() + daysAhead * 86_400_000);
  start.setUTCMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 90 * 60_000);
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}

test('AC1: with the connector added, I can ask Claude for my tasks, the open tasks, a playbook on a topic and upcoming events, and it answers from my chapter', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const board = await gamma.kept();
  const eventsTeam = board.teams.find((team) => team.name === 'Events');
  if (!eventsTeam) throw new Error('Gamma has no Events team.');
  const gretaMe = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member;

  // Greta creates published tasks, a playbook on sponsorship, and an upcoming event with a crew role.
  const openTask = await gamma.task({
    title: 'Book catering for meetup',
    why: 'Members stay longer when food is ready.',
    done: 'Catering quote confirmed and shared with Events.',
    size: 'medium',
    teamId: eventsTeam.id,
    state: 'open',
  });
  const activeTask = await gamma.task({
    title: 'Reserve meetup room',
    why: 'We need a confirmed room before posting the invite.',
    done: 'Room booking reference posted in task comments.',
    size: 'small',
    teamId: eventsTeam.id,
    state: 'open',
  });
  const submittedTask = await gamma.task({
    title: 'Draft speaker shortlist',
    why: 'Speakers need three weeks notice.',
    done: 'Five speakers listed with topic ideas.',
    size: 'small',
    teamId: eventsTeam.id,
    state: 'open',
  });

  await gamma.send('POST', `${gamma.at}/playbooks`, {
    id: randomUUID(),
    content: {
      title: 'Sponsor outreach guide',
      category: 'Partnerships',
      purpose: 'How Gamma approaches local biotech sponsors.',
      body: '## First message\nLead with the chapter mission and student impact.\n\n## Follow-up\nConfirm venue or catering support two weeks ahead.',
    },
  });

  const draftKey = randomUUID();
  const eventId = `draft-${draftKey}`;
  const window = futureWindow(10);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { id: draftKey, expectedMember: gretaMe.id, title: 'Autumn chapter mixer' },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/${eventId}`,
    {
      expectedMember: gretaMe.id,
      base: 0,
      publish: true,
      title: 'Autumn chapter mixer',
      description: 'Meet volunteers and hear about autumn projects.',
      audience: 'Chapter members and newcomers',
      location: 'Innovation Hub, room 4',
      startsAt: window.startsAt,
      endsAt: window.endsAt,
      capacity: 30,
    },
    204,
  );
  await gamma.send('PUT', `${gamma.at}/events/${eventId}/crew`, {
    expectedMember: gretaMe.id,
    kind: 'role',
    id: randomUUID(),
    name: 'Door welcome',
  });

  // Carl claims two tasks, comments on one, submits the other, and signs up for the event.
  await gamma.signInAs('carl');
  const carlMe = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member;
  await gamma.send('POST', `${gamma.at}/tasks/${activeTask.id}/claim`);
  await gamma.send(
    'POST',
    `${gamma.at}/tasks/${activeTask.id}/comments`,
    { body: 'Checking room availability for Tuesday evening.' },
    201,
  );
  await gamma.send('POST', `${gamma.at}/tasks/${submittedTask.id}/claim`);
  await gamma.send('POST', `${gamma.at}/tasks/${submittedTask.id}/submit`, {
    note: 'Shortlist ready for review.',
    links: ['https://example.com/speakers'],
  });
  await gamma.send('PUT', `${gamma.at}/events/${eventId}/signup`, {
    expectedMember: carlMe.id,
    joined: true,
  });

  const { connected } = await test.step('Carl Example connects Claude to Gamma', () =>
    connectCurrentMember(page, 'Claude (AC1)'));

  try {
    await openEvidencePage(page, 'Claude asks Gamma through Carl Example’s connector');

    await test.step('list_my_tasks returns Carl’s in-progress and submitted tasks', async () => {
      const answer = await connected.callTool({ name: 'list_my_tasks', arguments: {} });
      expect(answer.isError).toBeFalsy();
      const data = answer.structuredContent as {
        chapter: string;
        inProgress: { id: string; title: string; state: string }[];
        inReview: { id: string; title: string; state: string }[];
        toReview: unknown[];
      };
      expect(data.chapter).toBe('Gamma');
      expect(data.inProgress.map((t) => t.title)).toEqual(['Reserve meetup room']);
      expect(data.inReview.map((t) => t.title)).toEqual(['Draft speaker shortlist']);
      expect(data.toReview).toEqual([]);
      await show(
        page,
        'list_my_tasks (Gamma)',
        `In progress: ${data.inProgress.map((t) => t.title).join(', ')}\nIn review: ${data.inReview.map((t) => t.title).join(', ')}`,
      );
    });

    await test.step('list_open_tasks returns open board tasks and filters by team and size', async () => {
      const answer = await connected.callTool({
        name: 'list_open_tasks',
        arguments: { team: 'Events', size: 'medium' },
      });
      expect(answer.isError).toBeFalsy();
      const data = answer.structuredContent as {
        chapter: string;
        tasks: { id: string; title: string; team: string | null; size: string }[];
      };
      expect(data.chapter).toBe('Gamma');
      expect(data.tasks.map((t) => t.id)).toEqual([openTask.id]);
      expect(data.tasks[0]).toMatchObject({
        title: 'Book catering for meetup',
        team: 'Events',
        size: 'medium',
      });
      await show(
        page,
        'list_open_tasks (team: Events, size: medium)',
        data.tasks.map((t) => `• ${t.title} (${t.size})`).join('\n'),
      );
    });

    await test.step('get_task returns the full task details and board comments', async () => {
      const answer = await connected.callTool({
        name: 'get_task',
        arguments: { taskId: activeTask.id },
      });
      expect(answer.isError).toBeFalsy();
      const data = answer.structuredContent as {
        title: string;
        why: string;
        done: string;
        holder: string | null;
        comments: { author: string; body: string }[];
      };
      expect(data).toMatchObject({
        title: 'Reserve meetup room',
        why: 'We need a confirmed room before posting the invite.',
        done: 'Room booking reference posted in task comments.',
        holder: 'Carl Example',
      });
      expect(data.comments).toEqual([
        expect.objectContaining({
          author: 'Carl Example',
          body: 'Checking room availability for Tuesday evening.',
        }),
      ]);
      await show(
        page,
        'get_task (Reserve meetup room)',
        `Holder: ${data.holder}\nWhy: ${data.why}\nComment: ${data.comments[0]?.body}`,
      );
    });

    await test.step('find_playbook finds the chapter’s published playbook on a topic', async () => {
      const answer = await connected.callTool({
        name: 'find_playbook',
        arguments: { topic: 'sponsorship' },
      });
      expect(answer.isError).toBeFalsy();
      const data = answer.structuredContent as {
        chapter: string;
        playbooks: { title: string; category: string; body: string }[];
      };
      expect(data.chapter).toBe('Gamma');
      expect(data.playbooks[0]).toMatchObject({
        title: 'Sponsor outreach guide',
        category: 'Partnerships',
      });
      expect(data.playbooks[0]?.body).toContain('Lead with the chapter mission');
      await show(
        page,
        'find_playbook (topic: sponsorship)',
        `${data.playbooks[0]?.title} — ${data.playbooks[0]?.category}\nLead with the chapter mission and student impact.`,
      );
    });

    await test.step('list_upcoming_events returns upcoming published events with sign-up and crew roles', async () => {
      const answer = await connected.callTool({ name: 'list_upcoming_events', arguments: {} });
      expect(answer.isError).toBeFalsy();
      const data = answer.structuredContent as {
        chapter: string;
        events: {
          id: string;
          title: string;
          location: string;
          signup: string | null;
          placesLeft: number;
          crewRoles: { name: string; holder: string | null }[];
        }[];
      };
      expect(data.chapter).toBe('Gamma');
      expect(data.events).toEqual([
        expect.objectContaining({
          id: eventId,
          title: 'Autumn chapter mixer',
          location: 'Innovation Hub, room 4',
          signup: 'confirmed',
          placesLeft: 29,
          crewRoles: [{ name: 'Door welcome', holder: null }],
        }),
      ]);
      const serialized = JSON.stringify(data);
      expect(serialized).not.toMatch(/Alpha|Beta|Bodil Sample|Asta Example/);
      await show(
        page,
        'list_upcoming_events (Gamma)',
        `Autumn chapter mixer · Innovation Hub, room 4\nSign-up: confirmed · 29 places left · Crew: Door welcome`,
      );
    });
  } finally {
    await connected.close();
  }
});

test('AC2: Claude can see only what I can see in the app', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'member' });
  const gretaMe = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member;
  await gamma.signInAs('nora');
  const noraMe = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member;
  const noraSuggestion = await gamma.task({
    title: 'Nora private suggestion',
    why: 'Only publishers and Nora should see this.',
    done: 'Published on board.',
    state: 'suggested',
  });
  await gamma.send('POST', `${gamma.at}/feedback`, {
    clientId: randomUUID(),
    kind: 'idea',
    body: 'Nora private feedback note',
    page: `/${gamma.slug}/board`,
    appVersion: '0.1.0',
    shareNameWithMaintainers: false,
  });

  // Greta creates lead-only / private items: draft task, unpublished event, 1:1, goal, partner, and a published event.
  await gamma.signInAs('greta');
  const draftTask = await gamma.task({
    title: 'Secret lead draft task',
    why: 'Not ready for members yet.',
    done: 'Reviewed by leads.',
    state: 'draft',
  });
  const hiddenEventId = randomUUID();
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { id: hiddenEventId, expectedMember: gretaMe.id, title: 'Unpublished planning draft' },
    204,
  );
  const publishedDraftKey = randomUUID();
  const publishedEventId = `draft-${publishedDraftKey}`;
  const window = futureWindow(7);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { id: publishedDraftKey, expectedMember: gretaMe.id, title: 'Chapter showcase' },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/${publishedEventId}`,
    {
      expectedMember: gretaMe.id,
      base: 0,
      publish: true,
      title: 'Chapter showcase',
      description: 'Present chapter projects.',
      audience: 'Members',
      location: 'Main Hall',
      startsAt: window.startsAt,
      endsAt: window.endsAt,
      capacity: 20,
    },
    204,
  );
  await gamma.send('POST', `${gamma.at}/one-on-ones`, {
    id: randomUUID(),
    partnerId: noraMe.id,
    date: '2027-03-10',
    agenda: 'Private 1:1 mentoring note',
  });
  await gamma.send('POST', `${gamma.at}/goals`, {
    id: randomUUID(),
    title: 'Private lead goal',
    note: 'Visible only to Greta.',
    sharedWithLeads: false,
  });
  await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Secret Biotech Sponsor',
    ask: 'Annual venue grant',
    ownerId: gretaMe.id,
    stage: 'lead',
    contacts: [
      {
        name: 'Soren Contact',
        role: 'VP',
        email: 'hidden@example.org',
        source: 'Nordic Summit',
      },
    ],
  });

  // Nora signs up for Greta's event so Greta (owner) sees attendees, while Carl must not.
  await gamma.signInAs('nora');
  await gamma.send('PUT', `${gamma.at}/events/${publishedEventId}/signup`, {
    expectedMember: noraMe.id,
    joined: true,
  });

  // Connect one MCP client as Carl (member) and another as Greta (lead).
  await gamma.signInAs('carl');
  const carlMe = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member;
  const carlConn = await test.step('Carl Example (member) connects Claude', () =>
    connectCurrentMember(page, 'Claude (Carl)'));
  await gamma.signInAs('greta');
  const gretaConn = await test.step('Greta Example (lead) connects Claude', () =>
    connectCurrentMember(page, 'Claude (Greta)'));

  try {
    await openEvidencePage(page, 'Visibility and isolation checks across roles and chapters');

    await test.step('As a member, Carl cannot see drafts, others’ suggestions, private items, or event attendees', async () => {
      const openTasks = await carlConn.connected.callTool({
        name: 'list_open_tasks',
        arguments: {},
      });
      const myTasks = await carlConn.connected.callTool({ name: 'list_my_tasks', arguments: {} });
      const events = await carlConn.connected.callTool({
        name: 'list_upcoming_events',
        arguments: {},
      });
      const playbooks = await carlConn.connected.callTool({
        name: 'find_playbook',
        arguments: { topic: 'Secret' },
      });
      const draftRead = await carlConn.connected.callTool({
        name: 'get_task',
        arguments: { taskId: draftTask.id },
      });
      const otherSuggestionRead = await carlConn.connected.callTool({
        name: 'get_task',
        arguments: { taskId: noraSuggestion.id },
      });
      const betaTaskRead = await carlConn.connected.callTool({
        name: 'get_task',
        arguments: { taskId: 'demo-beta-task-1' },
      });

      expect(draftRead.isError).toBe(true);
      expect(otherSuggestionRead.isError).toBe(true);
      expect(betaTaskRead.isError).toBe(true);

      const eventsData = events.structuredContent as {
        events: { id: string; title: string; attendees?: string[] }[];
      };
      expect(eventsData.events.map((e) => e.title)).toEqual(['Chapter showcase']);
      expect(eventsData.events[0]?.attendees).toBeUndefined();

      const everythingCarlSaw = JSON.stringify([
        openTasks,
        myTasks,
        events,
        playbooks,
        draftRead,
        otherSuggestionRead,
        betaTaskRead,
      ]);
      for (const secret of [
        'Secret lead draft task',
        'Nora private suggestion',
        'Unpublished planning draft',
        'Private 1:1 mentoring note',
        'Private lead goal',
        'Secret Biotech Sponsor',
        'hidden@example.org',
        'Nora private feedback note',
        'Nora Example',
        'Beta',
        'Bodil Sample',
      ]) {
        expect(everythingCarlSaw, `Carl must not see “${secret}”`).not.toContain(secret);
      }

      await show(
        page,
        'Member visibility (Carl Example)',
        'Draft task: refused\nOther member’s suggestion: refused\nBeta chapter task: refused\nEvent attendees & private data: hidden',
      );
    });

    await test.step('As lead and event owner, Greta sees drafts and her own event attendees, never unpublished events or Beta', async () => {
      const draftRead = await gretaConn.connected.callTool({
        name: 'get_task',
        arguments: { taskId: draftTask.id },
      });
      expect(draftRead.isError).toBeFalsy();
      expect(draftRead.structuredContent).toMatchObject({
        title: 'Secret lead draft task',
        state: 'draft',
      });

      const events = await gretaConn.connected.callTool({
        name: 'list_upcoming_events',
        arguments: {},
      });
      const eventsData = events.structuredContent as {
        events: { title: string; attendees?: string[] }[];
      };
      expect(eventsData.events).toEqual([
        expect.objectContaining({
          title: 'Chapter showcase',
          attendees: ['Nora Example'],
        }),
      ]);
      expect(JSON.stringify(events)).not.toContain('Unpublished planning draft');

      const betaRead = await gretaConn.connected.callTool({
        name: 'get_task',
        arguments: { taskId: 'demo-beta-task-1', chapter: 'beta', chapterId: 'demo-beta' },
      });
      expect(betaRead.isError).toBe(true);
      expect(JSON.stringify(betaRead)).not.toMatch(/Beta|Bodil Sample/);

      await show(
        page,
        'Lead & owner visibility (Greta Example)',
        'Lead draft task: visible\nOwn event attendees: Nora Example\nUnpublished event & Beta chapter: hidden',
      );
    });

    await test.step('When a lead pauses Carl, his connected Claude client is refused at once', async () => {
      await gamma.signInAs('greta');
      await gamma.send('PATCH', `${gamma.at}/people/${carlMe.id}`, { status: 'paused' });
      await expect(
        carlConn.connected.callTool({ name: 'list_my_tasks', arguments: {} }),
      ).rejects.toBeInstanceOf(UnauthorizedError);
      await show(
        page,
        'Paused member access revoked immediately',
        'list_my_tasks after pause → 401 Unauthorized',
      );
    });
  } finally {
    await carlConn.connected.close().catch(() => undefined);
    await gretaConn.connected.close().catch(() => undefined);
  }
});

test('AC3: each tool says in plain words what it does and when to use it', async ({ page, as }) => {
  await as('alpha.member1');
  const { connected } = await test.step('Alma Example connects Claude to Alpha', () =>
    connectCurrentMember(page, 'Claude (AC3)'));

  try {
    const { tools } = await connected.listTools();
    await openEvidencePage(page, 'Connector tool descriptions and read-only annotations');

    await test.step('All six read-only tools are registered with plain-English descriptions', async () => {
      const readOnlyNames = [
        'who_am_i',
        'list_my_tasks',
        'list_open_tasks',
        'get_task',
        'find_playbook',
        'list_upcoming_events',
      ];
      const names = tools.map((tool) => tool.name);
      expect(names).toEqual(expect.arrayContaining(readOnlyNames));

      for (const tool of tools) {
        expect(tool.title?.trim().length ?? 0, `${tool.name} title`).toBeGreaterThan(2);
        const description = tool.description ?? '';
        expect(description.length, `${tool.name} description`).toBeGreaterThan(40);
        expect(description, `${tool.name} says when to use it`).toMatch(/use it/i);
        expect(description, `${tool.name} avoids technical jargon`).not.toMatch(
          /Durable Object|SQLite|D1|JSON-RPC|HTTP|endpoint|API/i,
        );
        expect(tool.outputSchema, `${tool.name} outputSchema`).toBeDefined();

        if (readOnlyNames.includes(tool.name)) {
          expect(description, `${tool.name} says it only reads / changes nothing`).toMatch(
            /changes nothing|only reads/i,
          );
          expect(tool.annotations, `${tool.name} annotations`).toMatchObject({
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
          });
        }
      }

      const readOnlyTools = tools.filter((tool) => readOnlyNames.includes(tool.name));
      await show(
        page,
        '6 read-only tools registered',
        readOnlyTools.map((tool) => `• ${tool.name} — ${tool.title}`).join('\n'),
      );
    });

    await test.step('Task tools explain what they do and when to use them', async () => {
      const taskTools = tools.filter((tool) =>
        ['list_my_tasks', 'list_open_tasks', 'get_task'].includes(tool.name),
      );
      for (const tool of taskTools) {
        await show(page, tool.name, tool.description ?? '');
      }
    });

    await test.step('Playbook and event tools explain what they do and when to use them', async () => {
      const otherTools = tools.filter((tool) =>
        ['find_playbook', 'list_upcoming_events'].includes(tool.name),
      );
      for (const tool of otherTools) {
        await show(page, tool.name, tool.description ?? '');
      }
    });
  } finally {
    await connected.close();
  }
});
