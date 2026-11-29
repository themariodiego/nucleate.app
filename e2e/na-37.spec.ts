import { expect, type Locator, type Page } from '@playwright/test';
import { closeUp, test } from './support/evidence';
import { gammaWith, names } from './support/gamma';
import { expectNoAccessibilityViolations } from './support/accessibility';

async function home(page: Page, slug: string, title: string) {
  await page.goto(`/${slug}/home`);
  return page
    .getByRole('list', { name: 'Feed' })
    .getByRole('listitem')
    .filter({
      has: page.getByRole('link', { name: title, exact: true }),
    });
}

async function seen(part: Locator) {
  await part.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  return closeUp(part);
}

test('AC1: cheer once and take it back before the server answers', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const row = await home(page, gamma.slug, names.nora);
  await expect(row).toBeVisible();
  const cheer = row.getByRole('button', { name: /cheer/i });
  await test.step('A failed cheer restores the count', async () => {
    await page.route('**/feed/*/cheer', (route) => route.abort(), { times: 1 });
    await cheer.press('Enter');
    await expect(row.getByRole('alert')).toContainText('Try again');
    await expect(cheer).toHaveAttribute('aria-pressed', 'false');
    await expect(await seen(cheer)).toContainText('0');
    await expect(cheer).toBeFocused();
  });
  for (const [on, count] of [
    [true, 1],
    [false, 0],
  ] as const) {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      '**/feed/*/cheer',
      async (route) => {
        await gate;
        await route.continue();
      },
      { times: 1 },
    );
    const saved = page.waitForResponse((r) => r.url().endsWith('/cheer') && r.ok());
    try {
      await test.step(on ? 'One cheer, straight away' : 'Take the cheer back', async () => {
        await cheer.press('Enter');
        await expect(await seen(cheer)).toHaveText(new RegExp(String(count)));
        await expect(cheer).toHaveAttribute('aria-pressed', String(on));
        await expect(cheer).toBeFocused();
      });
    } finally {
      release?.();
    }
    await saved;
    await page.reload();
    await expect(cheer).toHaveAttribute('aria-pressed', String(on));
    await expect(cheer).toContainText(String(count));
  }
});

test('AC2: post a comment that another member can read @phone', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const row = await home(page, gamma.slug, names.nora);
  const comments = row.getByRole('button', { name: /Comments/ });
  const field = row.getByRole('textbox', { name: 'Add a comment' });
  const body = 'Welcome, Nora. See you at the meetup!';
  await test.step('Write a welcome for Nora', async () => {
    await comments.press('Enter');
    await field.fill(body);
    await expect(await seen(field)).toHaveValue(body);
  });
  await page.reload();
  await comments.press('Enter');
  await expect(field).toHaveValue(body);
  await test.step('A failed post keeps the draft', async () => {
    await page.route('**/feed/*/comments', (route) => route.abort(), { times: 1 });
    await row.getByRole('button', { name: 'Post comment' }).press('Enter');
    await expect(row.getByRole('alert')).toContainText('Try again');
    await expect(await seen(field)).toHaveValue(body);
  });
  await test.step('Post the comment', async () => {
    await row.getByRole('button', { name: 'Post comment' }).press('Enter');
    await expect(await seen(row.getByText(body, { exact: true }))).toBeVisible();
    await expect(field).toBeEmpty();
  });
  await gamma.signInAs('nora');
  await home(page, gamma.slug, names.nora);
  await comments.press('Enter');
  await field.press('Escape');
  await expect(comments).toBeFocused();
  await expect(field).toBeHidden();
  await test.step('Nora reads Greta’s comment', async () => {
    await comments.press('Enter');
    const entry = row.getByText(body, { exact: true }).locator('..');
    await expect(await seen(entry)).toContainText(names.greta);
  });
  await expectNoAccessibilityViolations(page);
});

test('AC3: the author gets one notification for each feed item', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const title = 'Book the workshop room';
  const task = await gamma.task({
    title,
    why: 'A room for the workshop.',
    done: 'A room is booked.',
    state: 'open',
  });
  const at = `${gamma.at}/tasks/${task.id}`;
  await gamma.signInAs('nora');
  await gamma.send('POST', at + '/claim');
  await gamma.send('POST', at + '/submit', {
    note: 'Room booked.',
    links: ['https://example.com/room'],
  });
  await gamma.signInAs('greta');
  await gamma.send('POST', at + '/approve');
  for (const [actor, count] of [
    ['greta', 1],
    ['carl', 2],
  ] as const) {
    await gamma.signInAs(actor);
    const row = await home(page, gamma.slug, title);
    await test.step(`${names[actor]} cheers the work`, async () => {
      const cheer = row.getByRole('button', { name: /cheer/i });
      await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/cheer') && r.ok()),
        cheer.press('Enter'),
      ]);
      await expect(await seen(cheer)).toContainText(String(count));
    });
  }
  await gamma.signInAs('nora');
  await home(page, gamma.slug, title);
  await test.step('Two cheers, one feed notification', async () => {
    const notice = page
      .getByRole('list', { name: 'Notifications' })
      .getByRole('listitem')
      .filter({ hasText: /cheer/i });
    await expect(notice).toHaveCount(1);
    await expect(await seen(notice.getByRole('link', { name: title }))).toHaveAttribute(
      'href',
      `/${gamma.slug}/task/${task.id}`,
    );
    await expect(notice).toContainText('2 cheers');
  });
});
