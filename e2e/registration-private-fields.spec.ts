import { outboxSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

for (const view of ['lead invitations', 'unfinished welcome'] as const) {
  test(`${view} keeps registration details and the edit for its verified author @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page, { nora: 'member' });
    const email = 'guest.' + chapter.slug + '@nucleate.test';
    await chapter.send(
      'POST',
      chapter.at + '/invitations',
      { people: [{ email, role: 'member' }] },
      201,
    );
    await page.goto('/' + chapter.slug + '/invitations');
    const reference = await page.getByText(/^Registration [a-f0-9-]+$/i).innerText();
    if (view === 'unfinished welcome') {
      const outbox = await page.request.get('/api/demo/outbox?to=' + email, {
        headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
      });
      const href = outboxSchema.parse(await outbox.json())[0]?.link;
      if (!href) throw new Error('Missing demo invitation');
      await page.context().clearCookies();
      await page.goto(href);
      await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    }
    const field =
      view === 'lead invitations'
        ? page.getByLabel('Email addresses')
        : page.getByRole('textbox', { name: 'Name', exact: true });
    const privateEdit = view === 'lead invitations' ? 'another.guest' : 'Guest Example';
    const address = page.getByText(email, { exact: view === 'lead invitations' });
    const match = page.getByText(reference, { exact: true });
    await expect(address).toBeVisible();
    await expect(match).toBeVisible();
    await field.fill(privateEdit);
    const url = chapter.at + (view === 'lead invitations' ? '/invitations' : '/me');
    const covered = async () => {
      await expect(address).toHaveCount(0);
      await expect(match).toHaveCount(0);
      await expect(field).toHaveCount(0);
    };
    await returnToMemberTab(page, {
      url,
      covered,
      afterRelease: async () => {
        await expect(field).toHaveValue(privateEdit);
        await expect(field).toBeFocused();
        await expect(match).toBeVisible();
      },
    });
    await returnToMemberTab(page, {
      url,
      covered,
      switchAccount: () => chapter.signInAs('nora'),
      afterRelease: async () => {
        await expect(page.getByRole('link', { name: 'Reload page' }).first()).toBeVisible();
        await covered();
      },
    });
  });
}

test('a saved profile and its private edit stay with the verified member across a tab return @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { nora: 'member' });
  await page.goto('/' + chapter.slug + '/profile');
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toHaveValue('Greta Example');
  await name.fill('Greta Example draft');
  const covered = () => expect(name).toHaveCount(0);
  await returnToMemberTab(page, {
    url: chapter.at + '/me',
    covered,
    afterRelease: async () => {
      await expect(name).toHaveValue('Greta Example draft');
      await expect(name).toBeFocused();
    },
  });
  await returnToMemberTab(page, {
    url: chapter.at + '/me',
    covered,
    switchAccount: () => chapter.signInAs('nora'),
    afterRelease: async () => {
      await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();
      await covered();
    },
  });
});

test('an account-change announcement retires the foreground profile receipt @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { nora: 'member' });
  await page.goto('/' + chapter.slug + '/profile');
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toHaveValue('Greta Example');
  const read = await holdMemberResponse(page, chapter.at + '/me', 'GET', { beforeCommit: true });
  try {
    await chapter.signInAs('nora');
    await page.evaluate(() => {
      const session = new BroadcastChannel('nucleate-session-changed');
      session.postMessage(null);
      session.close();
    });
    await expect(name).toHaveCount(0);
    await read.held;
    read.release();
    await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();
    await expect(name).toHaveCount(0);
  } finally {
    await read.remove();
  }
});
