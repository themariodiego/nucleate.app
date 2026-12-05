import { liveEvents, meSchema, pendingInvitationsSchema } from '@nucleate/shared';
import { expect, type WebSocketRoute } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, names } from './support/gamma';
import { holdMemberResponse } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

for (const screen of ['crew', 'event'] as const) {
  test(`the current bell denial covers the owner's ${screen} until its bound read succeeds @phone`, async ({
    page,
  }) => {
    const chapter = await wrapWorkshop(page, 'day');
    // Keep the socket quiet: the bell receives the first authoritative answer.
    await page.routeWebSocket('**/live*', () => undefined);
    await page.goto(chapter.event + (screen === 'crew' ? '/crew' : ''));
    const roster =
      screen === 'crew'
        ? page.getByRole('checkbox', { name: names.greta })
        : page.getByRole('list', { name: 'Who signed up' });
    const budget = page.getByRole('button', { name: 'Add budget line' });
    const more = page.getByRole('button', { name: 'More' });
    const bell = page.getByRole('banner').getByRole('link');
    await expect(bell).toHaveAccessibleName(/unread/);
    await expect(roster).toBeVisible();
    if (screen === 'crew') await expect(budget).toBeVisible();
    const count = chapter.at + '/notifications/count';
    const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('notification-read')));
    const late = await holdMemberResponse(page, count, 'GET', { refuseBeforeCommit: 412 });
    try {
      await refresh();
      await late.held;
      late.letNewThrough();
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await expect(roster).toHaveCount(0);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(roster).toBeVisible();
      await expect(bell).toHaveAccessibleName(/unread/);
      late.release();
      await late.delivered;
      await expect(roster).toBeVisible();
      await expect(more).toBeVisible();
    } finally {
      await late.remove();
    }

    await page.route(count, (route) => route.abort());
    await refresh();
    await expect(bell).toHaveAccessibleName('Notifications');
    await expect(roster).toBeVisible();
    await expect(more).toBeVisible();
    await page.unroute(count);
    await refresh();
    await expect(bell).toHaveAccessibleName(/unread/);
    const url = screen === 'crew' ? chapter.url : chapter.at + '/events/sample-workshop';
    const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
    const access = async (active: boolean) => {
      if (screen === 'crew') {
        await chapter.signInAs('greta');
        await chapter.send('PATCH', chapter.at + '/people/' + member.id, {
          status: active ? 'active' : 'paused',
        });
      }
      await chapter.signInAs(active || screen === 'crew' ? 'nora' : 'carl');
    };
    const status = screen === 'crew' ? 404 : 412;
    const bound = await holdMemberResponse(page, url, 'GET', { beforeCommit: true });
    try {
      await access(false);
      const refused = page.waitForResponse(
        (response) => new URL(response.url()).pathname === count && response.status() === status,
      );
      await refresh();
      expect((await refused).request().headers()['x-expected-member']).toBe(member.id);
      await expect(roster).toHaveCount(0);
      await expect(budget).toHaveCount(0);
      await expect(more).toHaveCount(0);
      await bound.held;
      const checked = page.waitForResponse(
        (response) => new URL(response.url()).pathname === url && !response.ok(),
      );
      bound.release();
      expect((await checked).request().headers()['x-expected-member']).toBe(member.id);
      await bound.delivered;
      await expect(roster).toHaveCount(0);
      await access(true);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(roster).toBeVisible();
      if (screen === 'crew') await expect(budget).toBeVisible();
      await expect(more).toBeVisible();
    } finally {
      await bound.remove();
    }
  });
}

test('the bell keeps the keyboard after the same member passes a chapter recheck @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket('**/live*', (socket) => {
    sockets.push(socket);
  });
  await page.goto('/' + chapter.slug + '/profile');
  const bell = page.getByRole('banner').getByRole('link');
  await expect(bell).toHaveAccessibleName(/unread/);
  await bell.focus();
  const read = await holdMemberResponse(page, chapter.at + '/me', 'GET', { beforeCommit: true });
  try {
    expect(sockets.length).toBeGreaterThan(0);
    for (const socket of sockets) socket.send(liveEvents.membershipEnded);
    await read.held;
    await expect(bell).toHaveAccessibleName('Notifications');
    await expect(bell).toBeFocused();
    read.release();
    await expect(bell).toHaveAccessibleName(/unread/);
    await expect(bell).toBeFocused();
  } finally {
    await read.remove();
  }
});

test('a missing resend checks the lead immediately and reconciles a later cancellation @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  const url = chapter.at + '/invitations';
  const emails = ['opened', 'cancelled'].map(
    (name) => name + '.' + chapter.slug + '@nucleate.test',
  );
  await chapter.send(
    'POST',
    url,
    { people: emails.map((email) => ({ email, role: 'member' })) },
    201,
  );
  const { invitations } = pendingInvitationsSchema.parse(
    await (await chapter.send('GET', url)).json(),
  );
  const [opened, cancelled] = invitations;
  if (!opened || !cancelled) throw new Error('Missing demo invitations');
  await page.goto('/' + chapter.slug + '/invitations');
  const cancel = page.getByRole('button', { name: 'Cancel the invitation to ' + cancelled.email });
  const resend = page.getByRole('button', { name: 'Send again to ' + opened.email });
  await expect(resend).toBeVisible();
  await chapter.send('DELETE', url + '/' + opened.id, undefined, 204);
  const write = await holdMemberResponse(page, url + '/' + cancelled.id, 'DELETE', {
    beforeCommit: true,
  });
  const read = await holdMemberResponse(page, url, 'GET');
  try {
    await cancel.press('Enter');
    await write.held;
    await resend.press('Enter');
    expect(await read.held).toBe(200);
    await expect(page.getByLabel('Email addresses')).toHaveCount(0);
    read.release();
    await expect(page.getByLabel('Email addresses')).toBeVisible();
    await expect(resend).toHaveCount(0);
    write.release();
    await write.delivered;
    await expect(page.getByText(cancelled.email, { exact: true })).toHaveCount(0);
  } finally {
    await write.remove();
    await read.remove();
  }
});

test('a background feed recheck preserves the reader’s focused retry action @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  const url = chapter.at + '/feed';
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket('**/live*', (socket) => {
    sockets.push(socket);
  });
  await page.route(url, (route) => route.fulfill({ status: 503 }));
  await page.goto('/' + chapter.slug + '/home#feed');
  const feed = page.getByRole('heading', { name: 'Feed', exact: true });
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await feed.focus();
  await page.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  const check = await holdMemberResponse(page, url, 'GET', { refuseBeforeCommit: 503 });
  try {
    for (const socket of sockets) socket.send(liveEvents.eventProgress);
    await check.held;
    await expect(retry).toBeFocused();
    check.release();
    await check.delivered;
    await expect(retry).toBeFocused();
  } finally {
    await check.remove();
  }
  await page.unroute(url);
  const fresh = page.waitForResponse(
    (response) => new URL(response.url()).pathname === url && response.ok(),
  );
  await retry.press('Enter');
  await fresh;
  await expect(retry).toHaveCount(0);
  await expect(feed).toBeFocused();
});
