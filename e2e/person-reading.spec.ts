import { meSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { desktop } from '../scripts/lib/screens.mjs';
import { test } from './support/evidence';
import { retryBelowTitle } from './support/reading-retry';
import { gammaWith, names } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize(desktop.viewport);
});

async function profile(
  page: Page,
  entry: 'people' | 'home' | 'notifications',
  long = false,
  secondLead = false,
) {
  const chapter = await gammaWith(page, { nora: 'member', carl: secondLead ? 'lead' : 'member' });
  const at = '/' + chapter.slug;
  if (entry !== 'people') {
    await page.goto(at + '/home');
    const joined = page.getByRole('listitem').filter({ hasText: 'Nora Example joined' });
    const cheer = joined.getByRole('button', { name: /Cheer/ });
    const cheered = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && response.url().endsWith('/cheer'),
    );
    await cheer.click();
    expect((await cheered).ok()).toBe(true);
    await expect(cheer).toHaveAttribute('aria-pressed', 'true');
  }
  await chapter.signInAs('nora');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  const topics = Array.from({ length: 20 }, (_, i) => `Facilitating volunteer workshop group ${i}`);
  const work = 'Planning our volunteer programme';
  await chapter.send('PUT', chapter.at + '/me', {
    name: names.nora,
    line: 'I organise chapter workshops.',
    work,
    skills: long ? topics : ['Design'],
    wants: long ? topics : ['Outreach'],
    timeZone: null,
    showEmail: true,
  });
  const url = chapter.at + '/people/' + member.id;
  if (entry === 'people') {
    await chapter.signInAs('greta');
    await chapter.send('PATCH', url, { status: 'paused' });
    await page.goto(at + '/people');
    await page.getByRole('main').getByRole('link', { name: names.nora }).press('Enter');
  } else {
    await page.goto(at + '/' + entry);
    await page.getByRole('link', { name: /cheer.*on.*Nora Example/ }).press('Enter');
  }
  const title = page.getByRole('heading', { name: names.nora, exact: true });
  const email = page.getByText(member.email, { exact: true });
  await expect(email).toBeVisible();
  const covered = async () => {
    await expect(title).toHaveCount(0);
    await expect(email).toHaveCount(0);
    await expect(page.getByText(work, { exact: true })).toHaveCount(0);
  };
  return { chapter, url, title, email, covered };
}

for (const result of ['offline', 'replacement', 'membership ended'] as const) {
  test(
    'A paused profile opened from People verifies the returning lead: ' + result + ' @phone',
    async ({ page }) => {
      if (result === 'membership ended') {
        // Exercise the return read when the inactive tab has no live connection.
        await page.routeWebSocket('**/live*', () => undefined);
      }
      const { chapter, url, title, covered, email } = await profile(
        page,
        'people',
        false,
        result === 'membership ended',
      );
      const lead = meSchema.parse(
        await (await chapter.send('GET', chapter.at + '/me')).json(),
      ).member;
      await returnToMemberTab(page, {
        url,
        covered,
        ...(result === 'offline' && { verificationStatus: 503 }),
        switchAccount: async () => {
          if (result === 'replacement') await chapter.signInAs('carl');
          if (result === 'membership ended') {
            await chapter.send('PATCH', chapter.at + '/people/' + lead.id, { status: 'paused' });
          }
        },
        afterRelease: async () => {
          if (result === 'offline') {
            const retry = page.getByRole('button', { name: 'Try again' });
            await expect(retry).toBeVisible();
            await covered();
            await retry.press('Enter');
            await expect(title).toBeFocused();
            await expect(email).toBeVisible();
          } else {
            await expect(
              page.getByRole('link', {
                name: result === 'replacement' ? 'Reload page' : 'View chapter access',
              }),
            ).toBeVisible();
            await covered();
          }
        },
      });
    },
  );
}

for (const [entry, first, long] of [
  ['home', 'recipient', true],
  ['notifications', 'profile', true],
  ['notifications', 'recipient', false],
] as const) {
  test(`A ${long ? 'long' : 'short'} profile opened from ${entry} keeps its place with the ${first} checked first @phone`, async ({
    page,
  }) => {
    const { chapter, url, title, email, covered } = await profile(page, entry, long);
    await expect(title).toBeFocused();
    await page.evaluate(() => document.fonts.ready);
    const card = page.getByRole('main').locator('dl').locator('..');
    const height = await card.evaluate((node) => node.getBoundingClientRect().height);
    if (long) {
      await email.scrollIntoViewIfNeeded();
      await expect(title).not.toBeInViewport();
    }
    const position = await page.evaluate(() => scrollY);
    const cue = async (outer: boolean) => {
      await covered();
      const label = outer
        ? page.getByRole('heading', { name: 'Opening notification…' })
        : page
            .getByRole('main')
            .locator('[aria-busy="true"]')
            .getByText('Loading', { exact: true });
      await expect(label).toBeInViewport();
      expect(
        await label.locator('..').evaluate((node) => node.getBoundingClientRect().height),
      ).toBe(height);
      expect(await page.evaluate(() => scrollY)).toBe(position);
    };
    const person = await holdMemberResponse(page, url, 'GET');
    try {
      await returnToMemberTab(page, {
        url: chapter.at + '/notifications/preferences',
        covered: () => cue(true),
        whileHeld: async () => {
          expect(await person.held).toBe(200);
          if (first === 'profile') {
            person.release();
            await person.delivered;
          }
        },
        afterRelease: async () => {
          if (first === 'recipient') {
            await cue(false);
            person.release();
          }
          await expect(title).toBeFocused();
          expect(await page.evaluate(() => scrollY)).toBe(position);
          await page.keyboard.press('Tab');
          await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeFocused();
        },
      });
    } finally {
      await person.remove();
    }
  });
}

test('A notified profile announces a failed read and respects the keyboard on failure and retry @phone', async ({
  page,
}) => {
  const { chapter, url, title, covered } = await profile(page, 'home');
  const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
  const failure = page.getByRole('heading', { name: 'This screen could not be loaded' });
  await returnToMemberTab(page, {
    url,
    covered,
    verificationStatus: 503,
    whileHeld: () => bell.focus(),
    afterRelease: async () => {
      await expect(failure).toBeVisible();
      await expect(bell).toBeFocused();
      await expect(
        page.getByRole('status').filter({ hasText: 'This screen could not be loaded' }),
      ).toBeAttached();
    },
  });
  const retry = await holdMemberResponse(page, url, 'GET');
  try {
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    expect(await retry.held).toBe(200);
    await bell.focus();
    retry.release();
    await expect(title).toBeVisible();
    await expect(bell).toBeFocused();
  } finally {
    await retry.remove();
  }
  // The profile can fail while the notification is still detached. When the
  // reader kept their place in the profile, the exposed recovery owns the keyboard.
  await title.focus();
  const earlyFailure = await holdMemberResponse(page, url, 'GET', { status: 503 });
  try {
    await returnToMemberTab(page, {
      url: chapter.at + '/notifications/preferences',
      covered,
      whileHeld: async () => {
        expect(await earlyFailure.held).toBe(200);
        earlyFailure.release();
        await earlyFailure.delivered;
      },
      afterRelease: async () => {
        await expect(failure).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
      },
    });
  } finally {
    await earlyFailure.remove();
  }
});

test('A copied long profile keeps the reading position when its keyboard retry succeeds @phone', async ({
  page,
}) => {
  const { url, title } = await profile(page, 'people', true);
  const copied = page.url();
  await page.goto('about:blank');
  await page.goto(copied);
  await retryBelowTitle(page, url, title);
});

test('A lead can use the separate name and Change targets on the same directory line @phone', async ({
  page,
  as,
}) => {
  await as('alpha.lead');
  await page.goto('/alpha/people');
  const name = page.getByRole('link', { name: 'Anton Example' });
  const change = page.getByRole('button', { name: 'Change Anton Example' });
  await name.scrollIntoViewIfNeeded();
  const link = await name.boundingBox();
  const action = await change.boundingBox();
  if (!link || !action) throw new Error('Both directory controls should be on the row');
  expect(link.height).toBeGreaterThanOrEqual(44);
  expect(link.width).toBeGreaterThanOrEqual(44);
  expect(link.y).toBe(action.y);
  expect(link.x + link.width).toBeLessThanOrEqual(action.x);
  await name.focus();
  await page.keyboard.press('Tab');
  await expect(change).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
});
