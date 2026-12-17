import { randomUUID } from 'node:crypto';
import { meSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test as base } from './support/evidence';
import { button, title } from './support/focus';
import { gammaWith } from './support/gamma';
import { linesOf, misfits } from './support/measure';
import { returnToMemberTab } from './support/member-tab';

// Story 4.5 (NA-40), "Find anything" (covers N9):
// AC1: I can search tasks, playbooks, events and people from one box, and results are grouped by kind.
// AC2: Results only ever come from my chapter.

const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function searchChapter(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const gretaId = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member
    .id;

  // Give Nora a distinctive skill and line so one query matches all four kinds.
  await gamma.signInAs('nora');
  await gamma.send('PUT', `${gamma.at}/me`, {
    name: 'Nora Example',
    line: 'Coordinates solstice showcases for the chapter.',
    work: 'Biotech outreach',
    skills: ['Solstice planning', 'Event hosting'],
    wants: ['Sponsorship'],
    timeZone: 'Europe/Copenhagen',
    showEmail: false,
  });

  // Back as Greta (lead): seed a published task, a lead-only draft task, a published playbook,
  // a published event, and a lead-only draft event sharing the word "Solstice".
  await gamma.signInAs('greta');
  const openTask = await gamma.task({
    title: 'Book solstice hall',
    why: 'Members need a confirmed hall before invitations go out.',
    done: 'Hall booking confirmed and noted on the board.',
    state: 'open',
    size: 'medium',
  });
  await gamma.task({
    title: 'Solstice secret draft task',
    state: 'draft',
  });

  const playbookId = randomUUID();
  await gamma.send('POST', `${gamma.at}/playbooks`, {
    id: playbookId,
    expectedMember: gretaId,
    content: {
      title: 'Solstice guide',
      category: 'Events',
      purpose: 'Prepare signage, slides and welcome desks for the solstice showcase.',
      body: '## Before doors open\nTest the projector and set up name badges.',
    },
  });

  const eventUuid = randomUUID();
  const eventId = `draft-${eventUuid}`;
  const startsAt = new Date(Date.now() + 7 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 90 * 60_000);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { expectedMember: gretaId, id: eventUuid, title: 'Solstice evening' },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/${eventId}`,
    {
      expectedMember: gretaId,
      base: 0,
      publish: true,
      title: 'Solstice evening',
      description: 'Annual chapter solstice showcase for volunteers and guests.',
      audience: 'Chapter members',
      location: 'Commons Hall',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      capacity: 40,
    },
    204,
  );

  const secretDraftUuid = randomUUID();
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { expectedMember: gretaId, id: secretDraftUuid, title: 'Solstice private draft event' },
    204,
  );

  return { gamma, openTaskId: openTask.id, playbookId, eventId };
}

type SearchFixture = Awaited<ReturnType<typeof searchChapter>>;

const test = base.extend<{ seeded: SearchFixture }>({
  seeded: [async ({ page }, use) => use(await searchChapter(page)), { timeout: 60_000 }],
});

const searchLink = (page: Page) => page.getByRole('link', { name: 'Search', exact: true });
const searchBox = (page: Page) =>
  page.getByRole('searchbox', { name: 'Search chapter', exact: true });
const groupList = (page: Page, name: 'Tasks' | 'Playbooks' | 'Events' | 'People'): Locator =>
  page.getByRole('list', { name, exact: true });

test('AC1: I can search tasks, playbooks, events and people from one box, and results are grouped by kind @phone', async ({
  page,
  seeded,
}) => {
  test.setTimeout(90_000);
  const { gamma } = seeded;
  await gamma.signInAs('nora');

  await test.step('Nora opens Search from the top bar on Home', async () => {
    await page.goto(`/${gamma.slug}/home`);
    await expect(title(page, 'Home')).toBeVisible();
    const link = searchLink(page);
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(`/${gamma.slug}/search`);
    await expect(closeUp(title(page, 'Search'))).toBeVisible();
    await expect(searchBox(page)).toBeVisible();
    await caption(page, 'Nora opens Search from the top bar on Home', 'bottom');
  });

  await test.step('One search finds matching tasks, playbooks, events and people', async () => {
    await searchBox(page).fill('solstice');

    const tasks = groupList(page, 'Tasks');
    const playbooks = groupList(page, 'Playbooks');
    const events = groupList(page, 'Events');
    const people = groupList(page, 'People');

    await expect(tasks.getByRole('link', { name: 'Book solstice hall' })).toBeVisible();
    await expect(playbooks.getByRole('link', { name: 'Solstice guide' })).toBeVisible();
    await expect(events.getByRole('link', { name: 'Solstice evening' })).toBeVisible();
    await expect(people.getByRole('link', { name: 'Nora Example' })).toBeVisible();

    // Non-lead Nora never sees lead-only drafts in search results.
    await expect(page.getByText('Solstice secret draft task')).toHaveCount(0);
    await expect(page.getByText('Solstice private draft event')).toHaveCount(0);

    const taskLink = tasks.getByRole('link', { name: 'Book solstice hall' });
    await taskLink.scrollIntoViewIfNeeded();
    await expect(closeUp(taskLink)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Playbooks stand under their own heading', async () => {
    const playbookLink = groupList(page, 'Playbooks').getByRole('link', {
      name: 'Solstice guide',
    });
    await playbookLink.scrollIntoViewIfNeeded();
    await expect(closeUp(playbookLink)).toBeVisible();
  });

  await test.step('Events stand under their own heading', async () => {
    const eventLink = groupList(page, 'Events').getByRole('link', {
      name: 'Solstice evening',
    });
    await eventLink.scrollIntoViewIfNeeded();
    await expect(closeUp(eventLink)).toBeVisible();
  });

  await test.step('People stand under their own heading', async () => {
    const personLink = groupList(page, 'People').getByRole('link', { name: 'Nora Example' });
    await personLink.scrollIntoViewIfNeeded();
    await expect(closeUp(personLink)).toBeVisible();
  });

  await test.step('Opening a task result takes Nora straight to that task', async () => {
    const taskLink = groupList(page, 'Tasks').getByRole('link', {
      name: 'Book solstice hall',
    });
    await taskLink.scrollIntoViewIfNeeded();
    await taskLink.click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/task/`));
    await expect(closeUp(title(page, 'Book solstice hall'))).toBeVisible();
    await caption(page, 'Opening a task result takes Nora straight to that task', 'bottom');
  });

  await test.step('Opening a playbook result takes Nora to that playbook', async () => {
    await page.goBack();
    await expect(searchBox(page)).toHaveValue('solstice');

    const playbookLink = groupList(page, 'Playbooks').getByRole('link', {
      name: 'Solstice guide',
    });
    await playbookLink.scrollIntoViewIfNeeded();
    await playbookLink.click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/playbooks/`));
    await expect(closeUp(title(page, 'Solstice guide'))).toBeVisible();
    await caption(page, 'Opening a playbook result takes Nora to that playbook', 'bottom');
  });

  await test.step('Opening an event result takes Nora to that event', async () => {
    await page.goBack();
    const eventLink = groupList(page, 'Events').getByRole('link', {
      name: 'Solstice evening',
    });
    await eventLink.scrollIntoViewIfNeeded();
    await eventLink.click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/events/`));
    await expect(closeUp(title(page, 'Solstice evening'))).toBeVisible();
    await caption(page, 'Opening an event result takes Nora to that event', 'bottom');
  });

  await test.step('Opening a person result takes Nora to their profile', async () => {
    await page.goBack();
    const personLink = groupList(page, 'People').getByRole('link', { name: 'Nora Example' });
    await personLink.scrollIntoViewIfNeeded();
    await personLink.click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/people/`));
    await expect(closeUp(title(page, 'Nora Example'))).toBeVisible();
    await caption(page, 'Opening a person result takes Nora to their profile', 'bottom');
  });

  await test.step('No match shows an empty state, and Clear search resets the box', async () => {
    await page.goBack();
    await searchBox(page).fill('zzzz-no-such-match');
    await expect(
      page.getByText('No results for “zzzz-no-such-match”.', { exact: true }),
    ).toBeVisible();
    await button(page, 'Clear search').click();
    await expect(searchBox(page)).toHaveValue('');
    await expect(searchBox(page)).toBeFocused();
    await expect(
      closeUp(page.getByText('Start typing above to find something in Gamma.')),
    ).toBeVisible();
  });
});

test('AC2: results only ever come from my chapter @phone', async ({ page, as }) => {
  test.setTimeout(60_000);
  await as('alpha.member1');

  await test.step('In Alpha, searching for Beta’s tasks, events or people finds nothing', async () => {
    await page.goto('/alpha/search');
    await expect(title(page, 'Search')).toBeVisible();

    await searchBox(page).fill('Spring open house');
    await expect(page.getByText('No results for “Spring open house”.')).toBeVisible();

    await searchBox(page).fill('Birk Sample');
    await expect(page.getByText('No results for “Birk Sample”.')).toBeVisible();

    await searchBox(page).fill('Invite the new students');
    await expect(
      closeUp(page.getByText('No results for “Invite the new students”.')),
    ).toBeVisible();
  });

  await test.step('A shared word in Alpha returns only Alpha’s items, never Beta’s', async () => {
    await searchBox(page).fill('welcome');
    const events = groupList(page, 'Events');
    const tasks = groupList(page, 'Tasks');
    const playbooks = groupList(page, 'Playbooks');

    await expect(events.getByRole('link', { name: 'Winter welcome evening' })).toBeVisible();
    await expect(tasks.getByRole('link', { name: 'Finish the welcome guide' })).toBeVisible();
    await expect(
      playbooks.getByRole('link', { name: 'Welcome to your chapter workspace' }),
    ).toBeVisible();
    await expect(page.getByText(/Sample|Spring open house|Volunteer welcome lunch/)).toHaveCount(0);

    const alphaEvent = events.getByRole('link', { name: 'Winter welcome evening' });
    await alphaEvent.scrollIntoViewIfNeeded();
    await expect(closeUp(alphaEvent)).toBeVisible();
  });

  await test.step('Alpha’s member cannot open or query Beta’s search', async () => {
    const crossApi = await page.request.get('/api/c/beta/search?q=welcome');
    expect(crossApi.status()).toBe(404);

    await page.goto('/beta/search');
    await expect(closeUp(title(page, 'There is no chapter here for you'))).toBeVisible();
    await expect(page.getByText(/Bodil|Birk|Spring open house/)).toHaveCount(0);
  });

  await test.step('In Beta, Beta’s member sees Beta’s items and never Alpha’s', async () => {
    await as('beta.member1');
    await page.goto('/beta/search');
    await expect(title(page, 'Search')).toBeVisible();

    await searchBox(page).fill('Winter welcome evening');
    await expect(page.getByText('No results for “Winter welcome evening”.')).toBeVisible();
    await expect(page.getByText(/Asta Example|Alma Example/)).toHaveCount(0);

    await searchBox(page).fill('Spring open house');
    const betaEvent = groupList(page, 'Events').getByRole('link', { name: 'Spring open house' });
    await expect(closeUp(betaEvent)).toBeVisible();
  });
});

test('Search handles route sync, long queries, stale replies, errors, tab return, and 320, 390 and 1440 layouts', async ({
  page,
  seeded,
}) => {
  test.setTimeout(90_000);
  const { gamma } = seeded;
  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/home`);
  await expect(title(page, 'Home')).toBeVisible();

  await test.step('Command palette jumps to Search, and clicking Search again resets active query', async () => {
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Command palette', exact: true });
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole('combobox');
    await input.fill('Search');
    await expect(dialog.getByRole('option', { name: 'Search', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await input.press('Enter');
    await expect(page).toHaveURL(`/${gamma.slug}/search`);
    await expect(title(page, 'Search')).toBeVisible();

    await searchBox(page).fill('solstice');
    await expect(
      groupList(page, 'Tasks').getByRole('link', { name: 'Book solstice hall' }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/search\\?q=solstice`));

    // Clicking Search in the top bar resets the query and results cleanly.
    await searchLink(page).click();
    await expect(page).toHaveURL(`/${gamma.slug}/search`);
    await expect(searchBox(page)).toHaveValue('');
    await expect(page.getByText('Start typing above to find something in Gamma.')).toBeVisible();
  });

  await test.step('Opening an overly long ?q= URL clamps cleanly to 100 chars without 400 loop', async () => {
    const overlyLong = 'a'.repeat(140);
    await page.goto(`/${gamma.slug}/search?q=${overlyLong}`);
    await expect(title(page, 'Search')).toBeVisible();
    await expect(searchBox(page)).toBeVisible();
    await expect(searchBox(page)).toHaveValue('a'.repeat(100));
    await expect(page.getByText(`No results for “${'a'.repeat(100)}”.`)).toBeVisible();
    await button(page, 'Clear search').click();
  });

  await test.step('Slow stale response never overwrites newer search results', async () => {
    let releaseSlow!: () => void;
    let slowArrived!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    const slowHit = new Promise<void>((resolve) => {
      slowArrived = resolve;
    });
    let heldOnce = false;

    await page.route(`**/api/c/${gamma.slug}/search*`, async (route) => {
      const url = route.request().url();
      if (!heldOnce && url.includes('q=solstice')) {
        heldOnce = true;
        const response = await route.fetch();
        slowArrived();
        await slowGate;
        await route.fulfill({ response }).catch(() => undefined);
        return;
      }
      await route.continue();
    });

    await searchBox(page).fill('solstice');
    await slowHit;
    await searchBox(page).fill('Greta');
    await expect(
      groupList(page, 'People').getByRole('link', { name: 'Greta Example' }),
    ).toBeVisible();

    releaseSlow();
    await page.unroute(`**/api/c/${gamma.slug}/search*`);
    await expect(
      groupList(page, 'People').getByRole('link', { name: 'Greta Example' }),
    ).toBeVisible();
    await expect(page.getByText('Book solstice hall')).toHaveCount(0);
  });

  await test.step('Failed search recovers via Try again and via tab return from error or loading', async () => {
    let fail = true;
    await page.route(`**/api/c/${gamma.slug}/search*`, async (route) => {
      if (fail && route.request().url().includes('q=solstice')) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
        return;
      }
      await route.continue();
    });

    await searchBox(page).fill('solstice');
    await expect(page.getByText('Search results could not be loaded.')).toBeVisible();

    // Returning to the tab while in an error state reconciles cleanly via useTabMember.
    fail = false;
    await returnToMemberTab(page, {
      url: `**${gamma.at}/search*`,
      covered: async () => {
        await expect(page.getByText('Book solstice hall')).toHaveCount(0);
      },
      afterRelease: async () => {
        await expect(
          groupList(page, 'Tasks').getByRole('link', { name: 'Book solstice hall' }),
        ).toBeVisible();
      },
    });

    // Transient error also recovers directly via Try again.
    fail = true;
    await searchBox(page).fill('');
    await searchBox(page).fill('solstice');
    await expect(page.getByText('Search results could not be loaded.')).toBeVisible();
    fail = false;
    await button(page, 'Try again').click();
    await expect(
      groupList(page, 'Tasks').getByRole('link', { name: 'Book solstice hall' }),
    ).toBeVisible();
    await page.unroute(`**/api/c/${gamma.slug}/search*`);
  });

  await test.step('Search fits 320, 390 and 1440 viewports with a single-line label and no overflow', async () => {
    for (const viewport of [narrowest, phone, desktop]) {
      await page.setViewportSize(viewport);
      expect(await linesOf(page.locator('label', { hasText: 'Search chapter' }))).toHaveLength(1);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
  });

  await test.step('Tab return covers in-flight loading and blocks switched accounts', async () => {
    let holdInflight = true;
    let releaseInflight!: () => void;
    let inflightArrived!: () => void;
    const inflightGate = new Promise<void>((resolve) => {
      releaseInflight = resolve;
    });
    const inflightHit = new Promise<void>((resolve) => {
      inflightArrived = resolve;
    });

    await page.route(`**/api/c/${gamma.slug}/search*`, async (route) => {
      if (holdInflight && route.request().url().includes('q=solstice')) {
        holdInflight = false;
        inflightArrived();
        await inflightGate;
        await route
          .fulfill({ status: 500, contentType: 'application/json', body: '{}' })
          .catch(() => undefined);
        return;
      }
      await route.continue();
    });

    await searchBox(page).fill('');
    await searchBox(page).fill('solstice');
    await inflightHit;

    // Cover while the search is still loading, release the stale 500 pre-cover reply, and return:
    // the fresh tab-return read must win and never get stuck on loading or error.
    await returnToMemberTab(page, {
      url: `**${gamma.at}/search*`,
      covered: async () => {
        releaseInflight();
        await expect(page.getByText('Book solstice hall')).toHaveCount(0);
      },
      afterRelease: async () => {
        await expect(
          groupList(page, 'Tasks').getByRole('link', { name: 'Book solstice hall' }),
        ).toBeVisible();
        await expect(page.getByText('Search results could not be loaded.')).toHaveCount(0);
      },
    });
    await page.unroute(`**/api/c/${gamma.slug}/search*`);

    await returnToMemberTab(page, {
      url: `**${gamma.at}/search*`,
      switchAccount: async () => {
        await gamma.signInAs('greta');
      },
      covered: async () => {
        await expect(page.getByText('Book solstice hall')).toHaveCount(0);
      },
      afterRelease: async () => {
        await expect(page.getByText('Your sign-in changed.').first()).toBeVisible();
        await expect(page.getByText('Book solstice hall')).toHaveCount(0);
      },
    });
  });
});
