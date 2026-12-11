import { readFile } from 'node:fs/promises';
import { dateIn } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { recorded, stopClock, title } from './support/focus';
import { gammaWith, names } from './support/gamma';
import { misfits } from './support/measure';
import { returnToMemberTab } from './support/member-tab';

// Story 10.3, "See chapter health" (NA-66, covers R23): leads see six honest aggregate numbers
// with plain-English definitions of how each is counted, can export them as a CSV file, and never
// see member rankings or anyone's focus time.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const { SEED_TOKEN } = readSettings();

/** A whole-hour zone where it is noon now so midnight never falls inside a test. */
function noonZone() {
  const ahead = 12 - new Date().getUTCHours();
  return ahead === 0 ? 'Etc/GMT' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`;
}

/** Lets days pass in Gamma through the local app's time helper. */
async function daysPass(page: Page, gamma: Gamma, days: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: { Authorization: `Bearer ${SEED_TOKEN ?? ''}` },
    data: { days },
  });
  expect(sent.status(), `${days} days pass`).toBe(204);
}

/** A chapter seeded with real task cycles, onboarding progress and a past wrapped-up event. */
async function seededHealthChapter(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const zone = noonZone();
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone, weekStart: 'monday' });

  // Publish one task, let 1 day pass so Open -> claimed is 24 hours, then Carl claims and submits.
  const created = await gamma.send(
    'POST',
    `${gamma.at}/tasks`,
    {
      title: 'Confirm meetup venue',
      why: 'Members need a clear location before invitations go out.',
      done: 'Booking confirmation is linked in the chapter folder.',
      size: 'medium',
      state: 'open',
      teamId: null,
      due: null,
      playbookId: null,
    },
    201,
  );
  const { id: firstTaskId } = (await created.json()) as { id: string };
  await daysPass(page, gamma, 1);

  await gamma.signInAs('carl');
  await gamma.send('POST', `${gamma.at}/tasks/${firstTaskId}/claim`, {});
  await gamma.send('POST', `${gamma.at}/tasks/${firstTaskId}/submit`, {
    note: 'Room booked and confirmed.',
    links: ['https://example.com/booking'],
  });

  // Let 2 days pass so time in review is 48 hours (2 days), then Greta approves it.
  await daysPass(page, gamma, 2);
  await gamma.signInAs('greta');
  await gamma.send('POST', `${gamma.at}/tasks/${firstTaskId}/approve`, {});

  // Publish a second task today so two tasks are opened and one is done.
  await gamma.send(
    'POST',
    `${gamma.at}/tasks`,
    {
      title: 'Prepare welcome slides',
      why: 'New volunteers should know how tasks and playbooks work.',
      done: 'Slide deck is reviewed and ready to present.',
      size: 'small',
      state: 'open',
      teamId: null,
      due: null,
      playbookId: null,
    },
    201,
  );

  // Keep only Profile and Claim a first task enabled so Carl (1 of 3 = 33%) has completed onboarding.
  const onboarding = (await (await gamma.send('GET', `${gamma.at}/onboarding/manage`)).json()) as {
    steps: { id: string; title: string; enabled: boolean }[];
  };
  for (const step of onboarding.steps) {
    if (step.title !== 'Complete your profile' && step.title !== 'Claim a first task') {
      await gamma.send('PATCH', `${gamma.at}/onboarding/manage`, {
        kind: 'include',
        id: step.id,
        enabled: false,
      });
    }
  }

  // Create a published workshop (capacity 1) with 1 confirmed sign-up and 1 attendee in its wrap-up (100%).
  const seedWorkshop = async (query = '') => {
    await gamma.signInAs('nora');
    const res = await page.request.post(`/api/demo/c/${gamma.slug}/sample-event${query}`, {
      headers: { Authorization: `Bearer ${SEED_TOKEN ?? ''}` },
    });
    expect(res.status()).toBe(201);
  };
  await seedWorkshop();
  const memberIdOf = async (who: 'greta' | 'carl' | 'nora') => {
    await gamma.signInAs(who);
    const { member } = (await (await gamma.send('GET', `${gamma.at}/me`)).json()) as {
      member: { id: string };
    };
    return member.id;
  };
  await gamma.send('PUT', `${gamma.at}/events/sample-workshop/signup`, {
    joined: true,
    expectedMember: await memberIdOf('greta'),
  });
  await seedWorkshop('?phase=ended');
  await gamma.send('PUT', `${gamma.at}/events/sample-workshop/crew`, {
    kind: 'wrap',
    attended: 1,
    worked: 'Clear agenda kept the workshop moving.',
    change: 'Send the room map a day earlier.',
    expectedMember: await memberIdOf('nora'),
  });

  await gamma.signInAs('greta');
  const today = dateIn(new Date(), zone);
  return { gamma, zone, today };
}

/** A chapter whose members have been quiet for 16 days except for a private focus session. */
async function focusOnlyChapter(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const zone = noonZone();
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone, weekStart: 'monday' });
  await daysPass(page, gamma, 16);

  // Nora records a 25-minute private focus session and sets a weekly focus goal.
  await gamma.signInAs('nora');
  await recorded(page, gamma, {
    on: 'Private reading session',
    minutes: 25,
    done: 'Read chapter notes.',
  });
  await gamma.send('PUT', `${gamma.at}/sessions/goal`, { hours: 6 });

  await gamma.signInAs('greta');
  return { gamma, zone };
}

const test = base.extend<{
  seeded: Awaited<ReturnType<typeof seededHealthChapter>>;
  focusOnly: Awaited<ReturnType<typeof focusOnlyChapter>>;
}>({
  seeded: [async ({ page }, use) => use(await seededHealthChapter(page)), { timeout: 90_000 }],
  focusOnly: [async ({ page }, use) => use(await focusOnlyChapter(page)), { timeout: 90_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const metric = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function openHealth(page: Page, slug: string) {
  await page.goto(`/${slug}/health`);
  await expect(title(page, 'Chapter health')).toBeVisible();
}

test('AC1: As a lead, I see active members in the last 14 days, tasks opened and done per week, time from Open to claimed, time in review, onboarding completion and event sign-ups against attendance @phone', async ({
  page,
  seeded: { gamma },
}) => {
  await test.step('Greta, a lead, opens More and sees Chapter health', async () => {
    await page.goto(`/${gamma.slug}/home`);
    await expect(title(page, 'Home')).toBeVisible();
    await button(page, 'More').click();
    const sheet = page.getByRole('dialog', { name: 'More' });
    const link = sheet.getByRole('link', { name: 'Chapter health', exact: true });
    await expect(closeUp(link)).toBeVisible();
  });

  await test.step('She opens Chapter health', async () => {
    const sheet = page.getByRole('dialog', { name: 'More' });
    await sheet.getByRole('link', { name: 'Chapter health', exact: true }).click();
    await expect(closeUp(title(page, 'Chapter health'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('She sees active members in the last 14 days', async () => {
    const activeValue = metric(page, 'Active members (last 14 days)').getByText('3 of 3', {
      exact: true,
    });
    await activeValue.scrollIntoViewIfNeeded();
    await expect(closeUp(activeValue)).toBeVisible();
  });

  await test.step('She sees onboarding completion', async () => {
    const onboarding = metric(page, 'Onboarding completion');
    const onboardingValue = onboarding.getByText('33%', { exact: true });
    await onboardingValue.scrollIntoViewIfNeeded();
    await expect(closeUp(onboardingValue)).toBeVisible();
    await expect(onboarding).toContainText('1 of 3 active members');
  });

  await test.step('She sees median time from Open to claimed', async () => {
    const claimValue = metric(page, 'Time from Open to claimed').getByText('24 hours', {
      exact: true,
    });
    await claimValue.scrollIntoViewIfNeeded();
    await expect(closeUp(claimValue)).toBeVisible();
  });

  await test.step('She sees median time in review', async () => {
    const reviewValue = metric(page, 'Time in review').getByText('2 days', { exact: true });
    await reviewValue.scrollIntoViewIfNeeded();
    await expect(closeUp(reviewValue)).toBeVisible();
  });

  await test.step('She sees tasks opened and done per week', async () => {
    const list = page.getByRole('list', { name: 'Tasks opened and done per week' });
    const rows = list.getByRole('listitem');
    const firstRow = rows.first();
    const firstCounts = firstRow.getByText(/\d+ opened · \d+ done/);
    await firstRow.scrollIntoViewIfNeeded();
    await expect(rows).toHaveCount(4);
    await expect(closeUp(firstCounts)).toHaveText(/^[12] opened · 1 done$/);
    const allRows = await rows.allInnerTexts();
    const totals = allRows.reduce(
      (sum, rowText) => {
        const match = /(\d+) opened · (\d+) done/.exec(rowText);
        return {
          opened: sum.opened + Number(match?.[1] ?? 0),
          done: sum.done + Number(match?.[2] ?? 0),
        };
      },
      { opened: 0, done: 0 },
    );
    expect(totals).toEqual({ opened: 2, done: 1 });
  });

  await test.step('She sees event sign-ups against attendance', async () => {
    const events = metric(page, 'Event sign-ups against attendance');
    const eventsValue = events.getByText('100%', { exact: true });
    await eventsValue.scrollIntoViewIfNeeded();
    await expect(closeUp(eventsValue)).toBeVisible();
    await expect(events).toContainText('1 attended of 1 sign-up');
  });

  await test.step('She sees recent past event sign-ups and attendance', async () => {
    const eventRow = page
      .getByRole('list', { name: 'Recent past events' })
      .getByRole('listitem')
      .first();
    const eventCounts = eventRow.getByText(/signed up/);
    await eventRow.scrollIntoViewIfNeeded();
    await expect(closeUp(eventCounts)).toContainText('1 signed up');
    await expect(eventCounts).toContainText('1 attended');
  });

  await test.step('The layout fits cleanly across phone, narrowest phone and desktop widths', async () => {
    for (const viewport of [narrowest, phone, desktop]) {
      await page.setViewportSize(viewport);
      expect(await misfits(page), `${viewport.width}px`).toEqual([]);
    }
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: Each number says how it is counted @phone', async ({ page, seeded: { gamma } }) => {
  await openHealth(page, gamma.slug);

  await test.step('Active members explains how it is counted', async () => {
    const activeNote = metric(page, 'Active members (last 14 days)').getByText(
      /Focus sessions are never counted/,
    );
    await activeNote.scrollIntoViewIfNeeded();
    await expect(closeUp(activeNote)).toBeVisible();
  });

  await test.step('Onboarding completion explains how it is counted', async () => {
    const onboardingNote = metric(page, 'Onboarding completion').getByText(
      /enabled onboarding steps/,
    );
    await onboardingNote.scrollIntoViewIfNeeded();
    await expect(closeUp(onboardingNote)).toBeVisible();
  });

  await test.step('Time from Open to claimed explains how it is counted', async () => {
    const claimNote = metric(page, 'Time from Open to claimed').getByText(
      /Median time from publishing a task/,
    );
    await claimNote.scrollIntoViewIfNeeded();
    await expect(closeUp(claimNote)).toBeVisible();
  });

  await test.step('Time in review explains how it is counted', async () => {
    const reviewNote = metric(page, 'Time in review').getByText(
      /Median time from submitting a task for review/,
    );
    await reviewNote.scrollIntoViewIfNeeded();
    await expect(closeUp(reviewNote)).toBeVisible();
  });

  await test.step('Tasks opened and done per week explains how it is counted', async () => {
    const tasksNote = metric(page, 'Tasks opened and done per week').getByText(
      /excluding example tasks/,
    );
    await tasksNote.scrollIntoViewIfNeeded();
    await expect(closeUp(tasksNote)).toBeVisible();
  });

  await test.step('Event sign-ups against attendance explains how it is counted', async () => {
    const eventsNote = metric(page, 'Event sign-ups against attendance').getByText(
      /Confirmed sign-ups compared with recorded attendance/,
    );
    await eventsNote.scrollIntoViewIfNeeded();
    await expect(closeUp(eventsNote)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: I can export the numbers as a file @phone', async ({
  page,
  seeded: { gamma, today },
}) => {
  await openHealth(page, gamma.slug);

  let csvText = '';
  await test.step('Greta exports the chapter health numbers as a CSV file', async () => {
    await stopClock(page);
    const exportBtn = button(page, 'Export CSV');
    await exportBtn.scrollIntoViewIfNeeded();
    const [download] = await Promise.all([page.waitForEvent('download'), exportBtn.click()]);
    expect(download.suggestedFilename()).toBe(`${gamma.slug}-health-${today}.csv`);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    csvText = await readFile(filePath, 'utf8');
    await expect(
      closeUp(page.getByText('Health numbers exported.', { exact: true })),
    ).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The downloaded CSV holds all six metrics with how each is counted and no member names', () => {
    expect(csvText).toContain('Section,Metric,Period,Value,Details,How it is counted');
    expect(csvText).toContain('Active members (last 14 days)');
    expect(csvText).toContain('3 of 3');
    expect(csvText).toContain('Tasks opened and done per week');
    expect(csvText).toContain('Time from Open to claimed');
    expect(csvText).toContain('24 hours');
    expect(csvText).toContain('Time in review');
    expect(csvText).toContain('2 days');
    expect(csvText).toContain('Onboarding completion');
    expect(csvText).toContain('33%');
    expect(csvText).toContain('Event sign-ups against attendance');
    expect(csvText).toContain('100%');
    expect(csvText).toContain('1 attended of 1 sign-up across 1 past event');
    for (const memberName of [names.greta, names.carl, names.nora]) {
      expect(csvText).not.toContain(memberName);
    }
  });

  await test.step('An export failure reports a clear error toast without breaking the page', async () => {
    await page.route(`**/api/c/${gamma.slug}/health/export`, (route) =>
      route.fulfill({ status: 500 }),
    );
    await stopClock(page);
    await button(page, 'Export CSV').click();
    await expect(
      closeUp(page.getByText('Export failed. Try again.', { exact: true })),
    ).toBeVisible();
    await page.unroute(`**/api/c/${gamma.slug}/health/export`);
  });
  await page.clock.resume();
});

test('AC4: The page ranks no one and shows no one’s focus time @phone', async ({
  page,
  focusOnly: { gamma },
}) => {
  await openHealth(page, gamma.slug);

  await test.step('Nora’s private focus session does not count toward active members and no focus time is shown', async () => {
    const activeValue = metric(page, 'Active members (last 14 days)').getByText('0 of 3', {
      exact: true,
    });
    await activeValue.scrollIntoViewIfNeeded();
    await expect(closeUp(activeValue)).toBeVisible();

    const mainText = await page.locator('main').innerText();
    for (const memberName of [names.greta, names.carl, names.nora]) {
      expect(mainText).not.toContain(memberName);
    }
    expect(mainText).not.toMatch(/25\s*min|6\s*hours|Private reading session/i);
    expect(mainText).not.toMatch(/\b(rank|leaderboard|top contributor|#1)\b/i);
  });

  await test.step('The page states clearly that it ranks no one and shows no focus time', async () => {
    const note = page.getByText(/No member rankings and no focus time\./);
    await note.scrollIntoViewIfNeeded();
    await expect(closeUp(note)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('Coordinators and members cannot see Chapter health in More or at its address', async ({
  page,
  seeded: { gamma },
}) => {
  for (const [who, roleLabel] of [
    ['carl', 'a coordinator'],
    ['nora', 'a member'],
  ] as const) {
    await gamma.signInAs(who);
    await page.goto(`/${gamma.slug}/home`);
    await button(page, 'More').click();
    await expect(page.getByRole('link', { name: 'Chapter health' })).toHaveCount(0);

    await page.goto(`/${gamma.slug}/health`);
    await expect(title(page, 'This page is for leads')).toBeVisible();
    await expect(page.locator('main')).toContainText(`You are ${roleLabel}.`);
    await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  }
});

test('Chapter health hides its numbers while the tab is covered and checks identity on return', async ({
  page,
  seeded: { gamma },
}) => {
  await openHealth(page, gamma.slug);
  await expect(metric(page, 'Active members (last 14 days)')).toContainText('3 of 3');

  // Same lead returns: numbers stay hidden while covered and held, then return after check.
  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/health`,
    covered: async () => {
      await expect(metric(page, 'Active members (last 14 days)')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(metric(page, 'Active members (last 14 days)')).toContainText('3 of 3');
    },
  });

  // Replacement account signs in on another tab: health numbers stay hidden and MemberChanged appears.
  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/health`,
    switchAccount: async () => {
      await gamma.signInAs('carl');
    },
    covered: async () => {
      await expect(metric(page, 'Active members (last 14 days)')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(metric(page, 'Active members (last 14 days)')).toHaveCount(0);
      await expect(page.locator('main')).toContainText('Your sign-in changed.');
    },
  });
});

test('Chapter health recovers from a load error and clears numbers on mid-session demotion or removal', async ({
  page,
  seeded: { gamma },
}) => {
  // Initial load error (500) -> Try again recovers cleanly.
  let failHealth = true;
  await page.route(`**/api/c/${gamma.slug}/health`, (route) =>
    failHealth ? route.fulfill({ status: 500 }) : route.continue(),
  );
  await page.goto(`/${gamma.slug}/health`);
  await expect(page.getByText('Chapter health could not be loaded.')).toBeVisible();
  failHealth = false;
  await button(page, 'Try again').click();
  await expect(metric(page, 'Active members (last 14 days)')).toContainText('3 of 3');
  await page.unroute(`**/api/c/${gamma.slug}/health`);

  // Mid-session demotion (403 on export) clears cached health numbers and shows NotForYourRole.
  await page.route(`**/api/c/${gamma.slug}/health/export`, (route) =>
    route.fulfill({ status: 403 }),
  );
  await button(page, 'Export CSV').click();
  await expect(metric(page, 'Active members (last 14 days)')).toHaveCount(0);
  await expect(title(page, 'This page is for leads')).toBeVisible();
  await page.unroute(`**/api/c/${gamma.slug}/health/export`);

  // Reload and verify mid-session removal (404 on export) clears cached numbers and shows MemberChanged.
  await openHealth(page, gamma.slug);
  await expect(metric(page, 'Active members (last 14 days)')).toContainText('3 of 3');
  await page.route(`**/api/c/${gamma.slug}/health/export`, (route) =>
    route.fulfill({ status: 404 }),
  );
  await button(page, 'Export CSV').click();
  await expect(metric(page, 'Active members (last 14 days)')).toHaveCount(0);
  await expect(page.locator('main').getByRole('status')).toContainText('You no longer have access');
  await page.unroute(`**/api/c/${gamma.slug}/health/export`);
});
