import { outboxSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { ownPage } from './support/gamma';
import { denials, endAccess, inbox, inboxForRefusal, mention } from './support/inbox';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

const openPath = '**/notifications/*/read';
const bellOf = (page: Page) =>
  page.getByRole('banner').getByRole('link', { name: /Notifications/ });
const receipts = (page: Page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage).filter((key) => key.startsWith('notification-read:')),
  );

function signOutOnRequest(page: Page) {
  return {
    beforeFirstFetch: async () => {
      expect((await page.request.delete('/api/session', { headers: ownPage() })).status()).toBe(
        204,
      );
    },
  };
}

async function signInAgain(other: Page, email: string) {
  const sent = await other.request.post('/api/sign-in/links', {
    headers: ownPage(),
    data: { email },
  });
  expect(sent.status()).toBe(204);
  const box = await other.request.get('/api/demo/outbox?to=' + encodeURIComponent(email), {
    headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
  });
  const link = outboxSchema
    .parse(await box.json())
    .find((mail) => new URL(mail.link).pathname === '/sign-in');
  if (!link) throw new Error('The synthetic member received no sign-in link');
  await other.goto(link.link);
  await other.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(other).toHaveURL(/\/home$/);
}

for (const denial of ['signed out', 'replaced', 'removed'] as const) {
  test(`opening a notice covers the matching bell when the recipient is ${denial} @phone`, async ({
    page,
    browser,
  }) => {
    const visit = await inboxForRefusal(page, denial);
    const { chapter, list, lead } = visit;
    const bell = bellOf(page);
    await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
    await expect(page.getByRole('checkbox', { name: 'Mentions' })).toBeChecked();
    const actor = await browser.newContext({ storageState: lead });
    const count = await holdMemberResponse(page, chapter.at + '/notifications/count', 'GET');
    const rows = await holdMemberResponse(page, chapter.at + '/notifications?unread=1', 'GET');
    const opening = await holdMemberResponse(page, openPath, 'POST', { beforeCommit: true });
    const membership = await holdMemberResponse(
      page,
      chapter.at + '/notifications/preferences',
      'GET',
      { beforeCommit: true },
    );
    try {
      const [task] = await chapter.kept().then((answer) => answer.tasks);
      if (!task) throw new Error('Missing task');
      await mention(actor.request, visit, task.id);
      expect(await count.held).toBe(200);
      await rows.held;
      if (denial === 'replaced') await chapter.signInAs('greta');
      await list.getByRole('link').first().press('Enter');
      await opening.held;
      if (denial === 'removed') await bell.focus();
      await endAccess(page, actor.request, visit, denial);
      const answer = page.waitForResponse(
        (r) => r.url().endsWith('/read') && r.request().method() === 'POST',
      );
      opening.release();
      expect((await answer).status()).toBe(denials[denial]);
      if (denial === 'removed') {
        // This individual item's 404 leaves the prior access decision intact until a bound read answers.
        await membership.held;
        await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
        await expect(page.getByRole('link', { name: 'View chapter access' })).toHaveCount(0);
        membership.release();
      }
      const failed = page.getByRole('heading', { name: 'This notification could not be opened' });
      await expect(failed).toBeVisible();
      const action =
        denial === 'replaced'
          ? page.getByRole('button', { name: 'Reload page' })
          : page.getByRole('link', {
              name: denial === 'removed' ? 'View chapter access' : 'Sign in again',
            });
      await expect(action).toBeVisible();
      await expect(bell).toHaveAccessibleName('Notifications');
      if (denial === 'removed') await expect(bell).toBeFocused();
      else {
        await expect(failed).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(action).toBeFocused();
      }
      count.release();
      await count.delivered;
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await expect(bell).toHaveAccessibleName('Notifications');
      expect(await receipts(page)).toEqual([]);
      await action.press('Enter');
      if (denial === 'replaced') await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
      else
        await expect(
          page.getByRole('heading', {
            name: denial === 'removed' ? 'You are not in a chapter' : 'Sign in to your chapter',
          }),
        ).toBeVisible();
    } finally {
      await Promise.all([
        count.remove(),
        rows.remove(),
        membership.remove(),
        opening.remove(),
        actor.close(),
      ]);
    }
  });
}

test('a missing notice leaves the verified recipient’s other notices available @phone', async ({
  page,
}) => {
  const { chapter, list, url } = await inbox(page);
  const href = await list.getByRole('link').first().getAttribute('href');
  if (!href) throw new Error('Missing notice address');
  const address = new URL(href, page.url());
  address.pathname = url + '/missing-notice';
  const expired = page.getByText('This notification has expired or is no longer available.');
  const recover = page.getByRole('main').getByRole('link', { name: 'Open Notifications' });
  const membership = await holdMemberResponse(
    page,
    chapter.at + '/notifications/preferences',
    'GET',
    { status: 503 },
  );
  try {
    await page.goto(address.href);
    await membership.held;
    await expect(expired).toHaveCount(0);
    await expect(recover).toHaveCount(0);
    membership.release();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(recover).toHaveCount(0);
  } finally {
    await membership.remove();
  }
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(expired).toBeVisible();
  await expect(recover).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  const bell = bellOf(page);
  await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
  expect(await receipts(page)).toEqual([]);
  await recover.press('Enter');
  await expect(page).toHaveURL(url);
  await expect(list.getByRole('link')).toHaveCount(2);
});

for (const returnTo of ['same form', 'reopened form'] as const) {
  test(`a preference refusal from before sign-in cannot cover the ${returnTo} for the same member @phone`, async ({
    page,
  }) => {
    const visit = await inbox(page);
    const pref = page.getByRole('checkbox', { name: 'Mentions' });
    const bell = bellOf(page);
    await expect(pref).toBeChecked();
    const save = await holdMemberResponse(
      page,
      visit.chapter.at + '/notifications/preferences',
      'PUT',
      signOutOnRequest(page),
    );
    try {
      await pref.press('Space');
      expect(await save.held).toBe(401);
      await returnToMemberTab(page, {
        url: visit.chapter.at + '/notifications?unread=1',
        switchAccount: (other) => signInAgain(other, visit.member.email),
        covered: () => expect(pref).toHaveCount(0),
      });
      if (returnTo === 'reopened form') {
        await page.getByRole('link', { name: 'Home', exact: true }).press('Enter');
        await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
        await bell.press('Enter');
      }
      await expect(visit.list.getByRole('link')).toHaveCount(2);
      await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
      await pref.focus();
      save.release();
      await save.delivered;
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await expect(pref).toBeChecked();
      await expect(pref).toBeFocused();
      await expect(pref).not.toHaveAttribute('aria-disabled', 'true');
      await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
      await expect(visit.list.getByRole('link')).toHaveCount(2);
    } finally {
      await save.remove();
    }
  });
}

for (const returnAs of ['replacement', 'new session for the same recipient'] as const) {
  test(`an open crossing a tab visit resolves for the ${returnAs} @phone`, async ({ page }) => {
    const visit = await inbox(page);
    const row = visit.list.getByRole('link').filter({ hasText: 'Prepare the welcome table' });
    const bell = bellOf(page);
    const opening = await holdMemberResponse(
      page,
      openPath,
      'POST',
      returnAs === 'replacement' ? {} : signOutOnRequest(page),
    );
    try {
      await row.press('Enter');
      expect(await opening.held).toBe(returnAs === 'replacement' ? 200 : 401);
      opening.letNewThrough();
      await returnToMemberTab(page, {
        url: visit.chapter.at + '/notifications/count',
        covered: () => expect(bell).toHaveAccessibleName('Notifications'),
        switchAccount:
          returnAs === 'replacement'
            ? () => visit.chapter.signInAs('greta')
            : (other) => signInAgain(other, visit.member.email),
      });
      opening.release();
      await opening.delivered;
      if (returnAs === 'replacement') {
        await expect(
          page.getByRole('heading', { name: 'This notification could not be opened' }),
        ).toBeVisible();
        await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
        await expect(bell).toHaveAccessibleName('Notifications');
        await expect(page).toHaveURL(/\/notifications\//);
        await expect(page.getByRole('heading', { name: 'Prepare the welcome table' })).toHaveCount(
          0,
        );
      } else {
        await expect(
          page.getByRole('heading', { name: 'Prepare the welcome table' }),
        ).toBeVisible();
        await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
        expect(await receipts(page)).toHaveLength(1);
      }
    } finally {
      await opening.remove();
    }
  });
}

test('a previous successful preference response cannot overwrite the newly verified saved value @phone', async ({
  page,
}) => {
  const visit = await inbox(page);
  const pref = page.getByRole('checkbox', { name: 'Mentions' });
  const path = visit.chapter.at + '/notifications/preferences';
  const saved = await holdMemberResponse(page, path, 'PUT');
  try {
    await pref.press('Space');
    expect(await saved.held).toBe(200);
    await returnToMemberTab(page, {
      url: visit.chapter.at + '/notifications?unread=1',
      covered: () => expect(pref).toHaveCount(0),
      switchAccount: async (other) => {
        expect((await other.request.delete('/api/session', { headers: ownPage() })).status()).toBe(
          204,
        );
        await signInAgain(other, visit.member.email);
        const current = await other.request.put(path, {
          headers: { ...ownPage(), 'X-Expected-Member': visit.member.id },
          data: { kind: 'mention', enabled: true },
        });
        expect(current.status()).toBe(200);
      },
    });
    await expect(visit.list.getByRole('link')).toHaveCount(2);
    const read = await holdMemberResponse(page, path, 'GET');
    try {
      saved.release();
      await read.held;
      await expect(pref).not.toHaveAttribute('aria-disabled', 'true');
      await expect(pref).toBeChecked();
      read.release();
      await read.delivered;
      await expect(pref).toBeChecked();
    } finally {
      await read.remove();
    }
  } finally {
    await saved.remove();
  }
});

test('a rejected open from an abandoned entry cannot cover the same member’s fresh inbox @phone', async ({
  page,
}) => {
  const visit = await inbox(page);
  const bell = bellOf(page);
  const opening = await holdMemberResponse(page, openPath, 'POST', signOutOnRequest(page));
  try {
    await visit.list.getByRole('link').first().press('Enter');
    expect(await opening.held).toBe(401);
    await page.goBack();
    await expect(page).toHaveURL(visit.url);
    await returnToMemberTab(page, {
      url: visit.chapter.at + '/notifications?unread=1',
      covered: () => expect(visit.list).toHaveCount(0),
      switchAccount: (other) => signInAgain(other, visit.member.email),
    });
    await expect(visit.list.getByRole('link')).toHaveCount(2);
    await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
    await bell.focus();
    opening.release();
    await opening.delivered;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(bell).toBeFocused();
    await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
    await expect(visit.list.getByRole('link')).toHaveCount(2);
    expect(await receipts(page)).toEqual([]);
  } finally {
    await opening.remove();
  }
});

test('leaving an opening while its fresh session is being checked does not send a new receipt @phone', async ({
  page,
}) => {
  const visit = await inbox(page);
  const bell = bellOf(page);
  const pref = page.getByRole('checkbox', { name: 'Mentions' });
  const opening = await holdMemberResponse(page, openPath, 'POST', signOutOnRequest(page));
  try {
    await visit.list.getByRole('link').first().press('Enter');
    expect(await opening.held).toBe(401);
    opening.letNewThrough();
    await returnToMemberTab(page, {
      url: visit.chapter.at + '/notifications/count',
      covered: () => expect(bell).toHaveAccessibleName('Notifications'),
      switchAccount: (other) => signInAgain(other, visit.member.email),
    });
    const verification = await holdMemberResponse(
      page,
      visit.chapter.at + '/notifications/preferences',
      'GET',
    );
    try {
      opening.release();
      expect(await verification.held).toBe(200);
      await page.goBack();
      await expect(page).toHaveURL(visit.url);
      await expect(visit.list.getByRole('link')).toHaveCount(2);
      verification.release();
      await verification.delivered;
      await expect(pref).toBeChecked();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
      expect(await receipts(page)).toEqual([]);
      const count = await visit.chapter.send('GET', visit.chapter.at + '/notifications/count');
      await expect(count.json()).resolves.toEqual({ count: 2 });
    } finally {
      await verification.remove();
    }
  } finally {
    await opening.remove();
  }
});

test('an older missing notice must wait for the returning session’s own verification @phone', async ({
  page,
}) => {
  const { chapter, list, url } = await inbox(page);
  const href = await list.getByRole('link').first().getAttribute('href');
  if (!href) throw new Error('Missing notice address');
  const address = new URL(href, page.url());
  address.pathname = url + '/missing-notice';
  const verification = chapter.at + '/notifications/preferences';
  const old = await holdMemberResponse(page, verification, 'GET');
  const expired = page.getByText('This notification has expired or is no longer available.');
  const recover = page.getByRole('main').getByRole('link', { name: 'Open Notifications' });
  try {
    await page.goto(address.href);
    expect(await old.held).toBe(200);
    old.letNewThrough();
    const fresh = await holdMemberResponse(page, verification, 'GET');
    try {
      await returnToMemberTab(page, {
        url: chapter.at + '/notifications/count',
        switchAccount: () => chapter.signInAs('greta'),
        covered: async () => {
          await expect(expired).toHaveCount(0);
          await expect(recover).toHaveCount(0);
        },
        whileHeld: async () => {
          old.release();
          await old.delivered;
          // Keep the bell's own denial held. Only this entry's new verification may settle it.
          const result = await Promise.race([fresh.held, expired.waitFor().then(() => 'expired')]);
          expect(result).toBe(412);
          await expect(recover).toHaveCount(0);
          fresh.release();
          await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
        },
      });
      await expect(recover).toHaveCount(0);
      expect(await receipts(page)).toEqual([]);
    } finally {
      await fresh.remove();
    }
  } finally {
    await old.remove();
  }
});
