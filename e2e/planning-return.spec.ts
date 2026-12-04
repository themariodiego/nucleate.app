import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { button, editorId, open, submit } from './support/planning';

async function selectText(field: Locator, from: number, to: number) {
  await field.focus();
  await field.evaluate(
    (node, [start, end]) => {
      if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)
        node.setSelectionRange(start ?? 0, end ?? 0, 'backward');
    },
    [from, to],
  );
}

for (const screen of ['proposal decision', 'event draft']) {
  test(
    screen + ' returns to the selected text and continues in tab order @phone',
    async ({ page }) => {
      const gamma = await gammaWith(page, { carl: 'member', nora: 'lead' });
      const decision = screen === 'proposal decision';
      let api: string;
      if (decision) {
        const id = await submit(gamma, 'Where to meet');
        api = gamma.at + '/proposal-reviews/' + id;
        await open(page, gamma, 'Where to meet');
      } else {
        const id = crypto.randomUUID();
        const list = gamma.at + '/event-drafts';
        await gamma.send(
          'POST',
          list,
          { id, title: 'Where to meet', expectedMember: await editorId(gamma) },
          204,
        );
        api = list + '/draft-' + id;
        await page.goto('/' + gamma.slug + '/events/drafts/draft-' + id);
      }
      const field = page.getByLabel(decision ? 'Message to the proposer' : 'Location', {
        exact: true,
      });
      await field.fill('Old room');
      await selectText(field, 0, 3);
      const covered = () => expect(field).toHaveCount(0);
      await returnToMemberTab(page, {
        url: api,
        covered,
        afterRelease: async () => {
          await expect(field).toBeFocused();
          expect(
            await field.evaluate((el) =>
              el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
                ? [el.selectionStart, el.selectionEnd, el.selectionDirection]
                : [],
            ),
          ).toEqual([0, 3, 'backward']);
        },
      });
      await page.keyboard.type('New');
      await expect(field).toHaveValue('New room');
      await page.keyboard.press('Tab');
      await expect(
        decision ? button(page, 'Approve proposal') : page.getByLabel('Who is it for?'),
      ).toBeFocused();
      await field.focus();
      const nav = page.getByRole('link', { name: 'All events', exact: true });
      await returnToMemberTab(page, {
        url: api,
        covered,
        whileHeld: () => nav.focus(),
        afterRelease: () => expect(nav).toBeFocused(),
      });
      await field.focus();
      await returnToMemberTab(page, {
        url: api,
        covered,
        switchAccount: () => gamma.signInAs('nora'),
      });
      await expect(button(page, 'Reload page')).toBeFocused();
      await covered();
      await expect(page.getByText('New room', { exact: true })).toHaveCount(0);
    },
  );
}

const check = (page: Page) => page.getByText('The settings could not be loaded.', { exact: true });

test('verified settings update chapter appearance across a late receipt without replaying its older values @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const api = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const name = page.getByLabel('Chapter name', { exact: true });
  const accent = page.locator('[data-accent]').first();
  await name.fill('First name');
  await page.getByRole('radio', { name: 'Purple' }).check();
  const save = await holdMemberResponse(page, api, 'PATCH');
  try {
    await button(page, 'Save changes').press('Enter');
    expect(await save.held).toBe(200);
    await gamma.signInAs('nora');
    await gamma.send('PATCH', api, { name: 'Latest name', accent: 'blue' });
    await gamma.signInAs('greta');
    await returnToMemberTab(page, {
      url: api,
      covered: () => expect(name).toHaveCount(0),
      afterRelease: async () => {
        await expect(page.getByText(/How Latest name works/)).toBeVisible();
        await expect(accent).toHaveAttribute('data-accent', 'blue');
      },
    });
    save.release();
    await save.delivered;
    await expect(name).toHaveValue('Latest name');
    await expect(accent).toHaveAttribute('data-accent', 'blue');
    await expect(page.getByText(/How Latest name works/)).toBeVisible();
  } finally {
    await save.remove();
  }
});

test('a failed settings check announces recovery, returns the selection and respects navigation @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const api = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const field = page.getByLabel('Second approval above (DKK)');
  await field.fill('120.00');
  await selectText(field, 1, 3);
  const covered = () => expect(field).toHaveCount(0);
  await returnToMemberTab(page, { url: api, covered, verificationStatus: 503 });
  const retry = button(page, 'Try again');
  await expect(page.getByRole('alert')).toHaveText('The settings could not be loaded.');
  await expect(retry).toBeFocused();
  await expect(retry).toHaveAccessibleDescription(/settings could not be loaded/i);
  await retry.press('Enter');
  await expect(field).toBeFocused();
  await page.keyboard.type('45');
  await expect(field).toHaveValue('145.00');
  const nav = button(page, 'More');
  await returnToMemberTab(page, {
    url: api,
    covered,
    verificationStatus: 503,
    whileHeld: () => nav.focus(),
  });
  await expect(check(page)).toBeVisible();
  await expect(nav).toBeFocused();
  const reply = await holdMemberResponse(page, api, 'GET');
  try {
    await retry.press('Enter');
    await reply.held;
    await nav.focus();
    reply.release();
    await reply.delivered;
    await expect(field).toHaveValue('145.00');
    await expect(nav).toBeFocused();
  } finally {
    await reply.remove();
  }
});

test('a returning lead keeps the expanded history row, then its section if that entry is gone @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const api = gamma.at + '/settings';
  const add = async (n: number) => {
    for (let i = 0; i < n; i++) await gamma.send('PATCH', api, { name: 'Change ' + String(i) });
  };
  await add(45);
  await page.goto('/' + gamma.slug + '/settings');
  const rows = page.getByRole('list', { name: 'History' }).getByRole('listitem');
  const older = button(page, 'Show older changes');
  await older.press('Enter');
  await expect(rows).toHaveCount(40);
  const row = rows.nth(20);
  await expect(row).toBeFocused();
  const sentence = await row.locator('p').first().innerText();
  await returnToMemberTab(page, {
    url: api,
    covered: () => expect(rows).toHaveCount(0),
    switchAccount: async () => {
      await gamma.send('PATCH', api, { name: 'Newest change' });
    },
  });
  await expect(rows).toHaveCount(40);
  await expect(rows.filter({ hasText: sentence })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(older).toBeFocused();
  await returnToMemberTab(page, { url: api, covered: () => expect(rows).toHaveCount(0) });
  await expect(older).toBeFocused();
  await older.press('Enter');
  await expect(rows.nth(40)).toBeFocused();
  await returnToMemberTab(page, {
    url: api,
    covered: () => expect(rows).toHaveCount(0),
    switchAccount: () => add(102),
  });
  await expect(page.getByRole('heading', { name: 'History' })).toBeFocused();
});

test('a settled settings confirmation disappears when its lead leaves the tab @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const api = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const name = page.getByLabel('Chapter name', { exact: true });
  await name.fill('Gamma meeting');
  await button(page, 'Save changes').press('Enter');
  const toast = page.getByText('Settings saved.', { exact: true });
  await expect(toast).toBeVisible();
  await returnToMemberTab(page, {
    url: api,
    covered: async () => {
      await expect(name).toHaveCount(0);
      expect(await toast.count()).toBe(0);
    },
    switchAccount: () => gamma.signInAs('nora'),
  });
  await expect(button(page, 'Reload page')).toBeVisible();
  await expect(toast).toHaveCount(0);
});

test('the returning settings lead can continue from defaults, a currency menu and a radio @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const api = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const name = page.getByLabel('Chapter name', { exact: true });
  await expect(name).toHaveValue('Gamma');
  const revisit = async (field: Locator) => {
    await returnToMemberTab(page, {
      url: api,
      covered: () => expect(field).toHaveCount(0),
      afterRelease: () => expect(field).toBeFocused(),
    });
  };
  await selectText(name, 2, 2);
  await revisit(name);
  await page.keyboard.type('m');
  await expect(name).toHaveValue('Gammma');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Time zone', { exact: true })).toBeFocused();
  const blue = page.getByRole('radio', { name: 'Blue', exact: true });
  await blue.check();
  await revisit(blue);
  await expect(blue).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Purple', exact: true })).toBeChecked();
  const currency = page.getByLabel('Event budget currency');
  await currency.focus();
  await revisit(currency);
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Second approval above (DKK)')).toBeFocused();
});

test('a refusal from an earlier settings visit preserves reverified access and a newer unsent edit @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const api = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const name = page.getByLabel('Chapter name', { exact: true });
  await name.fill('Submitted by Greta');
  const previous = await holdMemberResponse(page, api, 'PATCH', { refuseBeforeCommit: 403 });
  try {
    await button(page, 'Save changes').press('Enter');
    await previous.held;
    await name.fill('Later by Greta');
    await selectText(name, 0, 5);
    await returnToMemberTab(page, {
      url: api,
      covered: () => expect(name).toHaveCount(0),
      afterRelease: () => expect(name).toBeFocused(),
    });
    previous.release();
    await previous.delivered;
    await expect(button(page, 'Save changes')).not.toHaveAttribute('aria-busy', 'true');
    await expect(name).toBeFocused();
    await page.keyboard.type('Meetup');
    await expect(name).toHaveValue('Meetup by Greta');
    await expect(page.getByText(/How Gamma works/)).toBeVisible();
    await button(page, 'Save changes').press('Enter');
    await expect(page.getByText(/How Meetup by Greta works/)).toBeVisible();
  } finally {
    await previous.remove();
  }
});
