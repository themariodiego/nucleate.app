import { addDays, dateIn, eventDetailSchema, momentOf } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { workshop } from './support/workshop';

const zone = 'America/Los_Angeles';
test.use({ timezoneId: zone });
async function reminder(page: Page, place: string) {
  const chapter = await workshop(page);
  await chapter.visit('nora');
  await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
  await expect(page.getByText('You’re going.')).toBeVisible();
  const start = await page.locator('main time').first().getAttribute('datetime');
  const due = momentOf(addDays(dateIn(new Date(start ?? ''), zone), -1), 9, zone);
  await page.goto('/' + chapter.slug + '/' + place);
  const preference = page.getByRole('checkbox', { name: 'Mentions' });
  if (place === 'notifications') await preference.focus();
  const clock = await page.request.post('/api/demo/c/' + chapter.slug + '/mail-at', {
    headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
    data: { at: due.toISOString() },
  });
  expect(clock.status()).toBe(204);
  const notice = page.getByRole('link', { name: /Event tomorrow.*Chapter workshop/ });
  return { chapter, notice };
}

for (const place of ['home', 'notifications']) {
  test(`the signed-in recipient sees their reminder and unread count on ${place} @phone`, async ({
    page,
  }) => {
    const { chapter, notice } = await reminder(page, place);
    const preference = page.getByRole('checkbox', { name: 'Mentions' });
    const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
    await expect(notice).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    if (place === 'notifications') await expect(preference).toBeFocused();
    const url = chapter.at + '/notifications' + (place === 'home' ? '' : '?unread=1');
    const covered = async () => {
      await expect(notice).toHaveCount(0);
      await expect(bell).toHaveAccessibleName('Notifications');
    };
    async function returnWithCount(changeAccount = false) {
      const count = await holdMemberResponse(page, chapter.at + '/notifications/count', 'GET');
      try {
        await returnToMemberTab(page, {
          url,
          covered,
          ...(changeAccount && { switchAccount: () => chapter.signInAs('carl') }),
        });
      } finally {
        await count.remove();
      }
    }
    await notice.focus();
    await returnWithCount();
    await expect(notice).toBeFocused();
    await expect(notice).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
    await returnWithCount(true);
    await covered();
    await expect(page.getByRole('link', { name: 'Reload page' })).toBeFocused();
    await page.reload();
    await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
    await expect(notice).toHaveCount(0);
  });
}

test('an event reminder restores the verified member’s Cancel signup control @phone', async ({
  page,
}) => {
  const { chapter, notice } = await reminder(page, 'home');
  await notice.press('Enter');
  const cancel = page.getByRole('button', { name: 'Cancel signup' });
  await cancel.focus();
  await returnToMemberTab(page, {
    url: chapter.at + '/notifications/preferences',
    covered: () => expect(cancel).toHaveCount(0),
    afterRelease: () => expect(cancel).toBeFocused(),
  });
  await cancel.press('Enter');
  await expect(page.getByRole('button', { name: 'Sign up', exact: true })).toBeVisible();
});

for (const outcome of ['committed', 'reply lost', 'refused'] as const) {
  test(`a ${outcome} preference save is reconciled after the recipient returns @phone`, async ({
    page,
  }) => {
    const chapter = await workshop(page);
    await chapter.visit('nora');
    await page.goto('/' + chapter.slug + '/notifications');
    const pref = page.getByRole('checkbox', { name: 'Mentions' });
    await expect(pref).toBeChecked();
    const held = await holdMemberResponse(
      page,
      chapter.at + '/notifications/preferences',
      'PUT',
      outcome === 'refused'
        ? { refuseBeforeCommit: 503 }
        : { beforeCommit: true, ...(outcome === 'reply lost' && { status: 503 }) },
    );
    try {
      await pref.press('Space');
      await held.held;
      await returnToMemberTab(page, {
        url: chapter.at + '/notifications?unread=1',
        covered: () => expect(pref).toHaveCount(0),
      });
      await expect(pref).toBeFocused();
      // Keep interception installed until the real post-write GET returns. Removing Chromium's
      // last handler while that request starts can leave the request pending in the test browser.
      held.release();
      await expect(pref).not.toHaveAttribute('aria-disabled', 'true');
      await expect(pref).toBeChecked({ checked: outcome === 'refused' });
      if (outcome === 'refused')
        await expect(page.getByRole('alert')).toContainText(/save|change/i);
    } finally {
      await held.remove();
    }
    await page.reload();
    await expect(pref).toBeChecked({ checked: outcome === 'refused' });
  });
}

test('a successor does not receive a preference action pending in the first recipient’s tab @phone', async ({
  page,
}) => {
  const chapter = await workshop(page);
  await chapter.visit('nora');
  await page.goto('/' + chapter.slug + '/notifications');
  const pref = page.getByRole('checkbox', { name: 'Mentions' });
  await expect(pref).toBeChecked();
  const held = await holdMemberResponse(page, chapter.at + '/notifications/preferences', 'PUT', {
    beforeCommit: true,
  });
  try {
    await pref.press('Space');
    await held.held;
    await returnToMemberTab(page, {
      url: chapter.at + '/notifications?unread=1',
      covered: () => expect(pref).toHaveCount(0),
      switchAccount: () => chapter.signInAs('carl'),
    });
    await expect(page.getByRole('link', { name: 'Reload page' })).toBeFocused();
  } finally {
    await held.remove();
  }
  await expect(pref).toHaveCount(0);
  await page.reload();
  await expect(pref).toBeChecked();
});

test('reopening Notifications before a preference receipt settles refreshes the new form @phone', async ({
  page,
}) => {
  const chapter = await workshop(page);
  await chapter.visit('nora');
  await page.goto('/' + chapter.slug + '/notifications');
  const pref = page.getByRole('checkbox', { name: 'Mentions' });
  await expect(pref).toBeChecked();
  const held = await holdMemberResponse(page, chapter.at + '/notifications/preferences', 'PUT', {
    beforeCommit: true,
  });
  try {
    await pref.press('Space');
    await held.held;
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
    await page
      .getByRole('banner')
      .getByRole('link', { name: /Notifications/ })
      .click();
    await expect(pref).toBeChecked();
    await pref.focus();
    // Keep routing in place until the new form's post-commit read reaches the browser.
    const refreshed = page.waitForResponse(
      (reply) =>
        reply.request().method() === 'GET' &&
        new URL(reply.url()).pathname === chapter.at + '/notifications/preferences',
    );
    held.release();
    expect((await refreshed).status()).toBe(200);
    await expect(pref).not.toBeChecked();
    await expect(pref).toBeFocused();
  } finally {
    await held.remove();
  }
});

for (const outcome of [
  'before commit',
  'committed with lost reply',
  'saved after return',
  'replaced',
] as const) {
  test(`a Home reminder cancellation ${outcome} stays with its verified member @phone`, async ({
    page,
  }) => {
    const { chapter, notice } = await reminder(page, 'home');
    await notice.press('Enter');
    const cancel = page.getByRole('button', { name: 'Cancel signup' });
    const event = '/api/c' + chapter.path;
    const held = await holdMemberResponse(
      page,
      event + '/signup',
      'PUT',
      outcome === 'before commit'
        ? { refuseBeforeCommit: 503 }
        : outcome === 'saved after return'
          ? { beforeCommit: true }
          : { status: 503 },
    );
    const checked = page.getByRole('alert').filter({ hasText: 'We checked your signup again.' });
    try {
      await cancel.press('Enter');
      const uncommitted = outcome === 'before commit' || outcome === 'saved after return';
      expect(await held.held).toBe(uncommitted ? undefined : 200);
      const saved = await chapter.send('GET', event);
      expect(eventDetailSchema.parse(await saved.json()).signup).toBe(
        uncommitted ? 'confirmed' : null,
      );
      await returnToMemberTab(page, {
        url: chapter.at + '/notifications/preferences',
        ...(outcome === 'replaced' && { switchAccount: () => chapter.signInAs('carl') }),
        covered: async () => {
          await expect(cancel).toHaveCount(0);
          await expect(checked).toHaveCount(0);
        },
      });
      held.release();
      await held.delivered;
      if (outcome === 'replaced') {
        await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
        await expect(checked).toHaveCount(0);
        await page.goto('about:blank');
        await page.goto(chapter.path);
        await expect(page.getByRole('button', { name: 'Sign up', exact: true })).toBeVisible();
        await expect(checked).toHaveCount(0);
      } else {
        if (outcome === 'saved after return')
          await expect(page.getByText('Your signup was cancelled.')).toBeVisible();
        else await expect(checked).toBeVisible();
        await expect(
          outcome === 'before commit'
            ? cancel
            : page.getByRole('button', { name: 'Sign up', exact: true }),
        ).toBeEnabled();
      }
    } finally {
      await held.remove();
    }
  });
}

test('an expired event reminder saved from Home offers its recipient the inbox @phone', async ({
  page,
}) => {
  const { chapter, notice } = await reminder(page, 'home');
  await expect(notice).toBeVisible();
  const address = await notice.evaluate((a: HTMLAnchorElement) => a.href);
  const created = await notice.locator('time').getAttribute('datetime');
  if (!created) throw new Error('The reminder needs its creation time.');
  const expires = new Date(Date.parse(created) + 90 * 86_400_000);
  const tick = await page.request.post('/api/demo/c/' + chapter.slug + '/mail-at', {
    headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
    data: { at: expires.toISOString() },
  });
  expect(tick.status()).toBe(204);
  await expect(notice).toHaveCount(0);
  const tab = await page.context().newPage();
  await tab.goto(address);
  await tab.bringToFront();
  await expect(
    tab.getByText('This notification has expired or is no longer available.'),
  ).toBeVisible();
  await tab.getByRole('link', { name: 'Open Notifications' }).press('Enter');
  await expect(tab).toHaveURL('/' + chapter.slug + '/notifications');
});
