import { onboardingSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { connectorClient } from './support/connector-client';
import { gammaWith } from './support/gamma';

test('the chapter chooser fits its longest names and keeps them legible', async ({ page }) => {
  const { slug } = await gammaWith(page);
  const names = ['Greater London Universities and Biotechnology Research Group', 'W'.repeat(60)];
  await page.route('**/api/session', (route) =>
    route.fulfill({
      json: { chapters: names.map((name, i) => ({ name, slug: i ? 'other' : slug })) },
    }),
  );
  const client = connectorClient('Chapter test client');
  await page.goto((await client.askToConnect()).href);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    for (const name of names) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button).toBeVisible();
      const bounds = await button.evaluate((element) => {
        const card = element.closest('main > div:last-child')?.getBoundingClientRect();
        if (!card) throw new Error('Chapter choice has no card');
        const box = element.getBoundingClientRect();
        const label = document.createRange();
        label.selectNodeContents(element);
        return {
          insideCard: box.left >= card.left && box.right <= card.right && card.right <= innerWidth,
          labelFits: Array.from(label.getClientRects()).every(
            (rect) =>
              rect.left >= box.left &&
              rect.right <= box.right &&
              rect.top >= box.top &&
              rect.bottom <= box.bottom,
          ),
          height: box.height,
        };
      });
      expect(bounds.insideCard, name).toBe(true);
      expect(bounds.labelFits, name).toBe(true);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }
  }
});

test('a live update moves focus only when it removed the active checklist control', async ({
  page,
}) => {
  const { slug, at, signInAs, send, kept } = await gammaWith(page, { nora: 'member' });
  await signInAs('nora');
  await page.goto(`/${slug}/home`);
  const guide = onboardingSchema
    .parse(await (await send('GET', at + '/onboarding')).json())
    .find((step) => step.kind === 'welcome')?.playbookId;
  const task = (await kept()).tasks[0];
  if (!guide || !task) throw new Error('Gamma needs its starting guide and task');
  const checklist = page.getByRole('region', { name: 'Your first steps' });
  await checklist.getByRole('link', { name: 'Read the welcome playbook' }).focus();
  await send('POST', `${at}/playbooks/${guide}/read`, undefined, 204);
  await expect(checklist.getByText('2 of 5 complete')).toBeVisible();
  await expect(checklist.getByText('Read the welcome playbook')).toBeFocused();
  await checklist.getByRole('link', { name: 'Claim a first task' }).focus();
  const elsewhere = page.getByRole('link', { name: 'Home', exact: true });
  await elsewhere.focus();
  await send('POST', `${at}/tasks/${task.id}/claim`);
  await expect(checklist.getByText('3 of 5 complete')).toBeVisible();
  await expect(elsewhere).toBeFocused();
});
