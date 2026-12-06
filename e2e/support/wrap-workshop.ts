import { expect, type Page } from '@playwright/test';
import { readSettings } from '../../scripts/lib/local-settings.mjs';
import { gammaWith, type Who } from './gamma';

export async function wrapWorkshop(page: Page, phase: 'day' | 'ended') {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const event = '/' + gamma.slug + '/events/sample-workshop';
  const url = gamma.at + '/events/sample-workshop/crew';
  const fixture = async (when = '') => {
    await gamma.signInAs('nora');
    const r = await page.request.post('/api/demo/c/' + gamma.slug + '/sample-event' + when, {
      headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
    });
    expect(r.status()).toBe(201);
  };
  await fixture();
  async function member(who: Who) {
    await gamma.signInAs(who);
    const { memberId } = (await (await gamma.send('GET', url)).json()) as { memberId: string };
    return memberId;
  }
  for (const name of ['Door host', 'Room host']) {
    const id = crypto.randomUUID();
    await gamma.send('PUT', url, { kind: 'role', id, name, expectedMember: await member('nora') });
    await gamma.send('PUT', url, { kind: 'claim', id, expectedMember: await member('carl') });
  }
  for (const who of ['greta', 'nora'] as const) {
    await gamma.send('PUT', gamma.at + '/events/sample-workshop/signup', {
      joined: true,
      expectedMember: await member(who),
    });
  }
  await fixture('?phase=' + phase);
  async function visit(who: Who) {
    await gamma.signInAs(who);
    await page.goto(event);
    await page.getByRole('link', { name: 'Event crew' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'Event crew' })).toBeFocused();
  }
  return { ...gamma, event, url, visit, fixture };
}
