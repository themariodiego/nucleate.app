import { newProposalSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { desktop } from '../scripts/lib/screens.mjs';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { fillProposal, form, title } from './support/proposals';

const url = '/api/c/alpha/proposals';

test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.project.name === 'verify') await page.setViewportSize(desktop.viewport);
});

test('Returning to a private draft keeps the unsaved value, field and selection when storage refuses writes @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await page.addInitScript(() => {
    const sessionWrite = sessionStorage.setItem.bind(sessionStorage);
    const localWrite = localStorage.setItem.bind(localStorage);
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('proposal:')) throw new DOMException('Storage full', 'QuotaExceededError');
      (this === sessionStorage ? sessionWrite : localWrite)(key, value);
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

for (const [outcome, expectation] of [
  ['failed', 'keeps a refused write in its owner’s draft for retry'],
  ['lost acknowledgement', 'retries a committed write whose acknowledgement was lost'],
  ['retry verification', 'keeps the failure until the owner can verify again'],
  ['edited', 'discards the failure after an edit'],
  ['another member', 'hides the failure and draft from a replacement member'],
] as const) {
  test(`A delayed proposal submission ${expectation} @phone`, async ({ page, as }) => {
    await as('alpha.member2');
    const field = page.getByLabel('Title', { exact: true });
    const alert = page
      .getByRole('alert')
      .filter({ hasText: 'The submission could not be confirmed' });
    await fillProposal(page, true);
    const lostAcknowledgement = outcome === 'lost acknowledgement';
    const write = await holdMemberResponse(
      page,
      url,
      'POST',
      lostAcknowledgement ? { status: 503 } : { refuseBeforeCommit: 503 },
    );
    const posted = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith(url),
    );
    const submit = page.getByRole('button', { name: 'Submit proposal' });
    await submit.press('Enter');
    const { id } = newProposalSchema.parse((await posted).postDataJSON());
    await write.held;
    await returnToMemberTab(page, {
      url,
      ...(outcome === 'retry verification' && { verificationStatus: 503 }),
      ...(outcome === 'another member' && {
        switchAccount: { name: 'Agnes Example', chapter: 'alpha' },
      }),
      covered: async () => {
        await expect(field).toHaveCount(0);
        await expect(alert).toHaveCount(0);
      },
      whileHeld: async () => {
        if (outcome !== 'edited') {
          write.release();
          await write.delivered;
        }
      },
    });
    if (outcome === 'another member') {
      const reload = page.getByRole('button', { name: 'Reload page' });
      await expect(reload).toBeVisible();
      await expect(alert).toHaveCount(0);
      await reload.click();
      await expect(field).toHaveValue('');
      await expect(alert).toHaveCount(0);
      return;
    }
    if (outcome === 'retry verification') {
      const retry = page.getByRole('button', { name: 'Try again' });
      await expect(retry).toBeVisible();
      await expect(field).toHaveCount(0);
      await retry.click();
    }
    await expect(field).toHaveValue(title);
    if (outcome === 'edited') {
      await field.fill('Edited while the previous submission was pending');
      write.release();
      await write.delivered;
      await expect(alert).toHaveCount(0);
    } else {
      await expect(alert).toBeVisible();
      const detail = `${url}/${id}`;
      expect((await page.request.get(detail)).status()).toBe(lostAcknowledgement ? 200 : 404);
      await submit.press('Enter');
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await expect(page).toHaveURL(form.replace('/new', '/' + id));
      expect((await page.request.get(detail)).status()).toBe(200);
    }
  });
}
