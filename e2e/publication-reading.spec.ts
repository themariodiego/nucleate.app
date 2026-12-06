import { expect } from '@playwright/test';
import { desktop } from '../scripts/lib/screens.mjs';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { returnToMemberTab } from './support/member-tab';
import { editorId } from './support/planning';

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize(desktop.viewport);
});

test('A reader keeps their place below the focused publication heading after a tab return @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { nora: 'member' });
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
  await chapter.signInAs('nora');
  await page.goto('/' + chapter.slug + '/home');
  await page.getByRole('list', { name: 'Feed' }).getByRole('link', { name: title }).press('Enter');
  const heading = page.getByRole('heading', { name: title });
  await expect(heading).toBeFocused();
  const distance = 460;
  await page.mouse.wheel(0, distance);
  const scroll = () => page.evaluate(() => window.scrollY);
  await expect.poll(scroll).toBe(distance);
  expect(await heading.evaluate((node) => node.getBoundingClientRect().bottom)).toBeLessThan(0);
  await returnToMemberTab(page, {
    url: chapter.at + '/feed/publications/draft-' + draft,
    covered: async () => {
      await expect(heading).toHaveCount(0);
      await expect(page.getByText('Station 1.', { exact: false })).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(heading).toBeFocused();
      await expect.poll(scroll).toBe(distance);
      await expect(heading).not.toBeInViewport();
      await page.keyboard.press('Tab');
      const details = page.getByRole('link', { name: 'Event details' });
      await expect(details).toBeFocused();
      await expect(details).toBeInViewport();
    },
  });
});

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
