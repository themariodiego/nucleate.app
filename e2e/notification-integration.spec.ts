import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, names, ownPage } from './support/gamma';
import { holdMemberResponse } from './support/member-tab';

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
      new RegExp(
        '^/' + gamma.slug + '/people/' + member.id + '#notice=.+&recipient=' + member.id + '$',
      ),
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

for (const [from, storage] of [
  ['home', 'available'],
  ['notifications', 'available'],
  ['notifications', 'cleared'],
  ['notifications', 'legacy'],
  ['notifications', 'unavailable'],
] as const) {
  for (const change of ['a new comment arrives', 'the last cheer is withdrawn']) {
    test(`Reload and Forward preserve the record opened from ${from} when ${change} with ${storage} storage @phone`, async ({
      page,
      browser,
    }) => {
      const gamma = await gammaWith(page, { nora: 'member' });
      const actor = await browser.newContext({ storageState: await page.context().storageState() });
      if (storage === 'unavailable') {
        await page.addInitScript(() => {
          Object.defineProperty(window, 'sessionStorage', {
            get() {
              throw new DOMException('Storage unavailable', 'SecurityError');
            },
          });
        });
      }
      try {
        const home = '/' + gamma.slug + '/home';
        const other = await actor.newPage();
        await other.goto(home);
        const feedRow = other.getByRole('listitem').filter({ hasText: 'Nora Example joined' });
        const cheer = feedRow.getByRole('button', { name: /Cheer/ });
        const toggle = async () => {
          const saved = other.waitForResponse((r) => r.url().endsWith('/cheer') && r.ok());
          await cheer.click();
          await saved;
        };
        await toggle();
        await gamma.signInAs('nora');
        await page.goto('/' + gamma.slug + '/' + from);
        const group = page.getByRole('link', { name: /cheer.*on.*Nora Example/ });
        const profile = page.getByRole('heading', { name: names.nora, exact: true });
        const bell = page.getByRole('banner').getByRole('link', { name: /^Notifications/ });
        let reads = 0;
        page.on('request', (r) => {
          if (r.url().endsWith('/read')) reads++;
        });
        await group.press('Enter');
        await expect(profile).toBeVisible();
        await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
        expect.soft(reads).toBe(1);

        const updated = change === 'a new comment arrives';
        if (updated) {
          await feedRow.getByRole('button', { name: /Comments/ }).click();
          await feedRow.getByRole('textbox', { name: 'Add a comment' }).fill('Welcome aboard.');
          await feedRow.getByRole('button', { name: 'Post comment' }).click();
          await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
        } else {
          await toggle();
        }
        if (storage === 'legacy') {
          await page.evaluate(() => {
            // An existing bell entry from before the resolved subject was saved in history.
            const previous = { ...(history.state as Record<string, unknown>) };
            delete previous.notificationTarget;
            history.replaceState(previous, '');
          });
        }
        await page.goBack();
        await expect(page).toHaveURL('/' + gamma.slug + '/' + from);
        if (updated) await expect(group).toContainText('1 cheer and 1 comment');
        else await expect(group).toHaveCount(0);
        if (storage === 'cleared' || storage === 'legacy')
          await page.evaluate(() => {
            sessionStorage.clear();
          });
        await page.goForward();
        await expect(profile).toBeVisible();
        await expect(bell).toHaveAccessibleName(`Notifications, ${updated ? 1 : 0} unread`);
        expect(reads).toBe(1);
        if (from === 'notifications') {
          const member = await holdMemberResponse(
            page,
            gamma.at + '/notifications/preferences',
            'GET',
          );
          const person = await holdMemberResponse(
            page,
            '/api/c' + new URL(page.url()).pathname,
            'GET',
          );
          try {
            await page.reload();
            expect(await member.held).toBe(200);
            await expect(profile).toHaveCount(0);
            member.release();
            expect(await person.held).toBe(200);
            await expect(profile).toHaveCount(0);
          } finally {
            await member.remove();
            await person.remove();
          }
        } else await page.reload();
        await expect(profile).toBeVisible();
        await expect(bell).toHaveAccessibleName(`Notifications, ${updated ? 1 : 0} unread`);
        expect(reads).toBe(1);

        if (updated) {
          await page.getByRole('button', { name: 'More', exact: true }).click();
          await expect(page.getByRole('dialog', { name: 'More' })).toBeVisible();
          await page.reload();
          await page
            .getByRole('dialog', { name: 'More' })
            .getByRole('button', { name: 'Close' })
            .click();
          await expect(profile).toBeVisible();
          await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
          expect(reads).toBe(1);
          await page.goBack();
          await group.press('Enter');
          await expect(profile).toBeVisible();
          await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
          expect(reads).toBe(2);
        }
      } finally {
        await actor.close();
      }
    });
  }
}
