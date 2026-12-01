import { playbooksSchema, tasksSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

const welcome = 'Welcome to your chapter workspace';
const eventGuide = 'Prepare a meetup room';
const reader = '/alpha/playbooks/demo-alpha-meetup';

test('AC1: browse by category and search within a guide’s text', async ({ page, as }) => {
  await as('alpha.member1');
  await page.goto('/alpha/playbooks');
  const welcomeLink = page.getByRole('link', { name: welcome });
  const eventLink = page.getByRole('link', { name: eventGuide });
  const category = page.getByRole('combobox', { name: 'Category' });
  const search = page.getByRole('searchbox', { name: 'Search playbooks' });
  const status = page.getByRole('main').getByRole('status');
  await test.step('Two chapter guides in the library', async () => {
    await expect(closeUp(welcomeLink)).toBeVisible();
    await expect(closeUp(eventLink)).toBeVisible();
    await expect(status).toHaveText('2 playbooks match.');
    await expect(status).not.toHaveAttribute('aria-live', /off|assertive/);
  });
  const originalStatus = await status.evaluateHandle((element) => element);
  await test.step('Events shows the room guide alone', async () => {
    await category.selectOption({ label: 'Events' });
    await expect(welcomeLink).toHaveCount(0);
    await expect(closeUp(eventLink)).toBeVisible();
    await expect(status).toHaveText('1 playbook matches.');
  });
  await test.step('Find a word inside the guide', async () => {
    await category.selectOption({ label: 'All categories' });
    await search.fill('PROJECTOR');
    await expect(closeUp(eventLink)).toBeVisible();
    await expect(welcomeLink).toHaveCount(0);
    await expect(status).toHaveText('1 playbook matches.');
    await expect(search).toBeFocused();
  });
  await test.step('Combine a category with the search', async () => {
    await category.selectOption({ label: 'Getting started' });
    await expect(eventLink).toHaveCount(0);
    await expect(status).toHaveText('No playbooks match.');
    await search.fill('');
    await expect(status).toHaveText('1 playbook matches.');
    await search.fill('projector');
    await expect(
      closeUp(page.getByRole('paragraph').filter({ hasText: 'No playbooks match.' })),
    ).toBeVisible();
    await expect(status).toHaveText('No playbooks match.');
    await expect(search).toBeFocused();
    expect(await status.evaluate((element, original) => element === original, originalStatus)).toBe(
      true,
    );
  });
  await test.step('Clear both filters to browse again', async () => {
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(closeUp(welcomeLink)).toBeVisible();
    await expect(closeUp(eventLink)).toBeVisible();
    await expect(status).toHaveText('2 playbooks match.');
    await expect(search).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: a guide shows its purpose, owner and last review', async ({ page, as }) => {
  // Keep the purpose and review lines within the evidence camera’s reading width.
  await page.setViewportSize({ width: 390, height: 844 });
  await as('alpha.member1');
  await page.goto('/alpha/playbooks');
  await test.step('Open the room guide to see what it is for', async () => {
    await page.getByRole('link', { name: eventGuide }).click();
    await expect(page).toHaveURL(reader);
    await expect(closeUp(page.getByText('Set up a room before members arrive.'))).toBeVisible();
  });
  await test.step('See who owns it and when they last reviewed it', async () => {
    await expect(closeUp(page.getByText('Owner: Aksel Example'))).toBeVisible();
    const review = page.getByText(/^Last reviewed: /);
    await expect(closeUp(review)).toContainText(/12 Oct/);
    await expect(review.locator('time')).toHaveAttribute('datetime', '2026-10-12T12:00:00.000Z');
  });
});

test('AC3: read on a phone and jump to a heading', async ({ page, as }) => {
  await as('alpha.member1');
  await page.setViewportSize({ width: 390, height: 700 });
  await page.route('**/api/c/alpha/playbooks', async (route) => {
    const response = await route.fetch();
    const guides = playbooksSchema.parse(await response.json());
    const guide = guides.find(({ title }) => title === eventGuide);
    if (!guide) throw new Error('The demo room guide is missing');
    guide.body += '\n\n## AV\nCheck the microphone.';
    await route.fulfill({ response, json: guides });
  });
  await page.goto(reader);
  const jump = page.getByRole('navigation', { name: 'On this page' });
  await test.step('A phone-sized page with links to its headings', async () => {
    await expect(closeUp(jump.getByRole('link', { name: 'Before the meetup' }))).toBeVisible();
    await expect(closeUp(jump.getByRole('link', { name: 'Open the doors' }))).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Jump to the opening checklist', async () => {
    await jump.getByRole('link', { name: 'Open the doors' }).click();
    const target = page.getByRole('heading', { name: 'Open the doors' });
    await expect(target).toBeInViewport();
    await expect(closeUp(target)).toBeFocused();
    const paragraph = page.getByText('Put a welcome sign at the entrance.');
    await expect(paragraph).toBeInViewport();
    const reading = await paragraph.evaluate((el) => {
      const { fontSize, lineHeight } = getComputedStyle(el);
      return parseFloat(lineHeight) / parseFloat(fontSize);
    });
    expect(reading).toBeGreaterThanOrEqual(1.5);
    await caption(page, 'Jump to the opening checklist', 'bottom');
  });
  await test.step('Tap beside the letters to jump to AV', async () => {
    const link = jump.getByRole('link', { name: 'AV', exact: true });
    const box = await link.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await link.click({ position: { x: 40, y: 22 } });
    const target = page.getByRole('heading', { name: 'AV', exact: true });
    await expect(target).toBeFocused();
    await expect(closeUp(target)).toBeInViewport();
    await expect(closeUp(page.getByText('Check the microphone.'))).toBeInViewport();
  });
});

for (const [place, path] of [
  ['the library', '/alpha/playbooks'],
  ['a linked task', '/alpha/task/demo-task-1'],
] as const) {
  test(`A short playbook title opens from its full touch target in ${place}`, async ({
    page,
    as,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await as('alpha.member1');
    // Give the room guide a short title in this browser's library and link it to a demo task.
    const guideId = 'demo-alpha-meetup';
    await page.route('**/api/c/alpha/playbooks', async (route) => {
      const response = await route.fetch();
      const guides = playbooksSchema.parse(await response.json());
      const guide = guides.find(({ id }) => id === guideId);
      if (!guide) throw new Error('The demo room guide is missing');
      guide.title = 'FAQ';
      await route.fulfill({ response, json: guides });
    });
    await page.route('**/api/c/alpha/tasks', async (route) => {
      const response = await route.fetch();
      const board = tasksSchema.parse(await response.json());
      const task = board.tasks.find(({ id }) => id === 'demo-task-1');
      const guide = board.playbooks.find(({ id }) => id === guideId);
      if (!task || !guide) throw new Error('The demo task or room guide is missing');
      task.playbookId = guideId;
      guide.title = 'FAQ';
      await route.fulfill({ response, json: board });
    });
    await page.goto(path);
    const link = page.getByRole('main').getByRole('link', { name: 'FAQ', exact: true });
    await test.step(`Find FAQ in ${place}`, async () => {
      await link.scrollIntoViewIfNeeded();
      await expect(closeUp(link)).toBeVisible();
      const box = await link.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    });
    await test.step('Press beside the letters to open FAQ', async () => {
      await link.click({ position: { x: 42, y: 3 } });
      await expect(page).toHaveURL(reader);
      await expect(closeUp(page.getByRole('heading', { name: 'FAQ', level: 1 }))).toBeVisible();
    });
  });
}
