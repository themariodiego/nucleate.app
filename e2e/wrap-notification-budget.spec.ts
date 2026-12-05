import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

async function openFromBell(page: Page) {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  await page.getByLabel('How many came').fill('12');
  await page.getByLabel('What worked').fill('Badges helped people meet.');
  await page.getByLabel('What to change').fill('Open the doors earlier.');
  await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
  await expect(page.getByText('12 people came')).toBeVisible();
  await chapter.signInAs('carl');
  await page.goto('/' + chapter.slug + '/home');
  const wrap = page.getByRole('listitem').filter({ hasText: 'Nora Example wrapped up' });
  await wrap.getByRole('button', { name: /Cheer/ }).click();
  await expect(wrap.getByRole('button', { name: /Cheer/, pressed: true })).toBeVisible();
  await chapter.signInAs('nora');
  await page.reload();
  await page
    .getByRole('banner')
    .getByRole('link', { name: /Notifications/ })
    .click();
  await page.getByRole('link', { name: /cheer.*Chapter workshop/i }).press('Enter');
  await expect(page).toHaveURL(chapter.event + '/crew');
  return chapter;
}

for (const outcome of [
  'refused while away',
  'refused after return',
  'committed with a lost reply',
  'replaced',
] as const) {
  test(`a bell-opened wrap-up reconciles a budget save when ${outcome} @phone`, async ({
    page,
  }) => {
    const chapter = await openFromBell(page);
    const item = page.getByLabel('Budget item');
    const retry = page.getByRole('button', { name: 'Try again' });
    const saved = page.getByRole('button', { name: 'Edit Badges', exact: true });
    const confirmed = page.getByText('Your budget line was added.', { exact: true });
    await item.fill('Badges');
    await page.getByLabel(/^Planned \(/).fill('25');
    await page.getByLabel(/^Spent \(/).fill('15');
    const committed = outcome === 'committed with a lost reply';
    const write = await holdMemberResponse(
      page,
      chapter.url,
      'PUT',
      committed ? { status: 503 } : { refuseBeforeCommit: 503 },
    );
    const settle = async () => {
      write.release();
      await write.delivered;
    };
    let saves = 0;
    page.on('request', (r) => {
      if (r.url().endsWith(chapter.url) && r.method() === 'PUT') saves++;
    });
    try {
      await page.getByRole('button', { name: 'Add budget line' }).press('Enter');
      expect(await write.held).toBe(committed ? 200 : undefined);
      const covered = async () => {
        await expect(item).toHaveCount(0);
        await expect(saved).toHaveCount(0);
        await expect(confirmed).toHaveCount(0);
        await expect(retry).toHaveCount(0);
        await expect(page.getByText('12 people came')).toHaveCount(0);
      };
      await returnToMemberTab(page, {
        url: chapter.at + '/notifications/preferences',
        covered,
        ...(outcome === 'replaced' && { switchAccount: () => chapter.signInAs('carl') }),
        ...(outcome !== 'refused after return' && { whileHeld: settle }),
      });
      if (outcome === 'replaced') {
        await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
        await covered();
      } else if (committed) {
        await expect(confirmed).toBeVisible();
        await expect(retry).toHaveCount(0);
        await page.getByRole('button', { name: 'Continue' }).press('Enter');
        await expect(saved).toHaveCount(1);
        await expect(item).toHaveValue('');
      } else {
        await expect(item).toHaveValue('Badges');
        if (outcome === 'refused after return') await settle();
        await expect(page.getByRole('alert')).toContainText('try again', { ignoreCase: true });
        await expect(saved).toHaveCount(0);
        await retry.press('Enter');
        await expect(saved).toHaveCount(1);
        await expect(item).toHaveValue('');
      }
      expect(saves).toBe(outcome.startsWith('refused') ? 2 : 1);
    } finally {
      await write.remove();
    }
  });
}
