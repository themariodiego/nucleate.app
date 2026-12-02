import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { fillProposal, title } from './support/proposals';

const url = '/api/c/alpha/proposals';

test('Returning to a private draft keeps the unsaved value, field and selection when storage refuses writes @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('proposal:')) throw new DOMException('Storage full', 'QuotaExceededError');
      write.call(this, key, value);
    };
  });
  await fillProposal(page, true);
  const budget = page.getByLabel('Budget estimate (DKK)');
  await budget.press('Home');
  await budget.press('ArrowRight');
  await budget.press('Shift+ArrowRight');
  await budget.press('Shift+ArrowRight');
  await returnToMemberTab(page, {
    url,
    covered: async () => {
      await expect(budget).toHaveCount(0);
    },
  });
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);
  await expect(budget).toHaveValue('125.50');
  await expect(budget).toBeFocused();
  await page.keyboard.type('8');
  await expect(budget).toHaveValue('18.50');
  await returnToMemberTab(page, {
    url,
    switchAccount: { name: 'Agnes Example', chapter: 'alpha' },
    covered: async () => {
      await expect(budget).toHaveCount(0);
    },
  });
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  await expect(budget).toHaveCount(0);
});

test('A failed submission follows only its requesting draft through the owner check @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  const field = page.getByLabel('Title', { exact: true });
  const alert = page
    .getByRole('alert')
    .filter({ hasText: 'The submission could not be confirmed' });
  for (const edit of [false, true]) {
    await fillProposal(page, true);
    const write = await holdMemberResponse(page, url, 'POST', { status: 503 });
    await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
    await write.held;
    await returnToMemberTab(page, {
      url,
      covered: async () => {
        await expect(field).toHaveCount(0);
        await expect(alert).toHaveCount(0);
      },
      whileHeld: async () => {
        if (!edit) {
          write.release();
          await write.delivered;
        }
      },
    });
    await expect(field).toHaveValue(title);
    if (edit) {
      await field.fill('Edited while the previous submission was pending');
      write.release();
      await write.delivered;
      await expect(alert).toHaveCount(0);
    } else {
      await expect(alert).toBeVisible();
    }
  }
});
