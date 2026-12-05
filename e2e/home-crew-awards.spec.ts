import { meSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

test('Home verifies its member before restoring the crew award and its feed row @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  await chapter.send('PUT', chapter.url, {
    kind: 'wrap',
    expectedMember: member.id,
    attended: 8,
    worked: 'The room was ready.',
    change: 'Allow more time.',
  });
  await chapter.signInAs('carl');
  await page.goto('/' + chapter.slug + '/home');
  const award = page.getByRole('listitem').filter({ hasText: '15 XP for crewing' });
  const news = page
    .getByRole('list', { name: 'Feed' })
    .getByRole('link', { name: 'Chapter workshop' });
  const visible = async () => {
    await expect(award).toContainText('Chapter workshop');
    await expect(news).toBeVisible();
  };
  const covered = async () => {
    await expect(award).toHaveCount(0);
    await expect(news).toHaveCount(0);
  };
  await visible();
  await returnToMemberTab(page, { url: chapter.at + '/feed', covered, afterRelease: visible });
  await returnToMemberTab(page, {
    url: chapter.at + '/feed',
    covered,
    switchAccount: () => chapter.signInAs('greta'),
    afterRelease: async () => {
      await expect(page.getByRole('link', { name: 'Reload page' }).first()).toBeVisible();
      await covered();
    },
  });
});

test('wrap-up cheers and comment drafts stay with the member who opened Home @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  const owner = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json()).member;
  await chapter.send('PUT', chapter.url, {
    kind: 'wrap',
    expectedMember: owner.id,
    attended: 7,
    worked: 'Clear signs.',
    change: 'Allow more time.',
  });
  await chapter.signInAs('carl');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  await page.goto('/' + chapter.slug + '/home');
  const row = page.getByRole('listitem').filter({ hasText: 'Nora Example wrapped up' });
  const [cheer] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/cheer')),
    row.getByRole('button', { name: /Cheer/ }).press('Enter'),
  ]);
  expect(cheer.status()).toBe(200);
  expect(await cheer.request().headerValue('X-Expected-Member')).toBe(member.id);
  await row.getByRole('button', { name: /Comments/ }).press('Enter');
  const field = row.getByRole('textbox', { name: 'Add a comment' });
  await field.fill('Plan another door host.');
  const comments = '**/feed/*/comments';
  await page.route(comments, (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 412 }) : route.fallback(),
  );
  const [refusal] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/comments') && r.request().method() === 'PUT'),
    row.getByRole('button', { name: 'Post comment' }).press('Enter'),
  ]);
  expect(await refusal.request().headerValue('X-Expected-Member')).toBe(member.id);
  const covered = () => expect(field).toHaveCount(0);
  await covered();
  await page.unroute(comments);
  await returnToMemberTab(page, {
    url: chapter.at + '/feed',
    covered,
    switchAccount: () => chapter.signInAs('greta'),
    afterRelease: covered,
  });
  await returnToMemberTab(page, {
    url: chapter.at + '/feed',
    covered,
    switchAccount: () => chapter.signInAs('carl'),
    afterRelease: () => expect(field).toHaveValue('Plan another door host.'),
  });
  await row.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(row.getByText('Plan another door host.', { exact: true })).toBeVisible();
});

test('a later Home refresh retires the earlier feed reply @phone', async ({ page }) => {
  const chapter = await wrapWorkshop(page, 'ended');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  await chapter.send('PUT', chapter.url, {
    kind: 'wrap',
    expectedMember: member.id,
    attended: 9,
    worked: 'Good signs.',
    change: 'More chairs.',
  });
  const sockets = new Set<import('@playwright/test').WebSocketRoute>();
  await page.routeWebSocket('**/live?notifications=1', (socket) => {
    sockets.add(socket);
    socket.connectToServer();
  });
  await page.goto('/' + chapter.slug + '/home');
  const news = page
    .getByRole('list', { name: 'Feed' })
    .getByRole('link', { name: 'Chapter workshop' });
  await expect(news).toBeVisible();
  const notify = () => {
    for (const socket of sockets) socket.send('event-progress.changed');
  };
  const url = chapter.at + '/feed';
  const earlier = await holdMemberResponse(page, url, 'GET', { status: 412 });
  try {
    notify();
    await earlier.held;
    earlier.letNewThrough();
    const latest = page.waitForResponse((r) => new URL(r.url()).pathname === url && r.ok());
    notify();
    const answer = await latest;
    expect(await answer.request().headerValue('X-Expected-Member')).toBe(member.id);
    await answer.finished();
    earlier.release();
    await earlier.delivered;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(news).toBeVisible();
  } finally {
    await earlier.remove();
  }
});
