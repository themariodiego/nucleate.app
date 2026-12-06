import { expect, type Page } from '@playwright/test';
import { readSettings } from '../../scripts/lib/local-settings.mjs';
import { gammaWith, names } from './gamma';

const seed = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
export const title = 'Chapter workshop';
export async function workshop(page: Page) {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'member' });
  await gamma.signInAs('carl');
  const fixture = await page.request.post(`/api/demo/c/${gamma.slug}/sample-event`, {
    headers: seed,
  });
  expect(fixture.status()).toBe(201);
  const path = `/${gamma.slug}/events/sample-workshop`;
  async function visit(who: keyof typeof names) {
    await gamma.signInAs(who);
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  }
  return { ...gamma, visit, path };
}
