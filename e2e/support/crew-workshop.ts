import { expect, type Page } from '@playwright/test';
import { readSettings } from '../../scripts/lib/local-settings.mjs';
import { gammaWith, type Who } from './gamma';

export const title = 'Crew workshop';
export async function workshop(page: Page) {
  const chapter = await gammaWith(page, { nora: 'member', carl: 'member' });
  await chapter.signInAs('nora');
  const sample = await page.request.post(`/api/demo/c/${chapter.slug}/crew-workshop`, {
    headers: { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` },
  });
  expect(sample.status()).toBe(201);
  const event = `/${chapter.slug}/events/crew-workshop`;
  async function visit(who: Who) {
    await chapter.signInAs(who);
    await page.goto(event);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('link', { name: 'Event crew' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'Event crew' })).toBeFocused();
  }
  return { ...chapter, visit, event };
}
