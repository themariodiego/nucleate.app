import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { expectFocusThenTab, holdAnswers } from './support/keyboard';

test('Email preferences keep the keyboard through a save, rollback and retry @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.goto('/' + gamma.slug + '/notifications');
  const group = page.getByRole('group', { name: 'Email preferences' });
  const mention = group.getByRole('checkbox', { name: 'Mentions' });
  const review = group.getByRole('checkbox', { name: 'Review results' });
  const digest = group.getByRole('checkbox', { name: 'Weekly digest' });
  await expect(mention).toBeChecked();
  await mention.focus();
  // Space is a native checkbox activation. The next Tab must work both while the answer
  // is held and after it arrives, even when the member has deliberately moved on.
  for (const move of [false, true]) {
    for (const success of [true, false, true]) {
      const gate = await holdAnswers(page, '**/notifications/preferences');
      const before = await mention.isChecked();
      await page.keyboard.press('Space');
      await gate.requested;
      await expect(group).toHaveAttribute('aria-busy', 'true');
      await expect(mention).toBeChecked({ checked: !before });
      await expectFocusThenTab(mention, review);
      await page.keyboard.press('Space');
      await expect(review).toBeChecked();
      if (!move) await page.keyboard.press('Shift+Tab');
      gate.answer(success);
      await expect(group).not.toHaveAttribute('aria-busy', 'true');
      await expect(mention).toBeChecked({ checked: success ? !before : before });
      if (!success) await expect(group.getByRole('alert')).toBeVisible();
      if (move) {
        await expectFocusThenTab(review, digest);
        await page.keyboard.press('Shift+Tab');
      } else {
        await expectFocusThenTab(mention, review);
      }
      await page.keyboard.press('Shift+Tab');
      await expect(mention).toBeFocused();
    }
  }
  await expect(group.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(mention).toBeChecked();
});

test('A lost preference acknowledgement shows the setting the chapter actually saved', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.goto('/' + gamma.slug + '/notifications');
  const setting = page.getByRole('checkbox', { name: 'Mentions' });
  await expect(setting).toBeChecked();
  await page.route('**/notifications/preferences', async (route) => {
    if (route.request().method() === 'PUT') {
      const committed = await route.fetch();
      expect(committed.ok()).toBe(true);
      await route.abort();
    } else await route.continue();
  });
  await setting.press('Space');
  await expect(setting).toBeEnabled();
  await expect(setting).not.toBeChecked();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expectFocusThenTab(setting, page.getByRole('checkbox', { name: 'Review results' }));
  await page.reload();
  await expect(setting).not.toBeChecked();
});

test('Phone wordmark keeps its clear space beside the bell and the unread link fills its row', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const { member } = (await (await gamma.send('GET', gamma.at + '/me')).json()) as {
    member: { id: string };
  };
  await gamma.signInAs('greta');
  const task = await gamma.task({
    title: 'Prepare the demo welcome',
    state: 'open',
    why: 'Welcome everyone.',
    done: 'A welcome is ready.',
  });
  await gamma.send(
    'POST',
    gamma.at + '/tasks/' + task.id + '/comments',
    { body: 'Thanks @[' + member.id + ']' },
    201,
  );
  await gamma.signInAs('nora');
  await page.goto('/' + gamma.slug + '/notifications');
  const bell = page.getByRole('banner').getByRole('link', { name: 'Notifications, 1 unread' });
  const row = page.getByRole('list', { name: 'Unread' }).getByRole('listitem');
  const link = row.getByRole('link', { name: new RegExp(task.title) });
  for (const width of [360, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(link).toBeVisible();
    const target = await link.boundingBox();
    const item = await row.boundingBox();
    if (!target || !item) throw new Error('The unread row did not render.');
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(target.width).toBeGreaterThanOrEqual(item.width - 1);
    expect(target.height).toBeGreaterThanOrEqual(item.height - 1);
    if (width < 480) {
      const logo = await page.getByRole('banner').getByRole('img').boundingBox();
      const control = await bell.boundingBox();
      if (!logo || !control) throw new Error('The phone header did not render.');
      expect(logo.height).toBe(32);
      expect(Math.abs(logo.x + logo.width / 2 - width / 2)).toBeLessThan(1);
      expect(
        Math.max(control.x - logo.x - logo.width, control.y - logo.y - logo.height),
      ).toBeGreaterThanOrEqual(32);
      expect(control.x + control.width).toBeLessThanOrEqual(width);
    }
  }
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: task.title })).toBeVisible();
});

test('An invalid stop link has its own explanation and a temporary failure can retry', async ({
  page,
}) => {
  const gate = await holdAnswers(page, '**/api/unsubscribe');
  await page.goto('/unsubscribe#invalid');
  await gate.requested;
  gate.answer(false);
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await page.unroute('**/api/unsubscribe');
  await retry.click();
  await expect(page.getByRole('heading', { name: 'This email link is invalid.' })).toBeVisible();
  await expect(retry).toHaveCount(0);
});
