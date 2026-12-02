import { newProposalSchema } from '@nucleate/shared';
import { desktop } from '../scripts/lib/screens.mjs';
import { changeInOtherTab, holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { fillProposal, form, title } from './support/proposals';

test('A later receipt clears only the submitted draft and keeps the new account on its own screen @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await fillProposal(page);
  const old = await holdMemberResponse(page, '/api/c/alpha/proposals', 'POST');
  await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
  expect(await old.held).toBe(204);
  const other = await page.context().newPage();
  await changeInOtherTab(other, { name: 'Agnes Example', chapter: 'alpha' });
  const reload = page.getByRole('button', { name: 'Reload page' });
  await expect(reload).toBeVisible();
  old.release();
  await old.delivered;
  await expect(page).toHaveURL(form);
  await expect(reload).toBeVisible();
  await reload.click();
  const field = page.getByLabel('Title', { exact: true });
  await expect(field).toHaveValue('');
  await field.fill('A new member’s draft');
  await changeInOtherTab(other, { name: 'Anton Example', chapter: 'alpha' });
  await reload.click();
  await expect(field).toHaveValue('');
  await page.getByRole('link', { name: 'Your proposals' }).click();
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
});

test('Losing access to the chapter during submission hides the old draft and retains it for its owner @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await fillProposal(page);
  // A different chapter’s member is refused before the submission reaches this chapter’s store.
  await as('beta.member2');
  const response = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/alpha/proposals'),
  );
  await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
  expect((await response).status()).toBe(404);
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeFocused();
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
  await as('alpha.member2');
  await page.reload();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);
});

test('A currency change rechecks the proposal owner and leaves the earlier estimate for reference @phone', async ({
  page,
  as,
}) => {
  if (test.info().project.name === 'verify') await page.setViewportSize(desktop.viewport);
  await as('alpha.member2');
  await fillProposal(page, true);
  await page.route('/api/c/alpha/proposals', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({ status: 409, json: { refused: 'currency-changed' } });
    } else {
      const response = await route.fetch();
      const list = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...list, currency: 'JPY' } });
    }
  });
  await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
  const revised = page.getByLabel('Budget estimate (JPY)');
  await expect(revised).toHaveValue('');
  await expect(revised).toHaveAccessibleDescription(/Your draft estimate was 125.50 DKK/);
  await expect(revised).toBeFocused();
  await expect(
    page.getByText('Your draft estimate was 125.50 DKK.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);
});

test('A returned tab clears only the draft confirmed by a delayed submission receipt @phone', async ({
  page,
  as,
}) => {
  for (const editAgain of [false, true]) {
    await as('alpha.member2');
    await fillProposal(page);
    const posted = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/alpha/proposals'),
    );
    const old = await holdMemberResponse(page, '/api/c/alpha/proposals', 'POST');
    await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
    expect(await old.held).toBe(204);
    const ready = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && response.url().endsWith('/alpha/proposals'),
    );
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await ready;
    const field = page.getByLabel('Title', { exact: true });
    await expect(field).toHaveValue(title);
    await field.focus();
    if (editAgain) await field.fill('A new generation of the idea');
    old.release();
    await old.delivered;
    await expect(field).toHaveValue(editAgain ? 'A new generation of the idea' : '');
    const { id } = newProposalSchema.parse((await posted).postDataJSON());
    await expect(page.getByRole('link', { name: 'Open your proposal' })).toHaveAttribute(
      'href',
      `/alpha/events/proposals/${id}`,
    );
    await expect(page.getByRole('status').filter({ hasText: title })).toBeVisible();
    await expect(field).toBeFocused();
  }
});

for (const switched of [false, true]) {
  test(`The list ${switched ? 'keeps a replacement account covered' : 'shows the newly committed proposal'} after the editor closes @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member2');
    await fillProposal(page, true);
    const url = '/api/c/alpha/proposals';
    const posted = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith(url),
    );
    const write = await holdMemberResponse(page, url, 'POST', { beforeCommit: !switched });
    await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
    expect(await write.held).toBe(switched ? 204 : undefined);
    const { id } = newProposalSchema.parse((await posted).postDataJSON());
    const saved = page.locator(`a[href="/alpha/events/proposals/${id}"]`);
    await page.getByRole('link', { name: 'Your proposals' }).press('Enter');
    const create = page.getByRole('link', { name: 'Propose an event', exact: true });
    await expect(create).toBeVisible();
    if (switched) {
      await expect(saved).toBeVisible();
      const other = await page.context().newPage();
      await changeInOtherTab(other, { name: 'Agnes Example', chapter: 'alpha' });
      const reload = page.getByRole('button', { name: 'Reload page' });
      await expect(reload).toBeVisible();
      await reload.focus();
      write.release();
      await write.delivered;
      await expect(reload).toBeFocused();
      await expect(saved).toHaveCount(0);
      await reload.press('Enter');
      await expect(create).toBeVisible();
      await expect(saved).toHaveCount(0);
    } else {
      await expect(saved).toHaveCount(0);
      await create.focus();
      write.release();
      await write.delivered;
      await expect(saved).toHaveText(title);
      await expect(create).toBeFocused();
    }
  });
}

test('A receipt arriving behind the owner check returns the keyboard to the submitted form @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await fillProposal(page, true);
  const url = '/api/c/alpha/proposals';
  const write = await holdMemberResponse(page, url, 'POST', { beforeCommit: true });
  const submit = page.getByRole('button', { name: 'Submit proposal' });
  await submit.press('Enter');
  await write.held;
  await returnToMemberTab(page, {
    url,
    covered: async () => {
      await expect(submit).toHaveCount(0);
    },
    whileHeld: async () => {
      write.release();
      await write.delivered;
    },
  });
  await expect(page.getByRole('link', { name: 'Open your proposal' })).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await expect(submit).toBeFocused();
});
