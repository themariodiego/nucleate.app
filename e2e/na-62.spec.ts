import { randomUUID } from 'node:crypto';
import { addDays, dateIn, dayOfDate } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { copenhagen, gammaWith, names } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Story 9.3, "Hold 1:1s": a lead and a member can plan a 1:1 with a date and an agenda both can
// edit, keep shared notes, turn an action item into a real chapter task, and nobody else —
// including other leads — can open the 1:1.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const onPhone = { width: phone.viewport.width, height: phone.viewport.height };

/** Gamma with Greta (lead), Carl (second lead) and Nora (member), on Copenhagen's clock. */
async function gammaOf(page: Page) {
  const gamma = await gammaWith(page, { carl: 'lead', nora: 'member' });
  const today = dateIn(new Date(), copenhagen);
  return {
    gamma,
    today,
    nextWeek: addDays(today, 7),
    twoWeeks: addDays(today, 14),
  };
}

/** A member's id in Gamma, read as them. */
async function idOf(gamma: Gamma, who: 'greta' | 'carl' | 'nora') {
  await gamma.signInAs(who);
  const me = (await (await gamma.send('GET', `${gamma.at}/me`)).json()) as {
    member: { id: string };
  };
  return me.member.id;
}

/** Plans a 1:1 between Greta and Nora through the API, leaving Greta signed in. */
async function plannedOneOnOne(page: Page, initial: { agenda?: string; notes?: string } = {}) {
  const ctx = await gammaOf(page);
  const { gamma, nextWeek } = ctx;
  const noraId = await idOf(gamma, 'nora');
  await gamma.signInAs('greta');
  const id = randomUUID();
  await gamma.send('POST', `${gamma.at}/one-on-ones`, {
    id,
    partnerId: noraId,
    date: nextWeek,
    agenda: initial.agenda ?? 'Discuss semester goals',
  });
  if (initial.notes) {
    await gamma.send('PATCH', `${gamma.at}/one-on-ones/${id}`, { notes: initial.notes });
  }
  return { ...ctx, id, noraId };
}

const test = base.extend<{
  chapter: Awaited<ReturnType<typeof gammaOf>>;
  meeting: Awaited<ReturnType<typeof plannedOneOnOne>>;
}>({
  chapter: [async ({ page }, use) => use(await gammaOf(page)), { timeout: 60_000 }],
  meeting: [async ({ page }, use) => use(await plannedOneOnOne(page)), { timeout: 60_000 }],
});

const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true });
const field = (page: Page | Locator, name: string) => page.getByLabel(name, { exact: true });

test('AC1: a lead and a member can plan a 1:1 with a date and an agenda both can edit @phone', async ({
  page,
  chapter: { gamma, nextWeek, twoWeeks },
}) => {
  await page.setViewportSize(onPhone);
  await test.step('Greta opens 1:1s and sees none planned yet', async () => {
    await page.goto(`/${gamma.slug}/growth/one-on-ones`);
    await expect(title(page, '1:1s')).toBeVisible();
    await expect(
      closeUp(
        page.getByText('No 1:1s yet. Plan one with a date and an agenda you both can edit.', {
          exact: true,
        }),
      ),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('She plans a 1:1 with Nora, picking a date and agenda', async () => {
    await button(page, 'Plan a 1:1').click();
    const dialog = page.getByRole('dialog', { name: 'Plan a 1:1' });
    await expect(dialog).toBeVisible();
    await field(dialog, 'With').selectOption({ label: names.nora });
    await field(dialog, 'Date').fill(nextWeek);
    await field(dialog, 'Agenda').fill('Review mentoring goals for the term.');
    await stopClock(page);
    await button(dialog, 'Plan 1:1').click();
    await expect(closeUp(page.getByText('1:1 planned.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The planned 1:1 appears in Greta’s list', async () => {
    const link = page.getByRole('link', { name: new RegExp(names.nora) });
    await expect(closeUp(link)).toBeVisible();
  });

  let detailUrl = '';
  await test.step('Opening the 1:1 shows the date and agenda', async () => {
    await page.getByRole('link', { name: new RegExp(names.nora) }).click();
    await expect(title(page, `1:1 with ${names.nora}`)).toBeVisible();
    detailUrl = page.url();
    await expect(field(page, 'Date')).toHaveValue(nextWeek);
    const agenda = field(page, 'Agenda');
    await agenda.scrollIntoViewIfNeeded();
    await expect(closeUp(agenda)).toHaveValue('Review mentoring goals for the term.');
  });

  await test.step('Nora opens the same 1:1 and updates the date and agenda', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/growth/one-on-ones`);
    await expect(title(page, '1:1s')).toBeVisible();
    const link = page.getByRole('link', { name: new RegExp(names.greta) });
    await expect(link).toBeVisible();
    await link.click();
    await expect(title(page, `1:1 with ${names.greta}`)).toBeVisible();
    await field(page, 'Date').fill(twoWeeks);
    await field(page, 'Agenda').fill('Review mentoring goals and workshop talk.');
    await stopClock(page);
    await button(page, 'Save date and agenda').click();
    await expect(closeUp(page.getByText('Date and agenda saved.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Greta sees the updated date Nora saved', async () => {
    await gamma.signInAs('greta');
    await page.goto(detailUrl);
    await expect(title(page, `1:1 with ${names.nora}`)).toBeVisible();
    await expect(closeUp(page.getByText(dayOfDate(twoWeeks, copenhagen)))).toBeVisible();
    await expect(field(page, 'Date')).toHaveValue(twoWeeks);
  });

  await test.step('Greta sees the updated agenda Nora saved', async () => {
    const agenda = field(page, 'Agenda');
    await agenda.scrollIntoViewIfNeeded();
    await expect(closeUp(agenda)).toHaveValue('Review mentoring goals and workshop talk.');
  });
});

test('AC2: notes are shared: both people see everything written there @phone', async ({
  page,
  meeting: { gamma, id },
}) => {
  await page.setViewportSize(onPhone);
  await test.step('Greta writes shared notes in the 1:1', async () => {
    await page.goto(`/${gamma.slug}/growth/one-on-ones/${id}`);
    await expect(title(page, `1:1 with ${names.nora}`)).toBeVisible();
    const notes = field(page, 'Shared notes');
    await notes.fill('Discussed biotech partner outreach and seminar timeline.');
    await stopClock(page);
    await button(page, 'Save notes').click();
    await expect(closeUp(page.getByText('Notes saved.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Nora opens the 1:1 and reads Greta’s notes', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/growth/one-on-ones/${id}`);
    await expect(title(page, `1:1 with ${names.greta}`)).toBeVisible();
    const notes = field(page, 'Shared notes');
    await notes.scrollIntoViewIfNeeded();
    await expect(closeUp(notes)).toHaveValue(
      'Discussed biotech partner outreach and seminar timeline.',
    );
  });

  await test.step('Nora adds her own update to the shared notes', async () => {
    await field(page, 'Shared notes').fill(
      'Discussed biotech partner outreach and seminar timeline.\nNora will draft the speaker list by Friday.',
    );
    await stopClock(page);
    await button(page, 'Save notes').click();
    await expect(closeUp(page.getByText('Notes saved.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Greta reads the full shared notes written by both of them', async () => {
    await gamma.signInAs('greta');
    await page.goto(`/${gamma.slug}/growth/one-on-ones/${id}`);
    const notes = field(page, 'Shared notes');
    await notes.scrollIntoViewIfNeeded();
    await expect(closeUp(notes)).toHaveValue(
      'Discussed biotech partner outreach and seminar timeline.\nNora will draft the speaker list by Friday.',
    );
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: an action item can be turned into a task @phone', async ({
  page,
  meeting: { gamma, id },
}) => {
  await test.step('Greta adds an action item to the 1:1', async () => {
    await page.goto(`/${gamma.slug}/growth/one-on-ones/${id}`);
    await expect(title(page, `1:1 with ${names.nora}`)).toBeVisible();
    await field(page, 'New action item').fill('Draft speaker invite email');
    await stopClock(page);
    await button(page, 'Add action item').click();
    const added = page.getByText('Draft speaker invite email', { exact: true });
    await added.scrollIntoViewIfNeeded();
    await expect(closeUp(added)).toBeVisible();
  });
  await page.clock.resume();

  await test.step('She turns the action item into a chapter task', async () => {
    const item = page
      .getByRole('list', { name: 'Action items', exact: true })
      .getByRole('listitem')
      .filter({ hasText: 'Draft speaker invite email' });
    await button(item, 'Turn into task').click();
    const dialog = page.getByRole('dialog', { name: 'Turn into task' });
    await expect(dialog).toBeVisible();
    await expect(field(dialog, 'Title')).toHaveValue('Draft speaker invite email');
    await field(dialog, 'Why it matters').fill('Speakers need two weeks of notice.');
    await field(dialog, 'What done looks like').fill('Draft reviewed and sent to three speakers.');
    await field(dialog, 'Assign to').selectOption({ label: names.nora });
    await stopClock(page);
    await button(dialog, 'Create task').click();
    await expect(closeUp(page.getByText('Task created.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The action item shows the linked task with focus on View task', async () => {
    const item = page
      .getByRole('list', { name: 'Action items', exact: true })
      .getByRole('listitem')
      .filter({ hasText: 'Draft speaker invite email' });
    const viewTask = item.getByRole('link', { name: 'View task', exact: true });
    await viewTask.scrollIntoViewIfNeeded();
    await expect(closeUp(viewTask)).toBeVisible();
    await expect(viewTask).toBeFocused();
    await expect(button(item, 'Turn into task')).toHaveCount(0);
  });

  await test.step('Opening View task goes to the chapter task assigned to Nora', async () => {
    const item = page
      .getByRole('list', { name: 'Action items', exact: true })
      .getByRole('listitem')
      .filter({ hasText: 'Draft speaker invite email' });
    await item.getByRole('link', { name: 'View task', exact: true }).click();
    await expect(title(page, 'Draft speaker invite email')).toBeVisible();
    const heldBy = page.getByText(`Held by ${names.nora}.`);
    await heldBy.scrollIntoViewIfNeeded();
    await expect(closeUp(heldBy)).toBeVisible();
  });
});

test('AC4: nobody else, including other leads, can open the 1:1 @phone', async ({
  page,
  chapter: { gamma, nextWeek },
}) => {
  const noraId = await idOf(gamma, 'nora');
  await gamma.signInAs('greta');
  const id = randomUUID();
  const secretNote = 'Confidential career transition thoughts for Nora.';
  await gamma.send('POST', `${gamma.at}/one-on-ones`, {
    id,
    partnerId: noraId,
    date: nextWeek,
    agenda: 'Private growth check-in',
  });
  await gamma.send('PATCH', `${gamma.at}/one-on-ones/${id}`, { notes: secretNote });

  await test.step('Carl, another lead in the same chapter, does not see it in his list', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/growth/one-on-ones`);
    await expect(title(page, '1:1s')).toBeVisible();
    await expect(
      closeUp(
        page.getByText('No 1:1s yet. Plan one with a date and an agenda you both can edit.', {
          exact: true,
        }),
      ),
    ).toBeVisible();
    await expect(page.getByText('Private growth check-in')).toHaveCount(0);
  });

  await test.step('Opening the 1:1 address directly as Carl is refused', async () => {
    await page.goto(`/${gamma.slug}/growth/one-on-ones/${id}`);
    await expect(closeUp(title(page, '1:1 not available'))).toBeVisible();
    await expect(
      page.getByText('This 1:1 is only open to the two people in it, or it does not exist.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText(secretNote)).toHaveCount(0);
    await expect(page.getByText('Private growth check-in')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Direct API reads and edits by another lead get 404', async () => {
    const read = await page.request.get(`${gamma.at}/one-on-ones/${id}`);
    expect(read.status()).toBe(404);
    const patch = await page.request.patch(`${gamma.at}/one-on-ones/${id}`, {
      headers: { Origin: test.info().project.use.baseURL ?? '' },
      data: { notes: 'Attempted overwrite' },
    });
    expect(patch.status()).toBe(404);
  });
});

test('private tab-return covers 1:1 notes, failed writes roll back, and removal preserves focus', async ({
  page,
  chapter: { gamma, nextWeek },
}) => {
  const noraId = await idOf(gamma, 'nora');
  await gamma.signInAs('greta');
  const id = randomUUID();
  const privateNotes = 'Private notes hidden while tab verification is pending.';
  await gamma.send('POST', `${gamma.at}/one-on-ones`, {
    id,
    partnerId: noraId,
    date: nextWeek,
    agenda: 'Tab return agenda',
  });
  await gamma.send('PATCH', `${gamma.at}/one-on-ones/${id}`, { notes: privateNotes });

  await page.goto(`/${gamma.slug}/growth/one-on-ones/${id}`);
  await expect(field(page, 'Shared notes')).toHaveValue(privateNotes);

  // Return as the same member: private notes are absent from DOM while verification is held.
  await returnToMemberTab(page, {
    url: `**${gamma.at}/one-on-ones/${id}`,
    covered: async () => {
      await expect(page.getByText(privateNotes)).toHaveCount(0);
      await expect(page.getByLabel('Shared notes', { exact: true })).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(field(page, 'Shared notes')).toHaveValue(privateNotes);
    },
  });

  // Optimistic rollback when adding an action item fails with 500.
  const heldAdd = await holdMemberResponse(
    page,
    `**${gamma.at}/one-on-ones/${id}/action-items`,
    'POST',
    {
      refuseBeforeCommit: 500,
    },
  );
  try {
    await stopClock(page);
    await field(page, 'New action item').fill('Will roll back');
    await button(page, 'Add action item').click();
    await heldAdd.held;
    const actionItems = page.getByRole('list', { name: 'Action items', exact: true });
    await expect(actionItems.getByText('Will roll back', { exact: true })).toBeVisible();
    heldAdd.release();
    await heldAdd.delivered;
    await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
    await expect(actionItems).toHaveCount(0);
    await expect(field(page, 'New action item')).toHaveValue('Will roll back');
  } finally {
    await heldAdd.remove();
    await page.clock.resume();
  }

  // Removing an action item hands focus cleanly instead of dropping to document.body.
  await field(page, 'New action item').fill('Confirm room booking');
  await button(page, 'Add action item').click();
  const added = page
    .getByRole('list', { name: 'Action items', exact: true })
    .getByRole('listitem')
    .filter({ hasText: 'Confirm room booking' });
  await expect(added).toBeVisible();
  const remove = button(added, 'Remove');
  await remove.focus();
  await remove.press('Enter');
  await expect(added).toHaveCount(0);
  const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
  expect(activeTag).not.toBe('BODY');

  // Return after switching to another lead in a second tab: refusal is shown, never Greta's notes.
  await returnToMemberTab(page, {
    url: `**${gamma.at}/one-on-ones/${id}`,
    switchAccount: async () => {
      await gamma.signInAs('carl');
    },
    covered: async () => {
      await expect(page.getByText(privateNotes)).toHaveCount(0);
      await expect(page.getByLabel('Shared notes', { exact: true })).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(page.getByText(privateNotes)).toHaveCount(0);
    },
  });
});
