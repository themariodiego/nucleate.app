import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { names } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

for (const [size,width,height] of [['phone',390,844],['desktop',1440,900]] as const) {
for (const skew of [1]) {
  test(`${size} clock ${skew < 0 ? 'behind' : 'ahead'} respects the server’s roster cutoff and focus @phone`, async ({
    page,
  }) => {
    await page.setViewportSize({width,height});
    const chapter = await wrapWorkshop(page, 'day');
    await page.clock.install({ time: new Date(Date.now() + skew * 86_400_000) });
    let reads = 0;
    page.on('request', (request) => {
      if (request.method() === 'GET' && request.url().endsWith(chapter.url)) reads++;
    });
    await chapter.visit('nora');
    const row = page.getByRole('checkbox', { name: names.greta });
    await row.focus();
    await expect(row).toBeFocused();
    // Move the isolated event to its ended state without notifying this open tab.
    await chapter.fixture('?phase=ended');
    const before = reads;
    await page.clock.fastForward(30 * 60_000);
    await expect(row).toBeFocused();
    expect(reads).toBe(before);
    await page.clock.fastForward(31 * 60_000);
    const closed = page.getByRole('status').filter({ hasText: 'Check-in has closed.' });
    await expect(closed).toBeFocused();
    await expect(row).toHaveCount(0);
    await page.screenshot({path:'test-results/design/na-50/'+size+'-check-in-closed.png',scale:'css'});
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('How many came')).toBeFocused();
  });
}

test(size+' another tab’s publication resolves a refused write and releases the owner’s other actions @phone', async ({
  page,
}) => {
  await page.setViewportSize({width,height});
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  await page.getByLabel('What worked').fill('Private account of the event.');
  await page.getByLabel('What to change').fill('Keep more time.');
  const failure = await holdMemberResponse(page, chapter.url, 'PUT', { refuseBeforeCommit: 503 });
  await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
  await failure.held;
  await failure.remove();
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await retry.focus();
  await returnToMemberTab(page, {
    url: chapter.url,
    covered: () => expect(page.getByLabel('What worked')).toHaveCount(0),
    switchAccount: async (other) => {
      await other.goto(chapter.event + '/crew');
      await other.getByLabel('What worked').fill('Published account of the event.');
      await other.getByLabel('What to change').fill('Print more signs.');
      await other.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
      await expect(other.getByText('Published account of the event.')).toBeVisible();
    },
  });
  await expect(retry).toHaveCount(0);
  const retained = page.getByText('Your unpublished draft');
  await expect(retained).toBeFocused();
  await retained.press('Enter');
  await retained.scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-results/design/na-50/'+size+'-wrap-other-publication.png',scale:'css'});
  await expect(page.getByText('What worked: Private account of the event.')).toBeVisible();
  await page.getByRole('button', { name: 'Discard this draft' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Event wrap-up' })).toBeFocused();
  await page.getByRole('button', { name: 'Create checklist tasks' }).press('Enter');
  await expect(page.getByRole('link', { name: 'Prepare the room' })).toBeVisible();
});

}
