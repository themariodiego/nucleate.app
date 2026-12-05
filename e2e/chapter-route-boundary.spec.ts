import { liveEvents, pendingInvitationsSchema } from '@nucleate/shared';
import { expect, type WebSocketRoute } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, names } from './support/gamma';
import { changeInOtherTab, holdMemberResponse } from './support/member-tab';
import { fillProposal } from './support/proposals';
import { wrapWorkshop } from './support/wrap-workshop';

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
});

for (const screen of ['Home', 'proposal'] as const) {
  test(`the chapter withdraws the previous member’s ${screen} when the bell learns first @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    await page.routeWebSocket('**/live*', () => undefined);
    await page.goto(screen === 'Home' ? '/alpha/home' : '/alpha/events/proposals');
    if (screen === 'proposal') await page.getByRole('link', { name: 'Open lab afternoon' }).click();
    const privateText =
      screen === 'Home' ? /^You are signed in as / : 'How many tables will you need?';
    const exposed = page.getByRole('main').getByText(privateText).first();
    const action = page
      .getByRole('main')
      .getByRole('link', { name: screen === 'Home' ? 'Claim a first task' : 'Your proposals' });
    await expect(exposed).toBeVisible();
    await action.focus();
    const check = await holdMemberResponse(page, '/api/c/alpha/me', 'GET', { beforeCommit: true });
    try {
      if (screen === 'Home') {
        const other = await page.context().newPage();
        await changeInOtherTab(other, { name: 'Asta Example', chapter: 'alpha' });
        await other.close();
        await page.bringToFront();
      } else await as('alpha.lead');
      await page.evaluate(() => window.dispatchEvent(new Event('notification-read')));
      await check.held;
      await expect(exposed).toHaveCount(0);
      await expect(action).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
      check.release();
      await check.delivered;
      await expect(page.getByText('Your first steps', { exact: true })).toHaveCount(0);
      await expect(exposed).toHaveCount(0);
      await expect(page.getByRole('main').getByText('Reload page', { exact: true })).toBeVisible();
    } finally {
      await check.remove();
    }
  });
}

test('a temporary chapter recheck preserves the proposal draft, selection and route for retry @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await page.routeWebSocket('**/live*', () => undefined);
  await fillProposal(page);
  const field = page.getByLabel('Goal', { exact: true });
  await field.focus();
  await field.evaluate((el: HTMLTextAreaElement) => {
    el.setSelectionRange(5, 8, 'backward');
  });
  const path = page.url();
  const check = await holdMemberResponse(page, '/api/c/alpha/me', 'GET', {
    refuseBeforeCommit: 503,
  });
  try {
    await page.route(
      '/api/c/alpha/notifications/count',
      (route) => route.fulfill({ status: 412 }),
      { times: 1 },
    );
    await page.evaluate(() => window.dispatchEvent(new Event('notification-read')));
    await check.held;
    await expect(field).toHaveCount(0);
    check.release();
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeFocused();
    await retry.press('Enter');
    await expect(field).toBeFocused();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('banner').getByRole('link')).toHaveAccessibleName(/unread/);
    await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
    await page.keyboard.type('other');
    await expect(field).toHaveValue('Help other volunteers learn.');
  } finally {
    await check.remove();
  }
});

for (const screen of ['event', 'crew'] as const) {
  for (const method of ['read', 'write'] as const) {
    test(`a current ${screen} ${method} withdraws the chapter before a bell update @phone`, async ({
      page,
    }) => {
      const chapter = await wrapWorkshop(page, 'day');
      const signup = screen === 'event' && method === 'write';
      if (signup) await chapter.fixture('?phase=later');
      const sockets: WebSocketRoute[] = [];
      await page.routeWebSocket('**/live*', (socket) => {
        sockets.push(socket);
      });
      await page.goto(chapter.event + (screen === 'crew' ? '/crew' : ''));
      const roster =
        screen === 'crew'
          ? page.getByRole('checkbox', { name: names.greta })
          : page.getByRole('list', { name: signup ? 'Who’s coming' : 'Who signed up' });
      await expect(roster).toBeVisible();
      const more = page.getByRole('button', { name: 'More' });
      await expect(more).toBeVisible();
      const action =
        screen === 'crew'
          ? roster
          : page.getByRole(method === 'write' ? 'button' : 'link', {
              name: method === 'write' ? /Cancel signup|Leave waiting list/ : 'Event crew',
            });
      await action.focus();
      await chapter.signInAs('carl');
      if (method === 'read') {
        for (const socket of sockets) socket.send(liveEvents.events);
      } else await action.press(screen === 'crew' ? 'Space' : 'Enter');
      await expect(roster).toHaveCount(0);
      await expect(more).toHaveCount(0);
      const recover = page.getByRole('main').getByRole(screen === 'crew' ? 'link' : 'button', {
        name: screen === 'crew' ? 'Reopen event' : 'Reload page',
      });
      if (screen === 'crew' && method === 'write') {
        await expect(page.getByRole('alert')).toBeFocused();
        await page.keyboard.press('Tab');
      }
      await expect(recover).toBeFocused();
      await expect(recover).toBeInViewport();
    });
  }
}

for (const count of [1, 3]) {
  test(`a vanished resend in a list of ${count} restores the verified list keyboard @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page);
    const url = chapter.at + '/invitations';
    const people = Array.from({ length: count }, (_, i) => ({
      email: String(i) + '.' + chapter.slug + '@nucleate.test',
      role: 'member',
    }));
    await chapter.send('POST', url, { people }, 201);
    const { invitations } = pendingInvitationsSchema.parse(
      await (await chapter.send('GET', url)).json(),
    );
    await page.goto('/' + chapter.slug + '/invitations');
    const buttons = page.getByRole('button', { name: /^Send again to / });
    const index = count === 1 ? 0 : 1;
    const row = invitations[index];
    if (!row) throw new Error('Missing demo invitation');
    const action = buttons.nth(index);
    await action.focus();
    const neighbour = invitations[index + 1];
    const next = !neighbour
      ? page.getByRole('heading', { name: 'Pending invitations' })
      : page.getByRole('button', { name: 'Send again to ' + neighbour.email });
    await chapter.send('DELETE', url + '/' + row.id, undefined, 204);
    await action.press('Enter');
    await expect(page.getByText(row.email, { exact: true })).toHaveCount(0);
    await expect(next).toBeFocused();
    await expect(next).toBeInViewport();
  });
}

test('an outstanding Home checklist action belongs to the member who pressed it @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { nora: 'member' });
  const id = crypto.randomUUID();
  const title = 'Meet the demo welcome team';
  await chapter.send('PATCH', chapter.at + '/onboarding/manage', { kind: 'add', id, title });
  await page.routeWebSocket('**/live*', () => undefined);
  const steps = page.waitForResponse(
    (r) => new URL(r.url()).pathname === chapter.at + '/onboarding',
  );
  await page.goto('/' + chapter.slug + '/home');
  const member = (await steps).request().headers()['x-expected-member'];
  expect(member).toBeTruthy();
  const action = page.getByRole('listitem').filter({ hasText: title }).getByRole('button');
  await expect(action).toBeVisible();
  await chapter.signInAs('nora');
  expect(
    (
      await page.request.get(chapter.at + '/onboarding', {
        headers: { 'X-Expected-Member': member ?? '' },
      })
    ).status(),
  ).toBe(412);
  const reply = page.waitForResponse((r) => r.url().endsWith('/steps/' + id + '/done'));
  await action.press('Enter');
  expect((await reply).status()).toBe(412);
  await expect(page.getByRole('main').getByRole('link', { name: 'Reload page' })).toBeFocused();
  await page.reload();
  await expect(action).toBeVisible();
});
