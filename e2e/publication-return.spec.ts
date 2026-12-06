import { meSchema, publicationSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { gammaWith, ownPage } from './support/gamma';
import { returnToMemberTab } from './support/member-tab';
import { editorId } from './support/planning';

const url = '/api/c/alpha/feed/publications/alpha-welcome';
const title = 'Winter welcome evening';
const original = 'member-demo-alpha.member1';
const details = (page: Page) => page.getByRole('link', { name: 'Event details' });

async function openFromHome(page: Page) {
  await page.goto('/alpha/home');
  await page.getByRole('list', { name: 'Feed' }).getByRole('link', { name: title }).press('Enter');
  await expect(page.getByRole('heading', { name: title })).toBeFocused();
  await details(page).focus();
}

async function covered(page: Page) {
  const main = page.getByRole('main');
  for (const words of [title, 'Meet the team and find a first task together.', 'Asta Example'])
    await expect(main.getByText(words, { exact: false })).toHaveCount(0);
  await expect(main.locator('time')).toHaveCount(0);
  await expect(details(page)).toHaveCount(0);
}

for (const account of ['original', 'same chapter', 'other chapter', 'signed out'] as const) {
  test(`The Home event publication verifies its reader on return with the ${account} account @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    await openFromHome(page);
    const replies = page.waitForResponse(url);
    const changes = {
      'same chapter': { name: 'Agnes Example', chapter: 'alpha' },
      'other chapter': { name: 'Birk Sample', chapter: 'beta' },
      'signed out': async (other: Page) => {
        expect((await other.request.delete('/api/session', { headers: ownPage() })).status()).toBe(
          204,
        );
      },
    };
    await returnToMemberTab(page, {
      url,
      covered: () => covered(page),
      ...(account !== 'original' && { switchAccount: changes[account] }),
      afterRelease: async () => {
        const read = await replies;
        expect(read.request().headers()['x-expected-member']).toBe(original);
        expect(read.status()).toBe(
          { original: 200, 'same chapter': 412, 'other chapter': 404, 'signed out': 401 }[account],
        );
        expect(await read.headerValue('set-cookie')).toBeNull();
        if (account === 'original') {
          const fresh = publicationSchema.parse(await read.json());
          await expect(page.getByRole('heading', { name: fresh.title })).toBeVisible();
          await expect(page.getByText(fresh.body)).toBeVisible();
          await expect(page.getByRole('main').locator('time')).toHaveAttribute(
            'datetime',
            fresh.at,
          );
          await expect(details(page)).toBeFocused();
          await details(page).press('Enter');
          await expect(page.getByRole('button', { name: 'Add to calendar' })).toBeVisible();
        } else {
          const action = {
            'same chapter': 'Reload page',
            'other chapter': 'View chapter access',
            'signed out': 'Sign in again',
          }[account];
          await expect(page.getByRole('link', { name: action })).toBeVisible();
          await covered(page);
          if (account !== 'signed out') {
            const chapter = account === 'same chapter' ? 'alpha' : 'beta';
            const replacement = meSchema.parse(
              await (await page.request.get('/api/c/' + chapter + '/me')).json(),
            );
            expect(replacement.member.name).toBe(changes[account].name);
          }
        }
      },
    });
  });
}

test('A failed publication return stays covered, and retry respects the reader’s keyboard @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await openFromHome(page);
  const again = page.getByRole('button', { name: 'Try again' });
  await returnToMemberTab(page, {
    url,
    verificationStatus: 503,
    covered: () => covered(page),
    afterRelease: async () => {
      await expect(again).toBeVisible();
      await covered(page);
    },
  });
  await again.press('Enter');
  await expect(details(page)).toBeFocused();
  const home = page.getByRole('link', { name: 'Home', exact: true });
  await returnToMemberTab(page, {
    url,
    covered: () => covered(page),
    whileHeld: () => home.focus(),
    afterRelease: async () => {
      await expect(details(page)).toBeVisible();
      await expect(home).toBeFocused();
    },
  });
});

test('The notification publication reads for its recipient, and a member losing access sees chapter recovery @phone', async ({
  page,
  browser,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const lead = await editorId(gamma);
  const leadContext = await browser.newContext({
    storageState: await page.context().storageState(),
  });
  try {
    const draft = crypto.randomUUID();
    const id = 'draft-' + draft;
    const event = 'Volunteer afternoon';
    const resource = gamma.at + '/feed/publications/' + id;
    await gamma.send(
      'POST',
      gamma.at + '/event-drafts',
      { id: draft, title: event, expectedMember: lead },
      204,
    );
    await gamma.send(
      'PUT',
      gamma.at + '/event-drafts/' + id,
      {
        base: 0,
        publish: true,
        expectedMember: lead,
        title: event,
        description: 'Meet the volunteers.',
        location: 'Hall',
        audience: 'Members',
        capacity: 5,
        startsAt: '2028-04-15T12:00:00Z',
        endsAt: '2028-04-15T13:00:00Z',
      },
      204,
    );
    await gamma.signInAs('nora');
    const reader = await editorId(gamma);
    await gamma.send('PUT', gamma.at + '/feed/publication-' + id + '/cheer', {
      on: true,
      expectedMember: reader,
    });
    await gamma.signInAs('greta');
    await page.goto('/' + gamma.slug + '/notifications');
    const opening = page.waitForResponse(resource);
    await page
      .getByRole('list', { name: 'Unread' })
      .getByRole('link', { name: new RegExp(event) })
      .press('Enter');
    expect((await opening).request().headers()['x-expected-member']).toBe(lead);
    await expect(page.getByRole('heading', { name: event })).toBeVisible();
    await details(page).focus();
    const time = page.getByRole('main').locator('time');
    const published = await time.getAttribute('datetime');
    if (!published) throw new Error('Missing publication date');
    await returnToMemberTab(page, {
      url: resource,
      switchAccount: async (other) => {
        // Advance only this isolated demo chapter. The next publication read has a new date.
        const aged = await other.request.post('/api/demo/c/' + gamma.slug + '/days-pass', {
          headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
          data: { days: 1 },
        });
        expect(aged.status()).toBe(204);
      },
      covered: () => expect(page.getByText(event, { exact: true })).toHaveCount(0),
      afterRelease: async () => {
        await expect(time).toHaveAttribute(
          'datetime',
          new Date(Date.parse(published) - 86_400_000).toISOString(),
        );
        await expect(details(page)).toBeFocused();
      },
    });

    await gamma.signInAs('nora');
    await page.goto('/' + gamma.slug + '/home');
    await page
      .getByRole('list', { name: 'Feed' })
      .getByRole('link', { name: event })
      .press('Enter');
    await expect(page.getByRole('heading', { name: event })).toBeVisible();
    const response = await leadContext.request.patch(gamma.at + '/people/' + reader, {
      headers: ownPage(),
      data: { status: 'paused' },
    });
    expect(response.status()).toBe(200);
    await expect(page.getByRole('link', { name: 'View chapter access' })).toBeVisible();
    await expect(page.getByText(event, { exact: true })).toHaveCount(0);
    await expect(details(page)).toHaveCount(0);
  } finally {
    await leadContext.close();
  }
});
