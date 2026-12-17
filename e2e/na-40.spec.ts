import { randomUUID } from 'node:crypto';
import { meSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test as base } from './support/evidence';
import { button, title } from './support/focus';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';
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
    title: 'Book venue for solstice showcase',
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
      title: 'Solstice showcase checklist',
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
    { expectedMember: gretaId, id: eventUuid, title: 'Solstice showcase evening' },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/${eventId}`,
    {
      expectedMember: gretaId,
      base: 0,
      publish: true,
      title: 'Solstice showcase evening',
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
  page.getByRole('searchbox', { name: 'Search tasks, playbooks, events and people', exact: true });
const groupList = (page: Page, name: 'Tasks' | 'Playbooks' | 'Events' | 'People'): Locator =>
  page.getByRole('list', { name, exact: true });

test('AC1: I can search tasks, playbooks, events and people from one box, and results are grouped by kind @phone', async ({
  page,
  seeded,
}) => {
  test.setTimeout(60_000);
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

    await expect(
      tasks.getByRole('link', { name: 'Book venue for solstice showcase' }),
    ).toBeVisible();
    await expect(
      playbooks.getByRole('link', { name: 'Solstice showcase checklist' }),
    ).toBeVisible();
    await expect(events.getByRole('link', { name: 'Solstice showcase evening' })).toBeVisible();
    await expect(people.getByRole('link', { name: 'Nora Example' })).toBeVisible();

    // Non-lead Nora never sees lead-only drafts in search results.
    await expect(page.getByText('Solstice secret draft task')).toHaveCount(0);
    await expect(page.getByText('Solstice private draft event')).toHaveCount(0);

    const taskLink = tasks.getByRole('link', { name: 'Book venue for solstice showcase' });
    await taskLink.scrollIntoViewIfNeeded();
    await expect(closeUp(taskLink)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Playbooks, Events and People each stand under their own heading', async () => {
    const playbookLink = groupList(page, 'Playbooks').getByRole('link', {
      name: 'Solstice showcase checklist',
    });
    await playbookLink.scrollIntoViewIfNeeded();
    await expect(closeUp(playbookLink)).toBeVisible();

    const eventLink = groupList(page, 'Events').getByRole('link', {
      name: 'Solstice showcase evening',
    });
    await eventLink.scrollIntoViewIfNeeded();
    await expect(eventLink).toBeVisible();

    const personLink = groupList(page, 'People').getByRole('link', { name: 'Nora Example' });
    await personLink.scrollIntoViewIfNeeded();
    await expect(personLink).toBeVisible();
  });

  await test.step('Opening a task result takes Nora straight to that task', async () => {
    const taskLink = groupList(page, 'Tasks').getByRole('link', {
      name: 'Book venue for solstice showcase',
    });
    await taskLink.scrollIntoViewIfNeeded();
    await taskLink.click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/task/`));
    await expect(title(page, 'Book venue for solstice showcase')).toBeVisible();
    await expect(closeUp(button(page, 'Claim task'))).toBeVisible();
  });

  await test.step('Opening a playbook, event and person each lead to their screen', async () => {
    await page.goBack();
    await expect(searchBox(page)).toHaveValue('solstice');

    const playbookLink = groupList(page, 'Playbooks').getByRole('link', {
      name: 'Solstice showcase checklist',
    });
    await playbookLink.click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/playbooks/`));
    await expect(title(page, 'Solstice showcase checklist')).toBeVisible();

    await page.goBack();
    await groupList(page, 'Events')
      .getByRole('link', { name: 'Solstice showcase evening' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/events/`));
    await expect(title(page, 'Solstice showcase evening')).toBeVisible();

    await page.goBack();
    await groupList(page, 'People').getByRole('link', { name: 'Nora Example' }).click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/people/`));
    await expect(closeUp(title(page, 'Nora Example'))).toBeVisible();
    await caption(page, 'Opening a playbook, event and person each lead to their screen', 'bottom');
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
      closeUp(page.getByText('Search across your chapter’s tasks, playbooks, events and people.')),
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

test('Search handles errors, tab covering, account switch, palette entry, and 320, 390 and 1440 layouts', async ({
  page,
  seeded,
}) => {
  const { gamma } = seeded;
  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/home`);
  await expect(title(page, 'Home')).toBeVisible();

  await test.step('Command palette jumps to Search', async () => {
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
  });

  await test.step('Failed search shows Try again and recovers', async () => {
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
    fail = false;
    await button(page, 'Try again').click();
    await expect(
      groupList(page, 'Tasks').getByRole('link', { name: 'Book venue for solstice showcase' }),
    ).toBeVisible();
    await page.unroute(`**/api/c/${gamma.slug}/search*`);
  });

  await test.step('Search fits 320, 390 and 1440 viewports cleanly without overflow', async () => {
    for (const viewport of [narrowest, phone, desktop]) {
      await page.setViewportSize(viewport);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
  });

  await test.step('Tab return covers results until verified and blocks switched accounts', async () => {
    await returnToMemberTab(page, {
      url: `**${gamma.at}/search*`,
      covered: async () => {
        await expect(page.getByText('Book venue for solstice showcase')).toHaveCount(0);
      },
      afterRelease: async () => {
        await expect(
          groupList(page, 'Tasks').getByRole('link', { name: 'Book venue for solstice showcase' }),
        ).toBeVisible();
      },
    });

    await returnToMemberTab(page, {
      url: `**${gamma.at}/search*`,
      switchAccount: async () => {
        await gamma.signInAs('greta');
      },
      covered: async () => {
        await expect(page.getByText('Book venue for solstice showcase')).toHaveCount(0);
      },
      afterRelease: async () => {
        await expect(page.getByText('Your sign-in changed.').first()).toBeVisible();
        await expect(page.getByText('Book venue for solstice showcase')).toHaveCount(0);
      },
    });
  });
});
