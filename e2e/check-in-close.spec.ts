import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { names } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

for (const { receipt, hold, failedBeforeClose, recorded, status } of [
  {
    receipt: 'refused',
    hold: { refuseBeforeCommit: 503 },
    failedBeforeClose: true,
    recorded: 0,
    status: 503,
  },
  { receipt: 'lost', hold: { status: 503 }, failedBeforeClose: true, recorded: 1, status: 503 },
  {
    receipt: 'delayed before commit',
    hold: { beforeCommit: true },
    failedBeforeClose: false,
    recorded: 0,
    status: 409,
  },
  { receipt: 'delayed after commit', hold: {}, failedBeforeClose: false, recorded: 1, status: 200 },
] as const) {
  test(`an attendance write with its reply ${receipt} releases the closed roster @phone`, async ({
    page,
  }) => {
    const chapter = await wrapWorkshop(page, 'day');
    await chapter.visit('nora');
    const tick = page.getByRole('checkbox', { name: names.greta });
    const howMany = page.getByLabel('How many came');
    const worked = page.getByLabel('What worked');
    const retry = page.getByRole('button', { name: 'Try again' });
    const outcome = page
      .getByRole('status')
      .filter({ hasText: 'Check-in closed before your last change was confirmed.' });
    const write = await holdMemberResponse(page, chapter.url, 'PUT', hold);
    const replies: number[] = [];
    page.on('response', (r) => {
      if (r.request().method() === 'PUT' && r.url().endsWith(chapter.url)) replies.push(r.status());
    });
    let writes = 0;
    page.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().endsWith(chapter.url)) writes++;
    });
    try {
      await tick.press('Space');
      const committed = await write.held;
      if (recorded) expect(committed).toBe(200);
      if (failedBeforeClose) {
        write.release();
        await expect(retry).toBeVisible();
        await retry.focus();
      }
      await returnToMemberTab(page, {
        url: chapter.url,
        covered: () => expect(tick).toHaveCount(0),
        switchAccount: () => chapter.fixture('?phase=ended'),
      });
      await expect(outcome).toBeFocused();
      await expect(retry).toHaveCount(0);
      await expect(howMany).toBeEditable();
      await expect(outcome).toContainText(`${recorded} checked in.`);
      await expect(howMany).toHaveValue(String(recorded));
      await page.keyboard.press('Tab');
      await expect(howMany).toBeFocused();
      await worked.fill('Found the room.');
      write.release();
      await write.delivered;
      await expect.poll(() => replies).toEqual([status]);
      await expect(worked).toHaveValue('Found the room.');
      await expect(outcome).toBeVisible();
      expect(writes).toBe(1);
      await returnToMemberTab(page, {
        url: chapter.url,
        covered: () => expect(outcome).toHaveCount(0),
        switchAccount: () => chapter.signInAs('greta'),
      });
      await expect(page.getByRole('link', { name: 'Reopen event' })).toBeVisible();
      await expect(worked).toHaveCount(0);
      await expect(outcome).toHaveCount(0);
    } finally {
      await write.remove();
    }
  });
}
