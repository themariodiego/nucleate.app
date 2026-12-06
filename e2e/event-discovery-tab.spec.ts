import { expect, type Page, type Response } from '@playwright/test';
import { test } from './support/evidence';
import { ownPage } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Exercise native link gestures in full Chromium, including the background tab they open.
test.use({ channel: 'chromium' });

const events = '/alpha/events';
const detail = events + '/alpha-welcome';
const title = 'Winter welcome evening';
const original = 'member-demo-alpha.member1';
const when = (page: Page) => page.getByRole('main').locator('time');

const changes = {
  'same chapter': { name: 'Agnes Example', chapter: 'alpha' },
  'Beta only': { name: 'Birk Sample', chapter: 'beta' },
  'signed out': async (other: Page) => {
    expect((await other.request.delete('/api/session', { headers: ownPage() })).status()).toBe(204);
  },
};

for (const route of [events, detail]) {
  const list = route === events;
  const screen = list ? 'event list' : 'direct detail';
  const url = '/api/c' + route;
  for (const account of ['original', 'same chapter', 'Beta only', 'signed out'] as const) {
    test(`The ${screen} verifies its chapter data for the ${account} account @phone`, async ({
      page,
      as,
    }) => {
      await as('alpha.member1');
      await page.goto(route);
      const fields = list
        ? [title, 'Poster exchange', 'Team coffee morning']
        : [
            title,
            'Meet the team and find a first task together.',
            'Commons, room 2',
            'New and returning members',
            '3 places left',
          ];
      const main = page.getByRole('main');
      for (const field of fields)
        await expect(main.getByText(field, { exact: true })).toBeVisible();
      await expect(when(page)).toHaveCount(list ? 3 : 2);
      const action = list
        ? main.getByRole('link', { name: title })
        : main.getByRole('button', { name: 'Add to calendar' });
      await action.focus();
      async function covered() {
        for (const field of fields)
          await expect(main.getByText(field, { exact: true })).toHaveCount(0);
        await expect(when(page)).toHaveCount(0);
      }
      const replies: Response[] = [];
      page.on('response', (r) => {
        if (new URL(r.url()).pathname === url) replies.push(r);
      });
      await returnToMemberTab(page, {
        url,
        covered,
        ...(account !== 'original' && { switchAccount: changes[account] }),
        afterRelease: async () => {
          await expect
            .poll(() => replies.at(-1)?.status())
            .toBe(
              { original: 200, 'same chapter': 412, 'Beta only': 404, 'signed out': 401 }[account],
            );
          expect(replies.at(-1)?.request().headers()['x-expected-member']).toBe(original);
          if (account === 'original') {
            for (const field of fields)
              await expect(main.getByText(field, { exact: true })).toBeVisible();
            await expect(when(page)).toHaveCount(list ? 3 : 2);
            await expect(action).toBeFocused();
          } else {
            await expect(
              main.getByText(
                account === 'same chapter'
                  ? 'Reload page'
                  : account === 'signed out'
                    ? 'Sign in again'
                    : list
                      ? 'View chapter access'
                      : 'This event is unavailable',
                { exact: true },
              ),
            ).toBeVisible();
            await covered();
          }
        },
      });
    });
  }
}

test('A calendar reply from an earlier visit cannot download for a replacement @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto(detail);
  const files: string[] = [];
  page.on('download', (file) => files.push(file.suggestedFilename()));
  const url = '/api/c' + detail;
  const request = page.waitForRequest(url + '/calendar');
  const calendar = await holdMemberResponse(page, url + '/calendar', 'GET');
  try {
    await page.getByRole('button', { name: 'Add to calendar' }).press('Enter');
    expect(await calendar.held).toBe(200);
    await returnToMemberTab(page, {
      url,
      switchAccount: { name: 'Agnes Example', chapter: 'alpha' },
      covered: () => expect(page.getByText(title, { exact: true })).toHaveCount(0),
      whileHeld: async () => {
        calendar.release();
        await calendar.delivered;
      },
      afterRelease: () => expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible(),
    });
    expect((await request).headers()['x-expected-member']).toBe(original);
    expect(files).toEqual([]);
  } finally {
    await calendar.remove();
  }
});

test('A late list from the opening member cannot replace a refused return @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const url = '/api/c' + events;
  const old = await holdMemberResponse(page, url, 'GET');
  try {
    await page.goto(events);
    expect(await old.held).toBe(200);
    old.letNewThrough();
    const covered = () => expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await returnToMemberTab(page, {
      url,
      switchAccount: { name: 'Agnes Example', chapter: 'alpha' },
      covered,
      afterRelease: async () => {
        const recovery = page.getByRole('link', { name: 'Reload page' });
        await expect(recovery).toBeVisible();
        old.release();
        await old.delivered;
        await expect(recovery).toBeVisible();
        await covered();
      },
    });
  } finally {
    await old.remove();
  }
});

test('The returning member keeps the keyboard on Event crew while its destination is covered @phone', async ({
  page,
  as,
  hasTouch,
}) => {
  await as('alpha.member1');
  await page.goto(detail);
  const crew = page.getByRole('link', { name: 'Event crew' });
  await crew.focus();
  await returnToMemberTab(page, {
    url: '/api/c' + detail,
    covered: async () => {
      await expect(crew).not.toHaveAttribute('href');
      await expect(crew).toHaveAttribute('aria-disabled', 'true');
    },
    whileHeld: async () => {
      await expect(crew).toBeFocused();
      const count = page.context().pages().length;
      await page.keyboard.press('Enter');
      if (hasTouch) await crew.tap({ force: true });
      else {
        await crew.click({ button: 'middle', force: true });
        await crew.click({ modifiers: ['Control'], force: true });
      }
      await expect(page).toHaveURL(detail);
      expect(page.context().pages()).toHaveLength(count);
    },
  });
  await expect(crew).toBeFocused();
  await expect(crew).toHaveAttribute('href', detail + '/crew');
  const href = await crew.evaluate((link: HTMLAnchorElement) => link.href);
  const open = async () => {
    if (hasTouch) {
      // Open the verified anchor's URL as a phone's native Open in new tab would.
      const next = await page.context().newPage();
      await next.goto(href, { waitUntil: 'commit' });
    } else await crew.click({ button: 'middle' });
  };
  // Chromium can load a background tab before announcing its Page. The crew read
  // identifies the document that actually opened and the member it verified.
  const [read] = await Promise.all([
    page.context().waitForEvent('response', {
      predicate: (response) =>
        new URL(response.url()).pathname === '/api/c' + detail + '/crew' &&
        response.request().headers().referer === href,
    }),
    open(),
  ]);
  expect(read.status()).toBe(200);
  expect(read.request().headers()['x-expected-member']).toBe(original);
  await expect(() => read.frame().page()).toPass({ timeout: 5000 });
  const tab = read.frame().page();
  expect(tab).not.toBe(page);
  expect(read.frame()).toBe(tab.mainFrame());
  try {
    await tab.bringToFront();
    await expect(tab).toHaveURL(detail + '/crew');
    await expect(tab.getByRole('heading', { name: 'Event crew' })).toBeVisible();
  } finally {
    await tab.close();
  }
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(crew).toHaveAttribute('href', detail + '/crew');
  await crew.press('Enter');
  await expect(page).toHaveURL(detail + '/crew');
});

test('Direct detail returns the title, signup, calendar and All events keyboard to the same member @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto(events);
  await page.getByRole('link', { name: title }).press('Enter');
  const heading = page.getByRole('heading', { name: title });
  await expect(heading).toBeFocused();
  for (const place of [
    heading,
    page.getByRole('button', { name: 'Sign up', exact: true }),
    page.getByRole('button', { name: 'Add to calendar' }),
    page.getByRole('link', { name: 'All events' }),
  ]) {
    await place.focus();
    await returnToMemberTab(page, {
      url: '/api/c' + detail,
      covered: () => expect(page.getByText(title, { exact: true })).toHaveCount(0),
      afterRelease: async () => {
        await expect(heading).toBeVisible();
        await expect(place).toBeFocused();
      },
    });
  }
});

for (const route of [events, detail]) {
  test(`Returning to ${route} respects a keyboard moved during verification @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    await page.goto(route);
    const list = route === events;
    const before = page.getByRole('link', { name: list ? title : 'Event crew' });
    const next = page.getByRole('link', { name: list ? 'Your proposals' : 'All events' });
    await before.focus();
    await returnToMemberTab(page, {
      url: '/api/c' + route,
      covered: () => expect(page.getByText(title, { exact: true })).toHaveCount(0),
      whileHeld: () => next.focus(),
      afterRelease: async () => {
        await expect(page.getByText(title, { exact: true })).toBeVisible();
        await expect(next).toBeFocused();
      },
    });
  });
}
