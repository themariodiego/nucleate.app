import { changeInOtherTab, holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';

const path = '/alpha/events/alpha-welcome';
// Fix the order at the server boundary: the tab has chosen the action before its session
// changes. Forward its exact method and body using the new shared cookie jar. A focus read
// cannot replace the button before the write under test, and the chapter still decides it.
async function changeSessionBeforeWrite(page: Page, change: () => Promise<void>, expected: number) {
  await page.route(
    '/api/c/alpha/events/alpha-welcome/signup',
    async (route) => {
      await change();
      const request = route.request();
      const response = await page.request.fetch(request.url(), {
        method: request.method(),
        headers: { Origin: new URL(request.url()).origin, 'Content-Type': 'application/json' },
        data: request.postData() ?? '',
      });
      expect(response.status()).toBe(expected);
      await route.fulfill({ response });
    },
    { times: 1 },
  );
}

test('An expired session offers sign-in from the attempted signup @phone', async ({
  page,
  as,
  context,
}) => {
  await as('alpha.member1');
  await page.goto(path);
  const join = page.getByRole('button', { name: 'Sign up', exact: true });
  await expect(join).toBeVisible();
  await changeSessionBeforeWrite(page, () => context.clearCookies(), 401);
  await join.press('Enter');
  const signIn = page.getByRole('link', { name: 'Sign in again' });
  await expect(signIn).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Your session has ended.');
  await signIn.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
});

test('A replaced owner session cannot write from its old event or reopen its roster @phone', async ({
  page,
  as,
}) => {
  await as('alpha.lead');
  await page.goto(path);
  const roster = page.getByRole('heading', { name: 'Who’s coming' });
  await expect(roster).toBeVisible();
  await changeSessionBeforeWrite(
    page,
    async () => {
      const other = await page.context().newPage();
      try {
        await changeInOtherTab(other, { name: 'Agnes Example', chapter: 'alpha' });
      } finally {
        await other.close();
      }
    },
    412,
  );
  const refused = page.waitForResponse(
    (response) =>
      response.url().endsWith(path + '/signup') && response.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
  expect((await refused).status()).toBe(412);
  const reload = page.getByRole('button', { name: 'Reload page' });
  await expect(reload).toBeFocused();
  await expect(roster).toHaveCount(0);
  await reload.press('Enter');
  await expect(page.getByRole('button', { name: 'Sign up', exact: true })).toBeVisible();
  await expect(roster).toHaveCount(0);
});

for (const replaced of [false, true]) {
  test(`Returning to an event conceals the owner roster until ${replaced ? 'the replacement account is identified' : 'the same owner is verified'} @phone`, async ({
    page,
    as,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Unavailable', 'SecurityError');
        },
      });
    });
    await as('alpha.lead');
    await page.goto(path);
    const roster = page.getByText('Aksel Example', { exact: true });
    await expect(roster).toBeVisible();
    const action = page.getByRole('button', { name: 'Sign up', exact: true });
    const width = await action.evaluate((el) => el.getBoundingClientRect().width);
    await action.focus();
    await returnToMemberTab(page, {
      url: '/api/c/alpha/events/alpha-welcome',
      ...(replaced && { switchAccount: { name: 'Agnes Example', chapter: 'alpha' } }),
      covered: async () => {
        await expect(roster).toHaveCount(0);
        await expect(page.getByText('You haven’t signed up.', { exact: true })).toHaveCount(0);
        const checking = page.getByRole('button', { name: 'Checking your signup…' });
        await expect(checking).toBeVisible();
        expect((await checking.boundingBox())?.width).toBeCloseTo(width, 0);
      },
    });
    if (replaced) {
      await expect(page.getByRole('button', { name: 'Reload page' })).toBeFocused();
      await expect(roster).toHaveCount(0);
    } else {
      await expect(roster).toBeVisible();
      await expect(action).toBeFocused();
    }
  });
}

for (const replaced of [false, true]) {
  test(`A signup refused before commit stays with the ${replaced ? 'previous member' : 'returning owner'} @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.lead');
    await page.goto(path);
    const attendee = page.getByText('Aksel Example', { exact: true });
    await expect(attendee).toBeVisible();
    const url = '/api/c/alpha/events/alpha-welcome';
    const held = await holdMemberResponse(page, url + '/signup', 'PUT', {
      refuseBeforeCommit: 503,
    });
    await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
    await held.held;
    const calendar = page.getByRole('button', { name: 'Add to calendar' });
    await calendar.focus();
    try {
      await returnToMemberTab(page, {
        url,
        ...(replaced && { switchAccount: { name: 'Agnes Example', chapter: 'alpha' } }),
        covered: async () => {
          await expect(attendee).toHaveCount(0);
        },
        whileHeld: async () => {
          held.release();
          await held.delivered;
        },
      });
    } finally {
      held.release();
      await held.remove();
    }
    if (replaced) {
      await expect(page.getByRole('button', { name: 'Reload page' })).toBeFocused();
      await expect(attendee).toHaveCount(0);
      await expect(
        page.getByText('The change could not be confirmed. We checked your signup again.'),
      ).toHaveCount(0);
    } else {
      await expect(attendee).toBeVisible();
      await expect(calendar).toBeFocused();
      await expect(page.getByRole('alert')).toHaveText(
        'The change could not be confirmed. We checked your signup again.',
      );
    }
    const result = await page.request.get(url);
    expect(result.ok()).toBe(true);
    expect(((await result.json()) as { signup: string | null }).signup).toBeNull();
  });
}
