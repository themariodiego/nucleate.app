import { UnauthorizedError } from '@modelcontextprotocol/client';
import { activitySchema, tasksSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { atTheClient, connector, connectorClient } from './support/connector-client';
import { closeUp, hold, openEvidencePage, show, test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

// Story 11.2 (NA-70): Act on tasks from Claude (R25).
// Proven with a real MCP SDK client (@modelcontextprotocol/client) approved through /authorize,
// plus real app UI checks on the task page and the member's profile settings.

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

test('AC1: I can ask Claude to claim a task, comment on it or submit my work; Claude shows me what it will do and does it only when I agree', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const board = await gamma.kept();
  const eventsTeam = board.teams.find((team) => team.name === 'Events');
  if (!eventsTeam) throw new Error('Gamma has no Events team.');

  const task = await gamma.task({
    title: 'Book workshop room',
    why: 'Members need a confirmed venue before invitations go out.',
    done: 'Booking link and room number shared for review.',
    size: 'small',
    teamId: eventsTeam.id,
    state: 'open',
  });

  await gamma.signInAs('carl');
  const { connected } = await test.step('Carl Example connects Claude to Gamma', () =>
    connectCurrentMember(page, 'Claude (AC1)'));

  const readTask = async () => {
    const parsed = tasksSchema.parse(await (await gamma.send('GET', `${gamma.at}/tasks`)).json());
    const found = parsed.tasks.find((one) => one.id === task.id);
    if (!found) throw new Error('Task disappeared.');
    return found;
  };
  const readActivity = async () =>
    activitySchema.parse(
      await (await gamma.send('GET', `${gamma.at}/tasks/${task.id}/activity`)).json(),
    ).activity;

  try {
    await openEvidencePage(page, 'Write tools preview first and act only when Carl agrees');

    await test.step('Write tools advertise non-read-only annotations and plain-English preview rules', async () => {
      const { tools } = await connected.listTools();
      const writeTools = tools.filter((tool) =>
        ['claim_task', 'comment_on_task', 'submit_task'].includes(tool.name),
      );
      expect(writeTools.map((tool) => tool.name)).toEqual([
        'claim_task',
        'comment_on_task',
        'submit_task',
      ]);
      for (const tool of writeTools) {
        expect(tool.annotations).toMatchObject({
          readOnlyHint: false,
          destructiveHint: false,
          openWorldHint: false,
        });
        expect(tool.description ?? '').toMatch(/confirmed/i);
        expect(tool.description ?? '').toMatch(/agrees/i);
      }
      await show(
        page,
        '3 write tools registered',
        writeTools.map((tool) => `• ${tool.name} — ${tool.title}`).join('\n'),
      );
    });

    await test.step('claim_task previews without claiming, refuses without confirmToken, then claims only when confirmed', async () => {
      const unpreviewed = await connected.callTool({
        name: 'claim_task',
        arguments: { taskId: task.id, confirmed: true },
      });
      expect(unpreviewed.isError).toBe(true);
      expect((await readTask()).state).toBe('open');

      const preview = await connected.callTool({
        name: 'claim_task',
        arguments: { taskId: task.id },
      });
      expect(preview.isError).toBeFalsy();
      expect(preview.structuredContent).toMatchObject({
        status: 'preview',
        chapter: 'Gamma',
        taskId: task.id,
        taskTitle: 'Book workshop room',
        member: 'Carl Example',
      });
      const claimToken = (preview.structuredContent as { confirmToken?: string | null })
        ?.confirmToken;
      expect(claimToken).toBeTruthy();
      expect((await readTask()).state).toBe('open');
      expect((await readTask()).holder).toBeNull();

      const confirmed = await connected.callTool({
        name: 'claim_task',
        arguments: { taskId: task.id, confirmed: true, confirmToken: claimToken ?? undefined },
      });
      expect(confirmed.isError).toBeFalsy();
      expect(confirmed.structuredContent).toMatchObject({
        status: 'done',
        chapter: 'Gamma',
        taskId: task.id,
        taskTitle: 'Book workshop room',
        member: 'Carl Example',
        confirmToken: null,
      });
      expect((await readTask()).state).toBe('in progress');
      expect((await readTask()).holder?.name).toBe('Carl Example');

      await show(
        page,
        'claim_task: preview → confirmed',
        '1. Preview: status = preview (task still open)\n2. Confirmed: status = done (held by Carl Example)',
      );
    });

    await test.step('comment_on_task previews without posting, then posts only when confirmed', async () => {
      const body = 'Room 3B is reserved for Thursday afternoon.';
      const preview = await connected.callTool({
        name: 'comment_on_task',
        arguments: { taskId: task.id, body, confirmed: false },
      });
      expect(preview.isError).toBeFalsy();
      expect(preview.structuredContent).toMatchObject({
        status: 'preview',
        taskId: task.id,
        body,
        commentId: null,
      });
      const commentToken = (preview.structuredContent as { confirmToken?: string | null })
        ?.confirmToken;
      expect(commentToken).toBeTruthy();
      expect((await readActivity()).filter((entry) => entry.kind === 'comment')).toHaveLength(0);

      const confirmed = await connected.callTool({
        name: 'comment_on_task',
        arguments: { taskId: task.id, body, confirmed: true, confirmToken: commentToken ?? undefined },
      });
      expect(confirmed.isError).toBeFalsy();
      expect(confirmed.structuredContent).toMatchObject({
        status: 'done',
        taskId: task.id,
        body,
        confirmToken: null,
      });
      const comments = (await readActivity()).filter((entry) => entry.kind === 'comment');
      expect(comments).toHaveLength(1);
      expect(comments[0]?.body).toBe(body);

      await show(
        page,
        'comment_on_task: preview → confirmed',
        '1. Preview: status = preview (0 comments posted)\n2. Confirmed: status = done (comment posted)',
      );
    });

    await test.step('submit_task previews without submitting, then submits only when confirmed', async () => {
      const note = 'Booked room 3B and uploaded confirmation.';
      const links = ['https://example.com/room-3b-booking'];
      const preview = await connected.callTool({
        name: 'submit_task',
        arguments: { taskId: task.id, note, links },
      });
      expect(preview.isError).toBeFalsy();
      expect(preview.structuredContent).toMatchObject({
        status: 'preview',
        taskId: task.id,
        note,
        links,
        reviewer: 'Greta Example',
      });
      const submitToken = (preview.structuredContent as { confirmToken?: string | null })
        ?.confirmToken;
      expect(submitToken).toBeTruthy();
      expect((await readTask()).state).toBe('in progress');
      expect((await readTask()).submission).toBeNull();

      const confirmed = await connected.callTool({
        name: 'submit_task',
        arguments: {
          taskId: task.id,
          note,
          links,
          confirmed: true,
          confirmToken: submitToken ?? undefined,
        },
      });
      expect(confirmed.isError).toBeFalsy();
      expect(confirmed.structuredContent).toMatchObject({
        status: 'done',
        taskId: task.id,
        note,
        links,
        reviewer: 'Greta Example',
        confirmToken: null,
      });
      const after = await readTask();
      expect(after.state).toBe('in review');
      expect(after.submission?.note).toBe(note);
      expect(after.submission?.links).toEqual(links);

      await show(
        page,
        'submit_task: preview → confirmed',
        '1. Preview: status = preview (still in progress)\n2. Confirmed: status = done (in review for Greta Example)',
      );
    });
  } finally {
    await connected.close();
  }
});

test('AC2: What Claude did appears in the app under my name, marked as done through Claude', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const task = await gamma.task({
    title: 'Prepare lab posters',
    why: 'Posters help new students find the welcome table.',
    done: 'Print-ready PDF uploaded for review.',
    size: 'medium',
    state: 'open',
  });

  await gamma.signInAs('carl');
  const { connected } =
    await test.step('Carl Example connects Claude and acts on the task', async () => {
      const conn = await connectCurrentMember(page, 'Claude (AC2)');
      const claimPreview = await conn.connected.callTool({
        name: 'claim_task',
        arguments: { taskId: task.id },
      });
      const claimToken = (claimPreview.structuredContent as { confirmToken?: string | null })
        ?.confirmToken;
      const claimed = await conn.connected.callTool({
        name: 'claim_task',
        arguments: { taskId: task.id, confirmed: true, confirmToken: claimToken ?? undefined },
      });
      expect(claimed.isError).toBeFalsy();

      const commentPreview = await conn.connected.callTool({
        name: 'comment_on_task',
        arguments: {
          taskId: task.id,
          body: 'Poster draft ready for review.',
        },
      });
      const commentToken = (commentPreview.structuredContent as { confirmToken?: string | null })
        ?.confirmToken;
      const commented = await conn.connected.callTool({
        name: 'comment_on_task',
        arguments: {
          taskId: task.id,
          body: 'Poster draft ready for review.',
          confirmed: true,
          confirmToken: commentToken ?? undefined,
        },
      });
      expect(commented.isError).toBeFalsy();

      const submitPreview = await conn.connected.callTool({
        name: 'submit_task',
        arguments: {
          taskId: task.id,
          note: 'Uploaded final poster PDF.',
          links: ['https://example.com/posters'],
        },
      });
      const submitToken = (submitPreview.structuredContent as { confirmToken?: string | null })
        ?.confirmToken;
      const submitted = await conn.connected.callTool({
        name: 'submit_task',
        arguments: {
          taskId: task.id,
          note: 'Uploaded final poster PDF.',
          links: ['https://example.com/posters'],
          confirmed: true,
          confirmToken: submitToken ?? undefined,
        },
      });
      expect(submitted.isError).toBeFalsy();
      return conn;
    });

  // One direct comment from the app so we prove non-Claude entries stay unmarked.
  await gamma.send(
    'POST',
    `${gamma.at}/tasks/${task.id}/comments`,
    { body: 'Added print deadline note.' },
    201,
  );

  try {
    await test.step('Carl opens the task and sees the submission marked as done through Claude', async () => {
      await page.goto(`/${gamma.slug}/task/${task.id}`);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Prepare lab posters' }),
      ).toBeVisible();
      const submissionMark = page.getByText('Submitted through Claude');
      await submissionMark.scrollIntoViewIfNeeded();
      await expect(closeUp(submissionMark)).toBeVisible();
      await expectNoAccessibilityViolations(page);
      expect(await misfits(page)).toEqual([]);
    });

    await test.step('Activity shows Carl’s claim, comment and submission through Claude, while app comments stay unmarked', async () => {
      const list = page.getByRole('list', { name: 'Activity' });
      const claimRow = list.getByRole('listitem').filter({ hasText: 'claimed this task.' });
      await claimRow.scrollIntoViewIfNeeded();
      await expect(closeUp(claimRow.locator('p').first())).toContainText(
        'Carl Example claimed this task. · through Claude',
      );

      const claudeComment = list
        .getByRole('listitem')
        .filter({ hasText: 'Poster draft ready for review.' });
      await expect(claudeComment.locator('p').first()).toContainText(
        'Carl Example · through Claude',
      );

      const submitRow = list.getByRole('listitem').filter({ hasText: 'sent it for review.' });
      await expect(submitRow.locator('p').first()).toContainText(
        'Carl Example sent it for review. · through Claude',
      );

      const directComment = list
        .getByRole('listitem')
        .filter({ hasText: 'Added print deadline note.' });
      await expect(directComment.locator('p').first()).toHaveText('Carl Example');
      await expect(directComment).not.toContainText('through Claude');
    });

    await test.step('Claude’s comment row shows Carl’s name marked through Claude', async () => {
      const list = page.getByRole('list', { name: 'Activity' });
      const claudeComment = list
        .getByRole('listitem')
        .filter({ hasText: 'Poster draft ready for review.' });
      await claudeComment.scrollIntoViewIfNeeded();
      await expect(closeUp(claudeComment.locator('p').first())).toContainText(
        'Carl Example · through Claude',
      );
      await hold(page);
    });
  } finally {
    await connected.close();
  }
});

test(
  'AC3: I can disconnect Claude in my settings, and it stops working at once',
  { tag: '@phone' },
  async ({ page, request }) => {
    const gamma = await gammaWith(page, { carl: 'member' });
    await gamma.signInAs('carl');

    const { client, connected } =
      await test.step('Carl connects Claude and uses it once', async () => {
        const conn = await connectCurrentMember(page, 'Claude (AC3)');
        const answer = await conn.connected.callTool({ name: 'who_am_i', arguments: {} });
        expect(answer.isError).toBeFalsy();
        expect(answer.structuredContent).toEqual({ name: 'Carl Example', chapter: 'Gamma' });
        return conn;
      });

    const token = client.accessToken();
    expect(token).toBeTruthy();

    try {
      await test.step('Carl opens his settings and sees Claude connected with its last-worked time', async () => {
        await page.goto(`/${gamma.slug}/profile`);
        const heading = page.getByRole('heading', { level: 2, name: 'Claude' });
        await heading.scrollIntoViewIfNeeded();
        await expect(heading).toBeVisible();
        const status = page.getByRole('group', { name: 'Claude connection status' });
        await expect(closeUp(status)).toContainText('Connected.');
        await expect(status).toContainText(/Last worked /);
        await expect(page.getByRole('button', { name: 'Disconnect Claude' })).toBeVisible();
        await expectNoAccessibilityViolations(page);
        expect(await misfits(page)).toEqual([]);
      });

      await test.step('Carl disconnects Claude and confirms in the sheet', async () => {
        await page.getByRole('button', { name: 'Disconnect Claude' }).click();
        const dialog = page.getByRole('dialog', { name: 'Disconnect Claude?' });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
        await dialog.getByRole('button', { name: 'Disconnect' }).click();

        const status = page.getByRole('group', { name: 'Claude connection status' });
        await expect(closeUp(status)).toContainText('Not connected.');
        await expect(page.getByRole('button', { name: 'Disconnect Claude' })).toHaveCount(0);
        await expect(page.getByRole('heading', { level: 2, name: 'Claude' })).toBeFocused();
        await expectNoAccessibilityViolations(page);
        expect(await misfits(page)).toEqual([]);
      });

      await test.step('Claude stops working at once for both the existing token and renewal', async () => {
        const direct = await request.post(connector, {
          headers: {
            Accept: 'application/json, text/event-stream',
            Authorization: `Bearer ${token ?? ''}`,
          },
          data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'who_am_i' } },
        });
        expect(direct.status()).toBe(401);

        await expect(
          connected.callTool({ name: 'who_am_i', arguments: {} }),
        ).rejects.toBeInstanceOf(UnauthorizedError);
        await expect(
          connected.callTool({ name: 'list_my_tasks', arguments: {} }),
        ).rejects.toBeInstanceOf(UnauthorizedError);

        await openEvidencePage(page, 'Claude refused immediately after Carl disconnected');
        await show(
          page,
          'After Disconnect Claude in settings',
          `POST ${connector} → 401 Unauthorized\nwho_am_i & list_my_tasks → UnauthorizedError`,
        );
      });
    } finally {
      await connected.close().catch(() => undefined);
    }
  },
);
