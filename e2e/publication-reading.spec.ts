import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { desktop } from '../scripts/lib/screens.mjs';
import { test } from './support/evidence';
import { retryAfterFailure, retryBelowTitle } from './support/reading-retry';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { editorId, type Gamma } from './support/planning';

test.use({ channel: 'chromium' });

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize(desktop.viewport);
});

async function longPublication(chapter: Gamma) {
  const draft = crypto.randomUUID();
  const expectedMember = await editorId(chapter);
  const title = 'Volunteer workshop programme';
  const description = Array.from({ length: 65 }, (_, i) => `Station ${i + 1}. Meet the host.`).join(
    '\n',
  );
  await chapter.send(
    'POST',
    chapter.at + '/event-drafts',
    { id: draft, title, expectedMember },
    204,
  );
  await chapter.send(
    'PUT',
    chapter.at + '/event-drafts/draft-' + draft,
    {
      base: 0,
      publish: true,
      expectedMember,
      title,
      description,
      audience: 'Volunteers',
      location: 'Workshop hall',
      capacity: 10,
      startsAt: '2028-04-15T12:00:00Z',
      endsAt: '2028-04-15T13:00:00Z',
    },
    204,
  );
  return { id: 'draft-' + draft, title, body: 'Station 1.' };
}

async function shortPublication(page: Page, chapter: Gamma, kind: 'session' | 'legacy event') {
  const seeded = await page.request.post('/api/demo/c/' + chapter.slug + '/sample-publications', {
    headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
  });
  expect(seeded.status()).toBe(201);
  return kind === 'session'
    ? { id: 'agenda', title: 'Agenda ready', body: 'Agenda sent.' }
    : { id: 'coffee', title: 'Coffee hour', body: 'Meet the hosts.' };
}

for (const kind of ['long event', 'session', 'legacy event'] as const) {
  const entries = ['Home', 'notification'];
  if (kind === 'long event') entries.push('notification with the publication verified first');
  for (const entry of entries) {
    const fromNotice = entry !== 'Home';
    const name =
      kind === 'long event' && entry === 'Home'
        ? 'A reader keeps their place below the focused publication heading after a tab return'
        : `A reader keeps their place in a ${kind} opened from ${entry} after a tab return`;
    test(name + ' @phone', async ({ page }) => {
      const chapter = await gammaWith(page, { nora: 'member' });
      const { id, title, body } =
        kind === 'long event'
          ? await longPublication(chapter)
          : await shortPublication(page, chapter, kind);
      await chapter.signInAs('nora');
      if (fromNotice) {
        await chapter.send('PUT', chapter.at + '/feed/publication-' + id + '/cheer', {
          on: true,
          expectedMember: await editorId(chapter),
        });
        await chapter.signInAs('greta');
      }
      const member = await editorId(chapter);
      const other = await page.context().newPage();
      await page.bringToFront();
      await page.goto('/' + chapter.slug + (fromNotice ? '/notifications' : '/home'));
      await page
        .getByRole('list', { name: fromNotice ? 'Unread' : 'Feed' })
        .getByRole('link', { name: new RegExp(title) })
        .press('Enter');
      const heading = page.getByRole('heading', { name: title });
      const details = page.getByRole('link', { name: 'Event details' });
      await expect(heading).toBeFocused();
      await expect(details).toHaveCount(kind === 'long event' ? 1 : 0);
      await page.evaluate(() => document.fonts.ready);
      const height = await heading.evaluate(
        (node) => node.parentElement?.getBoundingClientRect().height,
      );
      for (const tab of [other, page]) {
        const session = await page.context().newCDPSession(tab);
        await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
      }
      const distance = kind === 'long event' ? 460 : 0;
      const scroll = () => page.evaluate(() => window.scrollY);
      if (distance) {
        await page.mouse.wheel(0, distance);
        await expect.poll(scroll).toBe(distance);
        await expect(heading).not.toBeInViewport();
      }
      const checking = page.getByRole('main').locator('[aria-busy="true"]');
      const opening = page.getByRole('heading', { name: 'Opening notification…' });
      const covered = async (outer: boolean) => {
        await expect(heading).toHaveCount(0);
        await expect(page.getByText(body, { exact: false })).toHaveCount(0);
        await expect(page.getByRole('main').locator('time')).toHaveCount(0);
        await expect(details).toHaveCount(0);
        const card = outer ? opening.locator('..') : checking;
        await expect(card).toBeVisible();
        expect(await card.evaluate((node) => node.getBoundingClientRect().height)).toBe(height);
        expect(await scroll()).toBe(distance);
        if (!outer)
          await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toBeAttached();
        const waiting = outer ? opening : card.getByText('Loading', { exact: true });
        await expect(waiting).toBeInViewport();
      };
      const resource = chapter.at + '/feed/publications/' + id;
      const response = page.waitForResponse(resource);
      const check = await holdMemberResponse(page, resource, 'GET');
      const recipient = fromNotice
        ? await holdMemberResponse(page, chapter.at + '/notifications/preferences', 'GET')
        : undefined;
      try {
        await other.bringToFront();
        await covered(Boolean(recipient));
        await page.bringToFront();
        if (recipient) {
          expect(await recipient.held).toBe(200);
          await covered(true);
        }
        expect(await check.held).toBe(200);
        if (entry === 'notification with the publication verified first') {
          check.release();
          await check.delivered;
          await covered(true);
          recipient?.release();
        } else {
          recipient?.release();
          await covered(false);
          check.release();
        }
        expect((await response).request().headers()['x-expected-member']).toBe(member);
        await expect(heading).toBeFocused();
        expect(
          await heading.evaluate((node) => node.parentElement?.getBoundingClientRect().height),
        ).toBe(height);
        await expect.poll(scroll).toBe(distance);
        if (distance) await expect(heading).not.toBeInViewport();
        await page.keyboard.press('Tab');
        const next = distance ? details : page.getByRole('link', { name: 'Home', exact: true });
        await expect(next).toBeFocused();
        await expect(next).toBeInViewport();
      } finally {
        await recipient?.remove();
        await check.remove();
        await other.close();
      }
    });
  }
}

test('A short publication keeps its card height while the member read is pending @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/home');
  const title = 'Winter welcome evening';
  await page.getByRole('list', { name: 'Feed' }).getByRole('link', { name: title }).press('Enter');
  const heading = page.getByRole('heading', { name: title });
  await expect(heading).toBeFocused();
  const height = await heading.evaluate(
    (node) => node.parentElement?.getBoundingClientRect().height,
  );
  expect(height).toBeGreaterThan(0);
  await returnToMemberTab(page, {
    url: '/api/c/alpha/feed/publications/alpha-welcome',
    covered: async () => {
      await expect(heading).toHaveCount(0);
      const card = page.getByRole('main').locator('[aria-busy="true"]');
      expect(await card.evaluate((node) => node.getBoundingClientRect().height)).toBe(height);
    },
    afterRelease: () => expect(heading).toBeFocused(),
  });
});

async function openNotifiedPublication(page: Page) {
  const chapter = await gammaWith(page, { nora: 'member' });
  const { id, title } = await shortPublication(page, chapter, 'session');
  await chapter.signInAs('nora');
  await chapter.send('PUT', chapter.at + '/feed/publication-' + id + '/cheer', {
    on: true,
    expectedMember: await editorId(chapter),
  });
  await chapter.signInAs('greta');
  await page.goto('/' + chapter.slug + '/notifications');
  await page
    .getByRole('list', { name: 'Unread' })
    .getByRole('link', { name: new RegExp(title) })
    .press('Enter');
  const heading = page.getByRole('heading', { name: title });
  await expect(heading).toBeFocused();
  const resource = chapter.at + '/feed/publications/' + id;
  return { chapter, heading, resource };
}

for (const first of ['publication', 'recipient'] as const) {
  test(`A notified publication announces a failed return with the ${first} checked first @phone`, async ({
    page,
  }) => {
    const { chapter, heading, resource } = await openNotifiedPublication(page);
    const refused = await holdMemberResponse(page, resource, 'GET', { status: 503 });
    const failure = page.getByRole('heading', { name: 'This item could not be loaded' });
    try {
      await returnToMemberTab(page, {
        url: chapter.at + '/notifications/preferences',
        covered: async () => {
          await expect(heading).toHaveCount(0);
          await expect(failure).toHaveCount(0);
        },
        whileHeld: async () => {
          expect(await refused.held).toBe(200);
          if (first === 'publication') {
            refused.release();
            await refused.delivered;
          }
        },
        afterRelease: async () => {
          if (first === 'recipient') {
            await expect(page.getByRole('main').locator('[aria-busy="true"]')).toBeVisible();
            refused.release();
          }
          await expect(failure).toBeFocused();
          await expect(
            page.getByRole('status').filter({ hasText: 'This item could not be loaded' }),
          ).toBeAttached();
          await page.keyboard.press('Tab');
          await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(heading).toBeFocused();
        },
      });
    } finally {
      await refused.remove();
    }
  });
}

test('A copied long publication keeps the reading position when its keyboard retry succeeds @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, {});
  const { title, id } = await longPublication(chapter);
  await page.goto('/' + chapter.slug + '/publications/' + id);
  await retryBelowTitle(
    page,
    chapter.at + '/feed/publications/' + id,
    page.getByRole('heading', { name: title }),
  );
});

test('A failed retry on a notified publication ends its keyboard request @phone', async ({
  page,
}) => {
  const { heading, resource } = await openNotifiedPublication(page);
  await retryAfterFailure(page, resource, heading, 'This item could not be loaded');
});
