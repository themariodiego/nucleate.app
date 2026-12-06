import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { names } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

for (const skew of [-1, 1]) {
  test(`a clock ${skew < 0 ? 'behind' : 'ahead'} respects the server’s roster cutoff and focus @phone`, async ({
    page,
  }) => {
    const chapter = await wrapWorkshop(page, 'day');
    await page.clock.install({ time: new Date(Date.now() + skew * 86_400_000) });
    let reads = 0;
    page.on('request', (request) => {
      if (request.method() === 'GET' && request.url().endsWith(chapter.url)) reads++;
    });
    await chapter.visit('nora');
    const row = page.getByRole('checkbox', { name: names.greta });
    await row.focus();
    await expect(row).toBeFocused();
    // Move the isolated event to its ended state without notifying this open tab.
    await chapter.fixture('?phase=ended');
    const before = reads;
    await page.clock.fastForward(30 * 60_000);
    await expect(row).toBeFocused();
    expect(reads).toBe(before);
    await page.clock.fastForward(31 * 60_000);
    const closed = page.getByRole('status').filter({ hasText: 'Check-in has closed.' });
    await expect(closed).toBeFocused();
    await expect(row).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('How many came')).toBeFocused();
  });
}

test('a pending tick appears immediately and a refused write restores the confirmed value @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'day');
  await chapter.visit('carl');
  const row = page.getByRole('checkbox', { name: names.greta });
  const failure = await holdMemberResponse(page, chapter.url, 'PUT', { refuseBeforeCommit: 503 });
  try {
    await row.press('Space');
    await failure.held;
    await expect(row).toBeChecked();
    await expect(page.getByText('Saving check-in…')).toBeVisible();
  } finally {
    await failure.remove();
  }
  await expect(page.getByRole('alert')).toContainText('Your change could not be confirmed');
  await expect(row).not.toBeChecked();
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(row).toBeChecked();
  await expect(page.getByText('1 checked in', { exact: true })).toBeVisible();
});

test('an invalid headcount explains its whole-number range and keeps both lessons @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  const count = page.getByLabel('How many came');
  const lesson = page.getByLabel('What worked');
  const lessonTop = () => lesson.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const initialTop = await lessonTop();
  await count.fill('-1');
  expect(await lessonTop()).toBe(initialTop);
  await page.getByLabel('What worked').fill('Everyone found the room.');
  await page.getByLabel('What to change').fill('Add another door sign.');
  await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
  await expect(count).toHaveAccessibleDescription(/whole number from 0 to 999,999/);
  await expect(count).toHaveAttribute('aria-invalid', 'true');
  await expect(count).toBeFocused();
  await count.fill('12');
  await expect(count).not.toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
  await expect(page.getByText('12 people came')).toBeVisible();
  await expect(page.getByText('Add another door sign.', { exact: true })).toBeVisible();
});

test('another tab’s publication resolves a refused write and releases the owner’s other actions @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  await page.getByLabel('What worked').fill('Private account of the event.');
  await page.getByLabel('What to change').fill('Keep more time.');
  const failure = await holdMemberResponse(page, chapter.url, 'PUT', { refuseBeforeCommit: 503 });
  await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
  await failure.held;
  await failure.remove();
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await retry.focus();
  await returnToMemberTab(page, {
    url: chapter.url,
    covered: () => expect(page.getByLabel('What worked')).toHaveCount(0),
    switchAccount: async (other) => {
      await other.goto(chapter.event + '/crew');
      await other.getByLabel('What worked').fill('Published account of the event.');
      await other.getByLabel('What to change').fill('Print more signs.');
      await other.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
      await expect(other.getByText('Published account of the event.')).toBeVisible();
    },
  });
  await expect(retry).toHaveCount(0);
  const retained = page.getByText('Your unpublished draft');
  await expect(retained).toBeFocused();
  await retained.press('Enter');
  await expect(page.getByText('What worked: Private account of the event.')).toBeVisible();
  await page.getByRole('button', { name: 'Discard this draft' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Event wrap-up' })).toBeFocused();
  await page.getByRole('button', { name: 'Create checklist tasks' }).press('Enter');
  await expect(page.getByRole('link', { name: 'Prepare the room' })).toBeVisible();
});

test('opening wrap-up feedback from Home reads it once and preserves newer activity across history @phone', async ({
  page,
  browser,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  await page.getByLabel('What worked').fill('Signage helped.');
  await page.getByLabel('What to change').fill('Print larger signs.');
  await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
  await expect(page.getByText('Signage helped.', { exact: true })).toBeVisible();
  await chapter.signInAs('carl');
  const viewer = await browser.newContext({ storageState: await page.context().storageState() });
  try {
    const other = await viewer.newPage();
    const home = '/' + chapter.slug + '/home';
    await other.goto(home);
    const row = other.getByRole('listitem').filter({ hasText: 'Nora Example wrapped up' });
    await row.getByRole('button', { name: /Cheer/ }).click();
    await expect(row.getByRole('button', { name: 'Cheer · 1' })).toBeVisible();
    await chapter.signInAs('nora');
    await page.goto(home);
    const bell = page.getByRole('banner').getByRole('link', { name: /^Notifications/ });
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    let reads = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/read')) reads++;
    });
    await page
      .getByRole('list', { name: 'Notifications' })
      .getByRole('link', { name: /cheer/ })
      .press('Enter');
    const report = page.getByText('Signage helped.', { exact: true });
    await expect(report).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
    await row.getByRole('button', { name: /Comments/ }).click();
    await row.getByRole('textbox', { name: 'Add a comment' }).fill('Bring a bigger sign.');
    await row.getByRole('button', { name: 'Post comment' }).click();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    await page.goBack();
    await expect(page).toHaveURL(home);
    await page.goForward();
    await expect(report).toBeVisible();
    await page.reload();
    await expect(report).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    expect(reads).toBe(1);
    await page.goBack();
    await expect(page).toHaveURL(home);
    await page
      .getByRole('list', { name: 'Notifications' })
      .getByRole('link', { name: /cheer/ })
      .press('Enter');
    await expect(report).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
    expect(reads).toBe(2);
  } finally {
    await viewer.close();
  }
});

test('an owner with no different draft receives the published report’s heading @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  const field = page.getByLabel('What worked');
  await field.focus();
  await returnToMemberTab(page, {
    url: chapter.url,
    covered: () => expect(field).toHaveCount(0),
    switchAccount: async (other) => {
      await other.goto(chapter.event + '/crew');
      await other.getByLabel('What worked').fill('The room was ready.');
      await other.getByLabel('What to change').fill('Print more signs.');
      await other.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
      await expect(other.getByText('The room was ready.', { exact: true })).toBeVisible();
    },
  });
  await expect(page.getByText('Your unpublished draft')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Event wrap-up' })).toBeFocused();
});

test('a roster response held across its cutoff stays covered when the owner returns @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'day');
  await page.clock.install({ time: new Date(Date.now() - 86_400_000) });
  await chapter.visit('nora');
  const tick = page.getByRole('checkbox', { name: names.greta });
  await tick.focus();
  // Observe any private row that re-enters the document after its real deadline, even briefly.
  const exposed: string[] = [];
  await page.exposeFunction('sawExpiredRow', () => exposed.push('row'));
  const closed = page.getByRole('status').filter({ hasText: 'Check-in has closed.' });
  await returnToMemberTab(page, {
    url: chapter.url,
    afterRelease: () => expect(closed).toBeFocused(),
    covered: () => expect(tick).toHaveCount(0),
    switchAccount: () => chapter.fixture('?phase=closing'),
    whileHeld: async () => {
      await chapter.fixture('?phase=ended');
      // Cross the ten-second cutoff while the real request is still within its 20-second timeout.
      await page.clock.fastForward(12_000);
      await page.evaluate(() => {
        const record = (window as unknown as { sawExpiredRow: () => Promise<void> }).sawExpiredRow;
        new MutationObserver((mutations) => {
          for (const mutation of mutations)
            for (const node of mutation.addedNodes)
              if (
                node instanceof Element &&
                (node.matches('input[type=checkbox]') || node.querySelector('input[type=checkbox]'))
              )
                void record();
        }).observe(document.querySelector('main') ?? document.body, {
          childList: true,
          subtree: true,
        });
      });
    },
  });
  await expect(tick).toHaveCount(0);
  expect(exposed).toEqual([]);
});
