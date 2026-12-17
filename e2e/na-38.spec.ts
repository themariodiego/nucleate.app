import { randomUUID } from 'node:crypto';
import { addDays, dateIn, dayOfDate, meSchema } from '@nucleate/shared';
import { releases } from '@nucleate/shared/releases';
import { expect, type Locator } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { browserOf, recorded, start, started, title } from './support/focus';
import { gammaWith, names } from './support/gamma';
import { misfits } from './support/measure';
import { returnToMemberTab } from './support/member-tab';

// Story 4.3 (NA-38): See my Home at a glance (covers R10, R15, R18).
// AC1: Home starts with the question What are you working on? and a Start session button, and offers the tasks I hold as choices.
// AC2: I see my week: XP, focus time against my goal and tasks done.
// AC3: I see who is working now, my next due task and the next event.
// AC4: When a new version is out I see one What's new line that I can open or dismiss.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;

test.describe.configure({ timeout: 60_000 });

/** Picks a chapter time zone where local time is comfortably mid-day so a 50-minute session never crosses midnight or Monday. */
function daytimeZone(now = new Date()): string {
  for (const zone of ['Europe/Copenhagen', 'America/New_York', 'Asia/Tokyo']) {
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hour12: false }).format(
        now,
      ),
    );
    if (hour >= 3 && hour <= 22) return zone;
  }
  return 'UTC';
}

async function seen(locator: Locator) {
  await expect(locator).toBeVisible({ timeout: 10_000 });
  await locator.scrollIntoViewIfNeeded();
  return closeUp(locator);
}

/** Publishes an upcoming event in Gamma and returns its id. */
async function publishEvent(
  gamma: Gamma,
  ownerId: string,
  event: { title: string; daysAhead: number; publish: boolean },
) {
  const uuid = randomUUID();
  const id = `draft-${uuid}`;
  const startsAt = new Date(Date.now() + event.daysAhead * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 90 * 60_000);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { expectedMember: ownerId, id: uuid, title: event.title },
    204,
  );
  if (event.publish) {
    await gamma.send(
      'PUT',
      `${gamma.at}/event-drafts/${id}`,
      {
        expectedMember: ownerId,
        base: 0,
        publish: true,
        title: event.title,
        description: 'Chapter gathering to share updates and plan upcoming projects.',
        audience: 'Chapter members',
        location: 'Commons room 2',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        capacity: 30,
      },
      204,
    );
  }
  return id;
}

test(
  'AC1: Home starts with What are you working on?, a Start session button, and my held tasks as choices',
  { tag: '@phone' },
  async ({ page, playwright }) => {
    const gamma = await gammaWith(page, { nora: 'member' });
    const first = await gamma.task({
      title: 'Draft speaker invite list',
      why: 'Speakers need lead time to confirm dates.',
      done: 'List of ten speakers shared with the Events team.',
      state: 'open',
      size: 'medium',
    });
    const second = await gamma.task({
      title: 'Confirm catering headcount',
      why: 'The caterer locks numbers three days ahead.',
      done: 'Final count emailed and confirmed.',
      state: 'open',
      size: 'small',
    });

    await gamma.signInAs('nora');
    await gamma.send('POST', `${gamma.at}/tasks/${first.id}/claim`);
    await gamma.send('POST', `${gamma.at}/tasks/${second.id}/claim`);

    // A second browser context for Nora lets us verify the visibility safety guard.
    const noraElsewhere = await browserOf(playwright.request, page, gamma, 'nora');
    await gamma.signInAs('nora');

    try {
      await page.goto(`/${gamma.slug}/home`);

      await test.step('Home starts with What are you working on?', async () => {
        const question = page.getByLabel('What are you working on?', { exact: true });
        await expect(await seen(question)).toBeVisible();
        await expect(
          closeUp(page.getByText('Your chapter sees this while you work.')),
        ).toBeVisible();
        await expectNoAccessibilityViolations(page);
        await caption(page, 'Home starts with What are you working on?', 'bottom');
      });

      await test.step('Home offers her held tasks as choices beside Start session', async () => {
        const firstChoice = page.getByRole('button', { name: first.title, exact: true });
        const secondChoice = page.getByRole('button', { name: second.title, exact: true });
        await expect(await seen(firstChoice)).toBeVisible();
        await expect(closeUp(secondChoice)).toBeVisible();
        await expect(closeUp(start(page))).toBeVisible();
        await caption(page, 'Held tasks appear as choices above Start session', 'bottom');
      });

      await test.step('Starting with nothing chosen asks for a line or a task', async () => {
        await start(page).click();
        const alert = page.getByText('Say what you are working on, or pick one of your tasks.');
        await expect(await seen(alert)).toBeVisible();
        await expect(page.getByLabel('What are you working on?', { exact: true })).toBeFocused();
      });

      await test.step('Changing visibility elsewhere guards the start and stays in sync', async () => {
        await noraElsewhere.show(false);
        const choice = page.getByRole('button', { name: first.title, exact: true });
        await choice.click();
        await expect(choice).toHaveAttribute('aria-pressed', 'true');
        await start(page).click();
        const guard = page.getByText(
          'Who sees what you are working on has changed. Read the line under the field, then start.',
        );
        await expect(await seen(guard)).toBeVisible();
        await expect(page.getByText('Only you see this while you work.')).toBeVisible();
        await expect(page).toHaveURL(`/${gamma.slug}/home`);

        // Toggling visibility back on after a 409 updates cleanly with no sticky local shadow.
        await noraElsewhere.show(true);
        await start(page).click();
        await expect(page.getByText('Your chapter sees this while you work.')).toBeVisible();
        await expect(page).toHaveURL(`/${gamma.slug}/home`);
      });

      await test.step('Picking a held task starts a session on that task', async () => {
        const choice = page.getByRole('button', { name: first.title, exact: true });
        if ((await choice.getAttribute('aria-pressed')) !== 'true') await choice.click();
        await start(page).click();
        await expect(page).toHaveURL(`/${gamma.slug}/session`);
        await expect(await seen(title(page, first.title))).toBeVisible();
      });

      await test.step('Returning to Home while in a session links straight back to it', async () => {
        await page.goto(`/${gamma.slug}/home`);
        const resume = page.getByRole('link', { name: 'Open session', exact: true });
        await expect(await seen(resume)).toBeVisible();
        await expect(resume).toHaveAttribute('href', `/${gamma.slug}/session`);
        await expect(page.getByText(first.title)).toBeVisible();
        await caption(page, 'Home shows the active session with Open session', 'bottom');
      });
    } finally {
      await noraElsewhere.close();
    }
  },
);

test(
  'AC2: Home shows my week with XP, focus time against my goal, and tasks done',
  { tag: '@phone' },
  async ({ page }) => {
    const zone = daytimeZone();
    const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
    await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone });

    // Greta publishes a medium task (25 XP) for Nora to finish this week.
    const task = await gamma.task({
      title: 'Summarise partner notes',
      why: 'The team needs one clear recap before the next call.',
      done: 'Summary posted and reviewed.',
      state: 'open',
      size: 'medium',
    });

    await gamma.signInAs('nora');
    await gamma.send('PUT', `${gamma.at}/sessions/goal`, { hours: 4 });
    await recorded(page, gamma, {
      on: 'Summarise partner notes',
      minutes: 50,
      done: 'Drafted the full partner recap.',
    });
    await gamma.send('POST', `${gamma.at}/tasks/${task.id}/claim`);
    await gamma.send('POST', `${gamma.at}/tasks/${task.id}/submit`, {
      note: 'Partner notes summarised.',
      links: ['https://example.com/partner-notes'],
    });
    await gamma.signInAs('greta');
    await gamma.send('POST', `${gamma.at}/tasks/${task.id}/approve`);

    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/home`);

    const weekCard = page.getByRole('region', { name: 'My week' });

    await test.step('Nora sees her week: XP, focus time against her goal, and tasks done', async () => {
      await expect(weekCard).toBeVisible({ timeout: 10_000 });
      const statsGrid = weekCard.locator('[data-week-stats]');
      // 25 XP for medium task + 5 XP for 50 minutes of focus (1 XP per 10 min) = 30 XP.
      await expect(await seen(statsGrid)).toBeVisible();
      await expect(weekCard.getByText('30', { exact: true })).toBeVisible();
      await expect(weekCard.getByText('50 min', { exact: true })).toBeVisible();
      await expect(weekCard.getByText('of 4 h goal', { exact: true })).toBeVisible();
      await expect(weekCard.getByText('1', { exact: true })).toBeVisible();
      await expect(weekCard.getByText('Tasks done', { exact: true })).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });

    await test.step('My week opens the full weekly view', async () => {
      await weekCard.getByRole('link', { name: 'See full week', exact: true }).click();
      await expect(page).toHaveURL(`/${gamma.slug}/week`);
      await expect(title(page, 'My week')).toBeVisible();
      await expect(
        await seen(page.getByText('Focus time this week', { exact: true })),
      ).toBeVisible();
      await caption(page, 'See full week opens her detailed My week page', 'bottom');
    });

    await test.step('Carl sees only his own week, never Nora’s focus time or goal', async () => {
      await gamma.signInAs('carl');
      await page.goto(`/${gamma.slug}/home`);
      const carlWeek = page.getByRole('region', { name: 'My week' });
      await expect(await seen(carlWeek.locator('[data-week-stats]'))).toBeVisible();
      await expect(carlWeek.getByText('0 min', { exact: true })).toBeVisible();
      await expect(carlWeek.getByText('of 2 h goal', { exact: true })).toBeVisible();
      await expect(carlWeek.getByText('50 min', { exact: true })).toHaveCount(0);
      await expect(carlWeek.getByText('of 4 h goal', { exact: true })).toHaveCount(0);
    });
  },
);

test(
  'AC3: Home shows who is working now, my next due task, and the next event',
  { tag: '@phone' },
  async ({ page, playwright }) => {
    const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
    const gretaId = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member
      .id;
    const today = dateIn(new Date(), 'Europe/Copenhagen');
    const soonerDue = addDays(today, 3);
    const laterDue = addDays(today, 10);
    const draftDue = addDays(today, 1);

    // Draft task due tomorrow must never appear as next due task.
    await gamma.task({
      title: 'Hidden draft task',
      state: 'draft',
      due: draftDue,
    });
    const laterTask = await gamma.task({
      title: 'Update chapter handbook',
      why: 'Keep instructions accurate for spring.',
      done: 'Handbook updated.',
      state: 'open',
      due: laterDue,
    });
    const soonerTask = await gamma.task({
      title: 'Reserve seminar projector',
      why: 'Slides need the hall projector.',
      done: 'Booking confirmed with facilities.',
      state: 'open',
      due: soonerDue,
    });

    // Draft event sooner than published events must never appear.
    await publishEvent(gamma, gretaId, {
      title: 'Secret draft meetup',
      daysAhead: 1,
      publish: false,
    });
    await publishEvent(gamma, gretaId, {
      title: 'Spring lab tour',
      daysAhead: 12,
      publish: true,
    });
    const soonerEventId = await publishEvent(gamma, gretaId, {
      title: 'Founder Q&A evening',
      daysAhead: 4,
      publish: true,
    });

    await gamma.signInAs('nora');
    await gamma.send('POST', `${gamma.at}/tasks/${laterTask.id}/claim`);
    await gamma.send('POST', `${gamma.at}/tasks/${soonerTask.id}/claim`);

    // Carl works visibly; Greta hides her working status and starts a session.
    const carl = await browserOf(playwright.request, page, gamma, 'carl');
    const greta = await browserOf(playwright.request, page, gamma, 'greta');
    await carl.start('Preparing workshop slides', 50);
    await greta.show(false);
    await greta.start('Private lead review', 25);

    try {
      await gamma.signInAs('nora');
      await page.goto(`/${gamma.slug}/home`);

      const upNext = page.getByRole('region', { name: 'Up next' });

      await test.step('Working now lists visible chapter members without showing times', async () => {
        const workingList = upNext.getByRole('list', { name: 'Working now' });
        const carlRow = workingList.getByRole('listitem').filter({ hasText: names.carl });
        await expect(await seen(carlRow)).toBeVisible();
        await expect(carlRow).toContainText('Preparing workshop slides');
        await expect(upNext.getByText(names.greta)).toHaveCount(0);
        await expect(upNext.getByText('Private lead review')).toHaveCount(0);
        await expect(workingList).not.toContainText(/\b(min|hour|50|25|ago)\b/i);
      });

      await test.step('Working now updates live when Carl ends his session', async () => {
        await carl.end();
        const emptyWorking = upNext.getByText(
          'Members of your chapter who are in a session will appear here.',
        );
        await expect(await seen(emptyWorking)).toBeVisible();
      });

      await test.step('Next due task shows Nora’s earliest due task', async () => {
        const taskLink = upNext.getByRole('link', { name: soonerTask.title, exact: true });
        const dueLine = upNext.getByText(
          `Your task · Due ${dayOfDate(soonerDue, 'Europe/Copenhagen')}`,
          { exact: true },
        );
        await expect(await seen(taskLink)).toBeVisible();
        await expect(closeUp(dueLine)).toBeVisible();
        await expect(upNext.getByText('Hidden draft task')).toHaveCount(0);
        await expectNoAccessibilityViolations(page);
      });

      await test.step('Opening the next due task opens its page', async () => {
        await upNext.getByRole('link', { name: soonerTask.title, exact: true }).click();
        await expect(page).toHaveURL(`/${gamma.slug}/task/${soonerTask.id}`);
        await expect(await seen(title(page, soonerTask.title))).toBeVisible();
        await caption(page, 'Next due task opens straight to the task', 'bottom');
      });

      await test.step('Next event shows the soonest upcoming published event', async () => {
        await page
          .getByRole('navigation', { name: 'Places' })
          .getByRole('link', { name: 'Home' })
          .click();
        await expect(page).toHaveURL(`/${gamma.slug}/home`);
        const eventLink = upNext.getByRole('link', { name: 'Founder Q&A evening', exact: true });
        await expect(await seen(eventLink)).toBeVisible();
        await expect(upNext.getByText('Secret draft meetup')).toHaveCount(0);
      });

      await test.step('Opening the next event opens its details', async () => {
        await upNext.getByRole('link', { name: 'Founder Q&A evening', exact: true }).click();
        await expect(page).toHaveURL(`/${gamma.slug}/events/${soonerEventId}`);
        await expect(await seen(title(page, 'Founder Q&A evening'))).toBeVisible();
        await caption(page, 'Next event opens straight to the event', 'bottom');
      });
    } finally {
      await carl.close();
      await greta.close();
    }
  },
);

test(
  'AC4: When a new version is out, Home shows one What’s new line that I can open or dismiss',
  { tag: '@phone' },
  async ({ page, as }) => {
    const latest = releases[0];
    if (!latest) throw new Error('Expected at least one release in @nucleate/shared/releases.');

    await as('alpha.member1');
    await page.goto('/alpha/home');

    const whatsNewLink = page.getByRole('link', {
      name: new RegExp(`What’s new.*${latest.title}`),
    });
    const dismissButton = page.getByRole('button', { name: 'Dismiss', exact: true });

    await test.step('Home shows one calm What’s new line for the latest version', async () => {
      await expect(await seen(whatsNewLink)).toBeVisible();
      await expect(dismissButton).toBeVisible();
      await expectNoAccessibilityViolations(page);
      await caption(page, 'Home shows one calm What’s new line for the latest release', 'bottom');
    });

    await test.step('Opening the line takes her to What’s new', async () => {
      await whatsNewLink.click();
      await expect(page).toHaveURL('/alpha/whats-new');
      // Wait for the release heading inside VerifiedPanel so the loading fallback's h1 has swapped
      // out before scrolling the settled page title into view.
      await expect(page.getByRole('heading', { name: latest.title })).toBeVisible({
        timeout: 10_000,
      });
      await expect(await seen(title(page, 'What’s new'))).toBeVisible();
      await caption(page, 'Opening What’s new shows the release notes', 'bottom');
    });

    await test.step('Dismissing hides the line, keeps keyboard focus, and survives reload', async () => {
      await page
        .getByRole('navigation', { name: 'Places' })
        .getByRole('link', { name: 'Home' })
        .click();
      await expect(page).toHaveURL('/alpha/home');
      await expect(whatsNewLink).toBeVisible({ timeout: 10_000 });
      await dismissButton.focus();
      await page.keyboard.press('Enter');
      await expect(whatsNewLink).toHaveCount(0);
      await expect(dismissButton).toHaveCount(0);
      // Focus hands off cleanly to the session input instead of dropping to BODY.
      const workingInput = page.getByLabel('What are you working on?', { exact: true });
      await expect(workingInput).toBeFocused();
      await page.reload();
      await expect(await seen(workingInput)).toBeVisible();
      await expect(whatsNewLink).toHaveCount(0);
      await caption(page, 'Dismissing keeps focus and stays hidden after reload', 'bottom');
    });

    await test.step('Another member still sees What’s new', async () => {
      await as('alpha.member2');
      await page.goto('/alpha/home');
      await expect(await seen(whatsNewLink)).toBeVisible();
      await caption(page, 'Another member still sees the What’s new line', 'bottom');
    });

    await test.step('A newer release reappears automatically for Alma', async () => {
      await as('alpha.member1');
      let active = true;
      const intercept = async (route: Parameters<Parameters<typeof page.route>[1]>[0]) => {
        if (!active) {
          await route.continue().catch(() => undefined);
          return;
        }
        try {
          const res = await route.fetch();
          const body = (await res.json()) as Record<string, unknown>;
          body.latestRelease = {
            version: '1.4.0',
            title: 'Faster chapter planning',
          };
          await route.fulfill({ response: res, json: body });
        } catch {
          // Ignore late background refreshes aborted when unrouting or closing the test page.
        }
      };
      await page.route('**/api/c/alpha/home', intercept);
      try {
        await page.goto('/alpha/home');
        const newerLink = page.getByRole('link', { name: /What’s new.*Faster chapter planning/ });
        await expect(await seen(newerLink)).toBeVisible();
        await caption(page, 'A newer version reappears automatically', 'bottom');
      } finally {
        active = false;
        await page.unroute('**/api/c/alpha/home', intercept);
      }
    });
  },
);

test('Home fits cleanly from 320px to 1440px, shows one error alert on failure, and recovers on Try again', async ({
  page,
}) => {
  const emptyGamma = await gammaWith(page);

  let failHome = true;
  const failOnce = (route: Parameters<Parameters<typeof page.route>[1]>[0]) =>
    failHome ? route.fulfill({ status: 500, body: '' }) : route.continue();
  await page.route(`**/api/c/${emptyGamma.slug}/home`, failOnce);

  await page.goto(`/${emptyGamma.slug}/home`);
  await expect(page.getByText('Your home summary could not be loaded.')).toHaveCount(1, {
    timeout: 10_000,
  });
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'My week' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Up next' })).toHaveCount(0);

  failHome = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await page.unroute(`**/api/c/${emptyGamma.slug}/home`, failOnce);

  const emptyUpNext = page.getByRole('region', { name: 'Up next' });
  await expect(emptyUpNext.getByText('No upcoming events.')).toBeVisible({ timeout: 10_000 });
  await expect(emptyUpNext.getByText('No tasks with a due date yet.')).toBeVisible();
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    expect(await misfits(page), `No overflow at ${viewport.width}px`).toEqual([]);
    await expectNoAccessibilityViolations(page);
  }
});

test('Private Home figures and session stay hidden across tab return and account switch (412)', async ({
  page,
}) => {
  const zone = daytimeZone();
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone });
  const heldTask = await gamma.task({
    title: 'Prepare private speaker notes',
    why: 'Keep track of speaker timing.',
    done: 'Notes ready.',
    state: 'open',
    due: addDays(dateIn(new Date(), zone), 4),
  });

  await gamma.signInAs('nora');
  await gamma.send('PUT', `${gamma.at}/sessions/goal`, { hours: 4 });
  await gamma.send('POST', `${gamma.at}/tasks/${heldTask.id}/claim`);
  await recorded(page, gamma, {
    on: 'Prepare partner summary',
    minutes: 50,
    done: 'Prepared partner summary.',
  });
  await started(gamma, { label: 'Reviewing private notes', minutes: 25 });

  await page.goto(`/${gamma.slug}/home`);
  const weekCard = page.getByRole('region', { name: 'My week' });
  await expect(weekCard.getByText('50 min', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Reviewing private notes', { exact: true })).toBeVisible();
  await expect(page.getByText(heldTask.title, { exact: true })).toBeVisible();

  const privateHidden = async () => {
    await expect(page.getByText('50 min', { exact: true })).toHaveCount(0);
    await expect(page.getByText('of 4 h goal', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Reviewing private notes', { exact: true })).toHaveCount(0);
    await expect(page.getByText(heldTask.title, { exact: true })).toHaveCount(0);
  };

  // Same-member return re-verifies and restores Nora's private Home panels.
  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/home`,
    covered: privateHidden,
    afterRelease: async () => {
      await expect(weekCard.getByText('50 min', { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Reviewing private notes', { exact: true })).toBeVisible();
    },
  });

  // Switching account in another tab triggers 412 and keeps Nora's private data permanently hidden.
  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/home`,
    switchAccount: async (other) => {
      await gamma.signInAs('carl');
      await other.goto(`/${gamma.slug}/home`);
      await expect(other.getByText(`You are signed in as ${names.carl}`)).toBeVisible({
        timeout: 10_000,
      });
    },
    covered: privateHidden,
    afterRelease: async () => {
      await privateHidden();
    },
  });
});
