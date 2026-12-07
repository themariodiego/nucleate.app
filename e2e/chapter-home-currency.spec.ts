import { expect, type Locator, type Page } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { closeUp, openEvidencePage, run, test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { button, open } from './support/planning';

// Answer A50: a chapter starts in the currency of its home country, said once as the chapter is
// started, and no longer in Danish kroner whatever the chapter. A short name is taken for good, so
// every chapter here has one of its own, as in story 2.2's spec.
const create = (page: Page, country?: string) => {
  const slug = `gamma-${freshMark()}`;
  const home = country === undefined ? [] : ['--country', country];
  const lead = ['--lead', `${slug}.lead@nucleate.test`];
  return run(page, ['pnpm', 'chapter:create', '--name', 'Gamma', '--slug', slug, ...home, ...lead]);
};

/** What a step is about, scrolled into the window as a person scrolls to it, and named for the film. */
async function shown(thing: Locator) {
  await thing.scrollIntoViewIfNeeded();
  return closeUp(thing);
}

test('The command takes a chapter’s home country and says the currency it starts in', async ({
  page,
}) => {
  await openEvidencePage(page, 'pnpm chapter:create --country');
  await test.step('At home in Sweden, Gamma starts in SEK', async () => {
    const { exitCode, output } = await create(page, 'SE');
    expect(exitCode).toBe(0);
    expect(output).toContain('It starts in SEK, the currency of its home country (SE).');
  });
  await test.step('At home in Denmark, in DKK', async () => {
    await openEvidencePage(page, 'A chapter at home in Denmark');
    const { exitCode, output } = await create(page, 'dk');
    expect(exitCode).toBe(0);
    expect(output).toContain('It starts in DKK, the currency of its home country (DK).');
  });
  await test.step('A home country that is none starts no chapter', async () => {
    await openEvidencePage(page, 'A home country the app does not know');
    // The last is one letter that capitals would make two of, and South Sudan's code.
    for (const none of ['Sweden', 'ZZ', 'ß']) {
      const { exitCode, output } = await create(page, none);
      expect(exitCode).toBe(1);
      expect(output).toContain(
        'No chapter was started. A home country is said as its two-letter code',
      );
      expect(output).not.toContain('Created');
    }
  });
  await test.step('Nor does a command that names none', async () => {
    await openEvidencePage(page, 'No home country');
    const { exitCode, output } = await create(page);
    expect(exitCode).toBe(1);
    expect(output).toContain('--country <two letters>');
    expect(output).not.toContain('Created');
  });
});

test('A chapter started in Sweden asks its lead and its members for amounts in SEK', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' }, 'SE');
  const title = 'Open lab evening';

  await test.step('Its lead finds SEK in the settings, and no limit set', async () => {
    await page.goto(`/${gamma.slug}/settings`);
    await expect(await shown(page.getByLabel('Event budget currency'))).toHaveValue('SEK');
    const limit = page.getByRole('textbox', { name: 'Second approval above (SEK)' });
    await expect(await shown(limit)).toHaveValue('');
  });
  await test.step('A member who proposes an event is asked for an estimate in SEK', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/events/proposals/new`);
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.getByLabel('Goal', { exact: true }).fill('Show the lab to new volunteers.');
    await page.getByLabel('Who is it for?').fill('New volunteers');
    await page.getByLabel('Rough date').fill('2028-04-15');
    await page.getByLabel('What does it need?').fill('A meeting room');
    const estimate = page.getByLabel('Budget estimate (SEK)');
    await estimate.fill('125.50');
    await expect(closeUp(estimate)).toHaveValue('125.50');
  });
  await test.step('The proposal keeps its estimate in SEK', async () => {
    await button(page, 'Submit proposal').click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(closeUp(page.getByText(/^SEK\s125\.50$/))).toBeVisible();
  });
  await test.step('With no limit set, it still takes two leads to approve it', async () => {
    await gamma.signInAs('greta');
    await open(page, gamma, title);
    await expect(page.getByText(/^SEK\s125\.50$/)).toBeVisible();
    await button(page, 'Approve proposal').click();
    const waiting = page.getByText('Awaiting a second lead', { exact: true }).last();
    await expect(await shown(waiting)).toBeVisible();
  });
});

test('A chapter whose home currency is newer than the browser lists works in it all the same', async ({
  page,
}) => {
  // Zimbabwe's currency is of 2024. The browsers of this suite do not list it among the
  // currencies they know, and neither does the Worker; a chapter at home there starts in it.
  const gamma = await gammaWith(page, { carl: 'member' }, 'ZW');
  const title = 'Open lab evening';
  const currency = page.getByLabel('Event budget currency');
  const limit = page.getByRole('textbox', { name: 'Second approval above (ZWG)' });
  const saved = page.getByText('No changes to save.', { exact: true });

  await test.step('Its lead finds ZWG chosen in the settings', async () => {
    await page.goto(`/${gamma.slug}/settings`);
    await expect(await shown(currency)).toHaveValue('ZWG');
    await expect(currency.getByRole('option', { name: 'ZWG' })).toHaveCount(1);
    await expect(limit).toBeVisible();
  });
  await test.step('She sets a limit in ZWG and saves it', async () => {
    await (await shown(limit)).fill('100');
    await button(page, 'Save changes').click();
    await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible();
    await expect(saved).toBeVisible();
  });
  await test.step('She chooses another currency, then the chapter’s own again, and saves a limit', async () => {
    await currency.selectOption('EUR');
    await expect(page.getByRole('textbox', { name: 'Second approval above (EUR)' })).toBeVisible();
    await currency.selectOption('ZWG');
    await limit.fill('200');
    await button(page, 'Save changes').click();
    await expect(saved).toBeVisible();
    await shown(saved);
    await page.reload();
    await expect(currency).toHaveValue('ZWG');
    await expect(await shown(limit)).toHaveValue('200');
  });
  await test.step('A member’s estimate is asked for and kept in ZWG', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/events/proposals/new`);
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.getByLabel('Goal', { exact: true }).fill('Show the lab to new volunteers.');
    await page.getByLabel('Who is it for?').fill('New volunteers');
    await page.getByLabel('Rough date').fill('2028-04-15');
    await page.getByLabel('What does it need?').fill('A meeting room');
    await closeUp(page.getByLabel('Budget estimate (ZWG)')).fill('125.50');
    await button(page, 'Submit proposal').click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(closeUp(page.getByText(/^ZWG\s125\.50$/))).toBeVisible();
  });
});
