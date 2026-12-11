import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dayWithYear, teamsSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith, names, ownPage } from './support/gamma';
import { misfits } from './support/measure';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Story 9.1, "Keep my record": Growth shows a member's record of tasks finished with dates,
// events crewed, roles held and playbooks written; they can rewrite any line in their own words
// and hide a line; export as a PDF and as CV bullet points; and only they can see it unless they
// share it with a lead.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

/** A zone of a whole hour from UTC where it is noon or just after now, so no midnight falls inside a test. */
function noonZone() {
  const ahead = 12 - new Date().getUTCHours();
  return ahead === 0 ? 'Etc/GMT' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`;
}

/** A date with its year, as a CV record shows it: "11 Dec 2026". */
const recordDate = (moment: Date, timeZone: string) => dayWithYear(moment, timeZone);

/** Who is signed in, by their id in Gamma. */
async function idOf(gamma: Gamma, who: 'greta' | 'carl' | 'nora') {
  await gamma.signInAs(who);
  const me = (await (await gamma.send('GET', `${gamma.at}/me`)).json()) as {
    member: { id: string };
  };
  return me.member.id;
}

/**
 * Sets up a Gamma chapter where Carl (a coordinator) has all four kinds of record entry:
 * a finished task, a crewed event, chapter & team coordinator roles, and a playbook he wrote.
 * Leaves the page signed in as Carl.
 */
async function chapterWithRecord(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const zone = noonZone();
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone });

  const gretaId = await idOf(gamma, 'greta');
  const carlId = await idOf(gamma, 'carl');
  const noraId = await idOf(gamma, 'nora');

  // 1. Role held: Carl is a Coordinator of Gamma and Team coordinator of Events.
  await gamma.signInAs('greta');
  const teams = teamsSchema.parse(await (await gamma.send('GET', `${gamma.at}/teams`)).json());
  const eventsTeam = teams.teams[0];
  if (!eventsTeam) throw new Error('Expected the Events team in Gamma');
  await gamma.send('POST', `${gamma.at}/teams/${eventsTeam.id}/members`, { members: [carlId] });
  await gamma.send('PUT', `${gamma.at}/teams/${eventsTeam.id}/coordinator`, { member: carlId });

  // 2. Task finished: Greta publishes a task, Carl claims & submits it, Greta approves it.
  const finishedTask = await gamma.task({
    title: 'Draft the autumn partner deck',
    why: 'Sponsors need a clear overview before committing.',
    done: 'Slides are reviewed and saved in the shared folder.',
    state: 'open',
    size: 'medium',
  });
  await gamma.signInAs('carl');
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/claim`);
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/submit`, {
    note: 'Partner deck drafted with sponsor tiers.',
    links: ['https://example.com/partner-deck'],
  });
  await gamma.signInAs('greta');
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/approve`);
  const taskDay = recordDate(new Date(), zone);

  // 3. Event crewed: Greta publishes an event with a crew role and Carl claims it.
  const draftUuid = randomUUID();
  const eventId = `draft-${draftUuid}`;
  const startsAt = new Date(Date.now() + 7 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 90 * 60_000);
  const eventDay = recordDate(startsAt, zone);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { expectedMember: gretaId, id: draftUuid, title: 'Autumn lab night' },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/${eventId}`,
    {
      expectedMember: gretaId,
      base: 0,
      publish: true,
      title: 'Autumn lab night',
      description: 'Meet founders and researchers from across the city.',
      audience: 'Chapter members and guests',
      location: 'Commons, room 4',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      capacity: 40,
    },
    204,
  );
  const roleId = randomUUID();
  await gamma.send('PUT', `${gamma.at}/events/${eventId}/crew`, {
    expectedMember: gretaId,
    kind: 'role',
    id: roleId,
    name: 'Welcome desk',
  });
  await gamma.signInAs('carl');
  await gamma.send('PUT', `${gamma.at}/events/${eventId}/crew`, {
    expectedMember: carlId,
    kind: 'claim',
    id: roleId,
  });

  // 4. Playbook written: Carl publishes a playbook.
  const playbookId = randomUUID();
  await gamma.send('POST', `${gamma.at}/playbooks`, {
    id: playbookId,
    expectedMember: carlId,
    content: {
      title: 'Host a partner meetup',
      category: 'Events',
      purpose: 'Run a smooth evening with chapter partners.',
      body: '## Before the night\nConfirm the room and prepare name badges.',
    },
  });
  const playbookDay = recordDate(new Date(), zone);

  await gamma.signInAs('carl');
  return {
    gamma,
    zone,
    ids: { greta: gretaId, carl: carlId, nora: noraId },
    taskId: finishedTask.id,
    eventId,
    playbookId,
    dates: { task: taskDay, event: eventDay, playbook: playbookDay },
  };
}

const test = base.extend<{
  record: Awaited<ReturnType<typeof chapterWithRecord>>;
}>({
  record: [async ({ page }, use) => use(await chapterWithRecord(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

const sectionList = (page: Page, name: string) => page.getByRole('list', { name, exact: true });

const rowWith = (scope: Page | Locator, text: string) =>
  scope.getByRole('listitem').filter({ hasText: text });

async function openGrowth(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/growth`);
  await expect(title(page, 'Growth')).toBeVisible();
}

test('AC1: Growth shows my record: tasks I finished with dates, events I crewed, roles I held and playbooks I wrote @phone', async ({
  page,
  record: { gamma, dates },
}) => {
  await test.step('Carl opens Growth to see his chapter record', async () => {
    await openGrowth(page, gamma);
    await expect(closeUp(title(page, 'Growth'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Tasks finished shows his approved task with its date', async () => {
    const taskRow = rowWith(sectionList(page, 'Tasks finished'), 'Draft the autumn partner deck');
    await taskRow.scrollIntoViewIfNeeded();
    await expect(closeUp(taskRow)).toContainText('Draft the autumn partner deck');
    await expect(taskRow).toContainText(dates.task);
  });

  await test.step('Events crewed shows the event he crewed and his role', async () => {
    const eventRow = rowWith(sectionList(page, 'Events crewed'), 'Autumn lab night');
    await eventRow.scrollIntoViewIfNeeded();
    await expect(closeUp(eventRow)).toContainText('Autumn lab night');
    await expect(eventRow).toContainText('Welcome desk');
    await expect(eventRow).toContainText(dates.event);
  });

  await test.step('Roles held shows his chapter role and team coordinator role', async () => {
    const rolesList = sectionList(page, 'Roles held');
    const chapterRole = rowWith(rolesList, 'Coordinator, Gamma');
    const teamRole = rowWith(rolesList, 'Team coordinator, Events');
    await chapterRole.scrollIntoViewIfNeeded();
    await expect(closeUp(chapterRole)).toContainText('Coordinator, Gamma');
    await expect(closeUp(teamRole)).toContainText('Team coordinator, Events');
  });

  await test.step('Playbooks written shows the guide he published', async () => {
    const guideRow = rowWith(sectionList(page, 'Playbooks written'), 'Host a partner meetup');
    await guideRow.scrollIntoViewIfNeeded();
    await expect(closeUp(guideRow)).toContainText('Host a partner meetup');
    await expect(guideRow).toContainText(dates.playbook);
  });
});

test('AC2: I can rewrite any line in my own words and hide a line @phone', async ({
  page,
  record: { gamma },
}) => {
  const rewritten = 'Built sponsor overview deck for 20 biotech founders';

  await test.step('Carl opens Edit on his finished task', async () => {
    await openGrowth(page, gamma);
    const taskRow = rowWith(sectionList(page, 'Tasks finished'), 'Draft the autumn partner deck');
    await taskRow.getByRole('button', { name: 'Edit' }).click();
    const input = page.getByLabel('Rewrite in your own words', { exact: true });
    await expect(closeUp(input)).toBeFocused();
    await expect(input).toHaveValue('Draft the autumn partner deck');
  });

  await test.step('He rewrites the line in his own words and saves', async () => {
    const input = page.getByLabel('Rewrite in your own words', { exact: true });
    await input.fill(rewritten);
    await stopClock(page);
    await button(page, 'Save').click();
    await expect(closeUp(page.getByText('Line updated.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The rewritten line stays after a reload', async () => {
    await page.reload();
    await expect(title(page, 'Growth')).toBeVisible();
    const updatedRow = rowWith(sectionList(page, 'Tasks finished'), rewritten);
    await updatedRow.scrollIntoViewIfNeeded();
    await expect(closeUp(updatedRow)).toContainText(rewritten);
    await expect(updatedRow).toContainText('Edited');
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Carl hides his playbook line from the record', async () => {
    const guideRow = rowWith(sectionList(page, 'Playbooks written'), 'Host a partner meetup');
    await guideRow.scrollIntoViewIfNeeded();
    await stopClock(page);
    await guideRow.getByRole('button', { name: 'Hide' }).click();
    await expect(closeUp(page.getByText('Line hidden.', { exact: true }))).toBeVisible();
    await expect(sectionList(page, 'Playbooks written')).toHaveCount(0);
  });
  await page.clock.resume();

  await test.step('After reloading, the hidden line stays under Hidden lines', async () => {
    await page.reload();
    await expect(title(page, 'Growth')).toBeVisible();
    await expect(sectionList(page, 'Playbooks written')).toHaveCount(0);
    const toggle = button(page, 'Hidden lines (1)');
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    const hiddenRow = rowWith(sectionList(page, 'Hidden lines'), 'Host a partner meetup');
    await hiddenRow.scrollIntoViewIfNeeded();
    await expect(closeUp(hiddenRow)).toContainText('Host a partner meetup');
  });

  await test.step('Showing it brings the playbook line back to his record', async () => {
    const hiddenRow = rowWith(sectionList(page, 'Hidden lines'), 'Host a partner meetup');
    await hiddenRow.getByRole('button', { name: 'Show' }).click();
    const restored = rowWith(sectionList(page, 'Playbooks written'), 'Host a partner meetup');
    await restored.scrollIntoViewIfNeeded();
    await expect(closeUp(restored)).toBeVisible();
  });
});

test('AC3: I can export my record as a PDF and as CV bullet points @phone', async ({
  page,
  context,
  record: { gamma, taskId, playbookId },
}) => {
  const rewritten = 'Built sponsor overview deck for 20 biotech founders';
  // Rewrite one line and hide another before exporting so both exports prove they honour edits.
  await gamma.send('PUT', `${gamma.at}/record/entry`, {
    key: `task:${taskId}`,
    text: rewritten,
  });
  await gamma.send('PUT', `${gamma.at}/record/entry`, {
    key: `playbook:${playbookId}`,
    hidden: true,
  });

  await test.step('Carl downloads his record as a PDF', async () => {
    await openGrowth(page, gamma);
    await stopClock(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(page, 'Download PDF').click(),
    ]);
    await expect(closeUp(page.getByText('PDF downloaded.', { exact: true }))).toBeVisible();
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const bytes = await readFile(filePath);
    const raw = bytes.toString('latin1');
    expect(raw.startsWith('%PDF-1.4')).toBe(true);
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(raw).toContain(names.carl);
    expect(raw).toContain('Gamma');
    expect(raw).toContain(rewritten);
    expect(raw).toContain('Autumn lab night');
    expect(raw).not.toContain('Host a partner meetup');
  });
  await page.clock.resume();

  await test.step('He opens CV bullet points with his rewritten line', async () => {
    await button(page, 'CV bullet points').click();
    const sheet = page.getByRole('dialog', { name: 'CV bullet points' });
    await expect(sheet).toBeVisible();
    const preview = sheet.getByRole('region', { name: 'CV bullet points text' });
    const bullet = preview.getByText(rewritten);
    await expect(closeUp(bullet)).toBeVisible();
    await expect(preview).toContainText('Autumn lab night');
    await expect(preview).not.toContainText('Host a partner meetup');
    await expectNoAccessibilityViolations(page);
  });

  await test.step('He copies the CV bullet points', async () => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const sheet = page.getByRole('dialog', { name: 'CV bullet points' });
    await stopClock(page);
    await button(sheet, 'Copy bullets').click();
    await expect(
      closeUp(page.getByText('CV bullet points copied.', { exact: true })),
    ).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(rewritten);
    expect(copied).not.toContain('Host a partner meetup');
  });
  await page.clock.resume();

  await test.step('He can also download the CV bullet points as a text file', async () => {
    const sheet = page.getByRole('dialog', { name: 'CV bullet points' });
    await stopClock(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(sheet, 'Download text').click(),
    ]);
    await expect(
      closeUp(page.getByText('CV bullet points downloaded.', { exact: true })),
    ).toBeVisible();
    expect(download.suggestedFilename()).toMatch(/\.txt$/i);
    const content = await readFile(await download.path(), 'utf8');
    expect(content).toContain(rewritten);
    expect(content).not.toContain('Host a partner meetup');
  });
  await page.clock.resume();
  const sheet = page.getByRole('dialog', { name: 'CV bullet points' });
  await button(sheet, 'Close').click();
  await expect(sheet).toBeHidden();
});

test('AC4: Only I can see my record, unless I share it with a lead @phone', async ({
  page,
  record: { gamma, ids, taskId, playbookId },
}) => {
  const rewritten = 'Built sponsor overview deck for 20 biotech founders';
  await gamma.send('PUT', `${gamma.at}/record/entry`, {
    key: `task:${taskId}`,
    text: rewritten,
  });
  await gamma.send('PUT', `${gamma.at}/record/entry`, {
    key: `playbook:${playbookId}`,
    hidden: true,
  });

  await test.step('Before sharing, Greta (a lead) cannot see Carl’s record', async () => {
    await gamma.signInAs('greta');
    const refused = await page.request.get(`${gamma.at}/record/members/${ids.carl}`, {
      headers: ownPage(),
    });
    expect(refused.status()).toBe(404);
    await page.goto(`/${gamma.slug}/growth/shared/${ids.carl}`);
    await expect(closeUp(title(page, 'You cannot see this record'))).toBeVisible();
  });

  await test.step('Nora (another member) also cannot see Carl’s record', async () => {
    await gamma.signInAs('nora');
    const refused = await page.request.get(`${gamma.at}/record/members/${ids.carl}`, {
      headers: ownPage(),
    });
    expect(refused.status()).toBe(404);
    await page.goto(`/${gamma.slug}/growth/shared/${ids.carl}`);
    await expect(closeUp(title(page, 'You cannot see this record'))).toBeVisible();
  });

  await test.step('Carl shares his record with Greta on Growth', async () => {
    await gamma.signInAs('carl');
    await openGrowth(page, gamma);
    const gretaRow = rowWith(sectionList(page, 'Chapter leads'), names.greta);
    await gretaRow.scrollIntoViewIfNeeded();
    await expect(gretaRow).toContainText('Cannot see your record.');
    await gretaRow.getByRole('button', { name: `Share your record with ${names.greta}` }).click();
    await expect(closeUp(gretaRow)).toContainText('Can see your record.');
  });

  await test.step('Greta opens Carl’s shared record from Growth', async () => {
    await gamma.signInAs('greta');
    await openGrowth(page, gamma);
    const sharedLink = sectionList(page, 'Shared records').getByRole('link', { name: names.carl });
    await sharedLink.scrollIntoViewIfNeeded();
    await sharedLink.click();
    await expect(title(page, `${names.carl}’s record`)).toBeVisible();
    const taskRow = rowWith(sectionList(page, 'Tasks finished'), rewritten);
    await taskRow.scrollIntoViewIfNeeded();
    await expect(closeUp(taskRow)).toContainText(rewritten);
    // Hidden lines and edit controls are never shown to a lead.
    await expect(page.getByText('Host a partner meetup')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Hide' })).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Nora still cannot see Carl’s record', async () => {
    await gamma.signInAs('nora');
    const refused = await page.request.get(`${gamma.at}/record/members/${ids.carl}`, {
      headers: ownPage(),
    });
    expect(refused.status()).toBe(404);
    await page.goto(`/${gamma.slug}/growth/shared/${ids.carl}`);
    await expect(closeUp(title(page, 'You cannot see this record'))).toBeVisible();
  });

  await test.step('When Carl stops sharing, Greta loses access again', async () => {
    await gamma.signInAs('carl');
    await openGrowth(page, gamma);
    const gretaRow = rowWith(sectionList(page, 'Chapter leads'), names.greta);
    await gretaRow.scrollIntoViewIfNeeded();
    await gretaRow
      .getByRole('button', { name: `Stop sharing your record with ${names.greta}` })
      .click();
    await expect(gretaRow).toContainText('Cannot see your record.');

    await gamma.signInAs('greta');
    await page.goto(`/${gamma.slug}/growth/shared/${ids.carl}`);
    await expect(closeUp(title(page, 'You cannot see this record'))).toBeVisible();
  });
});

test('Growth fits 320, 390 and 1440 pixels wide, validates edits and recovers from load errors', async ({
  page,
  record: { gamma },
}) => {
  // Error state with Try again (remains failed across StrictMode's double mount until retried).
  let fail = true;
  await page.route(`**/api/c/${gamma.slug}/record`, async (route) => {
    if (fail && route.request().method() === 'GET') {
      await route.abort('failed');
      return;
    }
    await route.continue();
  });
  await openGrowth(page, gamma);
  await expect(page.getByText('Your record could not be loaded.', { exact: true })).toBeVisible();
  fail = false;
  await button(page, 'Try again').click();
  await expect(
    rowWith(sectionList(page, 'Tasks finished'), 'Draft the autumn partner deck'),
  ).toBeVisible();

  // Blank edit validation & Reset to original.
  const taskRow = rowWith(sectionList(page, 'Tasks finished'), 'Draft the autumn partner deck');
  await taskRow.getByRole('button', { name: 'Edit' }).click();
  const input = page.getByLabel('Rewrite in your own words', { exact: true });
  await input.fill('   ');
  await button(page, 'Save').click();
  await expect(page.getByRole('alert')).toHaveText('Write something for this line.');
  await input.fill('Rewritten task line');
  await button(page, 'Save').click();
  await expect(rowWith(sectionList(page, 'Tasks finished'), 'Rewritten task line')).toBeVisible();
  await rowWith(sectionList(page, 'Tasks finished'), 'Rewritten task line')
    .getByRole('button', { name: 'Edit' })
    .click();
  await button(page, 'Reset to original').click();
  await expect(
    rowWith(sectionList(page, 'Tasks finished'), 'Draft the autumn partner deck'),
  ).toBeVisible();

  // Responsive widths with zero layout overflow.
  for (const viewport of [narrowest, phone, desktop]) {
    await page.setViewportSize(viewport);
    expect(await misfits(page), `${viewport.width}px`).toEqual([]);
  }
});

test('Growth hides private entries on tab return, rolls back failed writes cleanly and hands off keyboard focus', async ({
  page,
  record: { gamma, ids },
}) => {
  await openGrowth(page, gamma);
  const taskLine = 'Draft the autumn partner deck';
  await expect(rowWith(sectionList(page, 'Tasks finished'), taskLine)).toBeVisible();

  // 1. Private tab-return protection: leaving and returning covers Carl's record until re-verified.
  await returnToMemberTab(page, {
    url: `${gamma.at}/record`,
    covered: async () => {
      await expect(page.getByText(taskLine)).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(rowWith(sectionList(page, 'Tasks finished'), taskLine)).toBeVisible();
    },
  });

  // Opening CV bullet points across a tab return reopens on Close (data-sheet-start) and returns focus to the trigger.
  await button(page, 'CV bullet points').click();
  const sheet = page.getByRole('dialog', { name: 'CV bullet points' });
  await expect(sheet).toBeVisible();
  await expect(button(sheet, 'Close')).toBeFocused();
  await returnToMemberTab(page, {
    url: `${gamma.at}/record`,
    covered: async () => {
      await expect(page.getByText(taskLine)).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(sheet).toBeVisible();
      await expect(button(sheet, 'Close')).toBeFocused();
    },
  });
  await button(sheet, 'Close').click();
  await expect(sheet).toBeHidden();
  await expect(button(page, 'CV bullet points')).toBeFocused();

  // 2. Optimistic rewrite updates immediately before server replies, then rolls back on 500 with toast.
  const entryHold = await holdMemberResponse(page, `${gamma.at}/record/entry`, 'PUT', {
    refuseBeforeCommit: 500,
  });
  try {
    const taskRow = rowWith(sectionList(page, 'Tasks finished'), taskLine);
    await taskRow.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Rewrite in your own words', { exact: true }).fill('Optimistic line');
    await button(page, 'Save').click();
    await entryHold.held;
    await expect(rowWith(sectionList(page, 'Tasks finished'), 'Optimistic line')).toBeVisible();
    entryHold.release();
    await entryHold.delivered;
    await expect(rowWith(sectionList(page, 'Tasks finished'), taskLine)).toBeVisible();
    await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  } finally {
    await entryHold.remove();
  }

  // 3. Object-scoped 404 write refusal on share rolls back with toast and does NOT lock out the chapter shell.
  const shareHold = await holdMemberResponse(
    page,
    `${gamma.at}/record/shares/${ids.greta}`,
    'PUT',
    { refuseBeforeCommit: 404 },
  );
  try {
    const gretaRow = rowWith(sectionList(page, 'Chapter leads'), names.greta);
    await gretaRow.scrollIntoViewIfNeeded();
    await gretaRow.getByRole('button', { name: `Share your record with ${names.greta}` }).click();
    await shareHold.held;
    await expect(gretaRow).toContainText('Can see your record.');
    shareHold.release();
    await shareHold.delivered;
    await expect(gretaRow).toContainText('Cannot see your record.');
    await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
    await expect(title(page, 'Growth')).toBeVisible();
  } finally {
    await shareHold.remove();
  }

  // 4. Keyboard focus handoff on Hide and Show: focus moves predictably, never to document.body.
  const taskHide = rowWith(sectionList(page, 'Tasks finished'), taskLine).getByRole('button', {
    name: 'Hide',
  });
  await taskHide.focus();
  await page.keyboard.press('Enter');
  await expect(sectionList(page, 'Tasks finished')).toHaveCount(0);
  await expect(
    rowWith(sectionList(page, 'Events crewed'), 'Autumn lab night').getByRole('button', {
      name: 'Hide',
    }),
  ).toBeFocused();

  // Expand Hidden lines and Show via keyboard: focus moves to the restored row's Edit button, never body.
  const hiddenToggle = button(page, 'Hidden lines (1)');
  await hiddenToggle.click();
  const hiddenShow = rowWith(sectionList(page, 'Hidden lines'), taskLine).getByRole('button', {
    name: 'Show',
  });
  await hiddenShow.focus();
  await page.keyboard.press('Enter');
  await expect(
    rowWith(sectionList(page, 'Tasks finished'), taskLine).getByRole('button', { name: 'Edit' }),
  ).toBeFocused();

  // 5. SharedRecordScreen handles non-404 refusals (e.g. 403/500) with heading landmark and Try again.
  let failShared = true;
  await page.route(`**/api/c/${gamma.slug}/record/members/${ids.carl}`, async (route) => {
    if (failShared && route.request().method() === 'GET') {
      await route.fulfill({ status: 403 });
      return;
    }
    await route.continue();
  });
  await page.goto(`/${gamma.slug}/growth/shared/${ids.carl}`);
  await expect(title(page, 'Shared record')).toBeVisible();
  await expect(page.getByText('This record could not be loaded.', { exact: true })).toBeVisible();
  failShared = false;
  await button(page, 'Try again').click();
  await expect(title(page, `${names.carl}’s record`)).toBeVisible();
});
