import { meSchema } from '@nucleate/shared';
import { expect, type APIRequestContext, type Page, type WebSocketRoute } from '@playwright/test';
import { gammaWith, ownPage } from './gamma';

export async function inbox(page: Page, role: 'member' | 'coordinator' = 'member') {
  const chapter = await gammaWith(page, { nora: role });
  const lead = await page.context().storageState();
  await chapter.signInAs('nora');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  await chapter.signInAs('greta');
  for (const title of ['Prepare the welcome table', 'Set up the seats']) {
    const task = await chapter.task({
      title,
      state: 'open',
      why: 'Welcome the team.',
      done: 'Ready for visitors.',
    });
    await chapter.send(
      'POST',
      chapter.at + '/tasks/' + task.id + '/comments',
      { body: 'Thanks @[' + member.id + ']' },
      201,
    );
  }
  await chapter.signInAs('nora');
  const url = '/' + chapter.slug + '/notifications';
  await page.goto(url);
  const list = page.getByRole('list', { name: 'Unread' });
  await expect(list.getByRole('link')).toHaveCount(2);
  return { chapter, url, list, member, lead };
}

export const denials = { 'signed out': 401, removed: 404, replaced: 412 } as const;
type Denial = keyof typeof denials;
type Inbox = Awaited<ReturnType<typeof inbox>>;

/** Exercise the HTTP refusal itself when a tab will miss the independent live removal. Other
 * messages still reach the tab and can start reads before the connection is lost. */
export async function inboxForRefusal(page: Page, denial: Denial) {
  const sockets: WebSocketRoute[] = [];
  if (denial === 'removed') {
    await page.routeWebSocket('**/live*', (socket) => {
      sockets.push(socket);
      socket.connectToServer();
    });
  }
  return {
    ...(await inbox(page)),
    disconnect: async () => {
      await Promise.all(sockets.map((socket) => socket.close({ code: 1000 })));
    },
  };
}

export async function endAccess(
  page: Page,
  actor: APIRequestContext,
  visit: Inbox & { disconnect?: () => Promise<void> },
  denial: Denial,
) {
  if (denial === 'signed out')
    expect((await page.request.delete('/api/session', { headers: ownPage() })).status()).toBe(204);
  if (denial === 'removed') {
    await visit.disconnect?.();
    expect(
      (
        await actor.patch(visit.chapter.at + '/people/' + visit.member.id, {
          headers: ownPage(),
          data: { status: 'removed' },
        })
      ).status(),
    ).toBe(200);
  }
}

// A comment from the lead triggers the actual live notice and count reads.
export async function mention(actor: APIRequestContext, visit: Inbox, taskId: string) {
  expect(
    (
      await actor.post(visit.chapter.at + '/tasks/' + taskId + '/comments', {
        headers: ownPage(),
        data: { body: 'Another mention @[' + visit.member.id + ']' },
      })
    ).status(),
  ).toBe(201);
}
