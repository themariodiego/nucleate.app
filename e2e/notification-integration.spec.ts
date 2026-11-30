import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, names, ownPage } from './support/gamma';

test('Grouped feedback and task notices share the live bell, read state and Home history @phone', async ({
  page,
  browser,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const actor = await browser.newContext({ storageState: await page.context().storageState() });
  try {
    const task = await gamma.task({
      title: 'Prepare the demo welcome',
      state: 'open',
      why: 'Welcome everyone.',
      done: 'The welcome is ready.',
    });
    await gamma.signInAs('nora');
    const { member } = (await (await gamma.send('GET', gamma.at + '/me')).json()) as {
      member: { id: string };
    };
    const item = 'member-' + member.id;
    const write = async (suffix: string, data: unknown) => {
      const answer = await actor.request.put(gamma.at + '/feed/' + item + suffix, {
        headers: ownPage(),
        data,
      });
      expect(answer.ok()).toBe(true);
    };
    const mention = await actor.request.post(gamma.at + '/tasks/' + task.id + '/comments', {
      headers: ownPage(),
      data: { body: 'Thanks @[' + member.id + ']' },
    });
    expect(mention.status()).toBe(201);
    await gamma.send('PUT', gamma.at + '/feed/' + item + '/cheer', { on: true });
    await page.goto('/' + gamma.slug + '/home');
    const bell = page.getByRole('banner').getByRole('link', { name: /^Notifications/ });
    const history = page.getByRole('list', { name: 'Notifications' });
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    await expect(history.getByRole('listitem')).toHaveCount(1);
    await write('/cheer', { on: true });
    await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
    const group = history.getByRole('listitem').filter({ hasText: names.nora });
    await expect(group).toContainText('1 cheer on');
    const comment = { id: crypto.randomUUID(), body: 'The welcome reads clearly.' };
    await write('/comments', comment);
    await expect(group).toContainText('1 cheer and 1 comment on');
    await expect(history.getByRole('listitem')).toHaveCount(2);
    await bell.click();
    const unread = page.getByRole('list', { name: 'Unread' });
    await expect(unread.getByRole('listitem')).toHaveCount(2);
    await unread.getByRole('link', { name: /1 cheer and 1 comment on/ }).press('Enter');
    await expect(page).toHaveURL(new RegExp('/people/' + member.id + '$'));
    await expect(page.getByRole('heading', { name: names.nora, exact: true })).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    await page.reload();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    await page.goto('/' + gamma.slug + '/home');
    await expect(group).toContainText('1 cheer and 1 comment on');
    await write('/comments', comment);
    await write('/cheer', { on: false });
    await expect(group).toContainText('1 comment on');
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    await write('/cheer', { on: true });
    await expect(group).toContainText('1 cheer and 1 comment on');
    await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
    // Home retains the native subject link while opening it performs the same read operation.
    await expect(group.getByRole('link')).toHaveAttribute(
      'href',
      '/' + gamma.slug + '/people/' + member.id,
    );
    await group.getByRole('link').press('Enter');
    await expect(page.getByRole('heading', { name: names.nora, exact: true })).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    await bell.click();
    await expect(unread.getByRole('listitem')).toHaveCount(1);
    await unread.getByRole('link', { name: new RegExp(task.title) }).press('Enter');
    await expect(page.getByRole('heading', { name: task.title, exact: true })).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
  } finally {
    await actor.close();
  }
});
