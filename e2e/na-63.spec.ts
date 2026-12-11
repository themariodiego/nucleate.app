import { randomUUID } from 'node:crypto';
import { addDays, dateIn, dayOfDate } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith, names } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { linesOf, linesOutside, misfits } from './support/measure';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Story 9.4, "Share opportunities": anyone in the chapter can post a job, internship, grant or
// course with a link and closing date, filter by kind, save favourites privately, and expired
// posts leave the list once the chapter's calendar day moves strictly past closingDate.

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

/** Gamma with Greta (lead), Carl (coordinator) and Nora (member), on a noon zone. */
async function gammaOf(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const zone = noonZone();
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone });
  const today = dateIn(new Date(), zone);
  return { gamma, zone, today };
}

/** Posts an opportunity directly through the API as the named member. */
async function posted(
  gamma: Gamma,
  who: 'greta' | 'carl' | 'nora',
  item: {
    id?: string;
    title: string;
    kind: 'job' | 'internship' | 'grant' | 'course';
    link: string;
    closingDate: string;
  },
) {
  const id = item.id ?? randomUUID();
  await gamma.signInAs(who);
  await gamma.send('POST', `${gamma.at}/opportunities`, { ...item, id });
  return id;
}

/** Lets days pass in Gamma through the local app's time helper (`POST /api/demo/c/:chapter/days-pass`). */
async function daysPass(page: Page, gamma: Gamma, days: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: { Authorization: `Bearer ${SEED_TOKEN ?? ''}` },
    data: { days },
  });
  expect(sent.status(), `${days} days pass`).toBe(204);
}

/** Three open opportunities across different kinds for AC2 and interaction tests. */
async function seededOpportunities(page: Page) {
  const { gamma, zone, today } = await gammaOf(page);
  const jobId = await posted(gamma, 'greta', {
    title: 'Biotech Analyst Role',
    kind: 'job',
    link: 'https://example.com/biotech-analyst',
    closingDate: addDays(today, 10),
  });
  const grantId = await posted(gamma, 'carl', {
    title: 'Nordic Life Science Grant',
    kind: 'grant',
    link: 'https://example.com/nordic-grant',
    closingDate: addDays(today, 14),
  });
  const courseId = await posted(gamma, 'greta', {
    title: 'Clinical Trials Course',
    kind: 'course',
    link: 'https://example.com/clinical-course',
    closingDate: addDays(today, 21),
  });
  await gamma.signInAs('nora');
  return { gamma, zone, today, ids: { jobId, grantId, courseId } };
}

const test = base.extend<{
  chapter: Awaited<ReturnType<typeof gammaOf>>;
  seeded: Awaited<ReturnType<typeof seededOpportunities>>;
}>({
  chapter: [async ({ page }, use) => use(await gammaOf(page)), { timeout: 60_000 }],
  seeded: [async ({ page }, use) => use(await seededOpportunities(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const field = (scope: Page | Locator, name: string) => scope.getByLabel(name, { exact: true });

const listOf = (page: Page) => page.getByRole('list', { name: 'Opportunities', exact: true });
const itemNamed = (page: Page, name: string) =>
  listOf(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name, exact: true }) });

async function openOpportunities(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/growth/opportunities`);
  await expect(title(page, 'Opportunities')).toBeVisible();
}

test('AC1: anyone in the chapter can post an opportunity with its kind, a link and a closing date @phone', async ({
  page,
  chapter: { gamma, zone, today },
}) => {
  const closing = addDays(today, 14);
  const closingShown = dayOfDate(closing, zone).replaceAll(' ', '\u00a0');

  await test.step('Nora, a member, opens Opportunities and sees the empty state', async () => {
    await gamma.signInAs('nora');
    await openOpportunities(page, gamma);
    await expect(
      closeUp(page.getByText('No open opportunities yet. Share one for the chapter.')),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('She fills in title, kind, link and closing date', async () => {
    await button(page, 'Share an opportunity').click();
    const sheet = page.getByRole('dialog', { name: 'Share an opportunity' });
    await expect(field(sheet, 'Title')).toBeFocused();
    await field(sheet, 'Title').fill('Summer Biotech Intern');
    await sheet.getByRole('radio', { name: 'Internship' }).check();
    await field(sheet, 'Link').fill('https://example.com/summer-biotech');
    await field(sheet, 'Closing date').fill(closing);
    await field(sheet, 'Closing date').scrollIntoViewIfNeeded();
    await expect(closeUp(field(sheet, 'Closing date'))).toHaveValue(closing);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('She posts it: “Opportunity posted.”', async () => {
    await stopClock(page);
    await button(page.getByRole('dialog'), 'Post opportunity').click();
    await expect(closeUp(page.getByText('Opportunity posted.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The opportunity appears with its link, kind and closing date', async () => {
    const row = itemNamed(page, 'Summer Biotech Intern');
    const link = row.getByRole('link', { name: 'Summer Biotech Intern' });
    await row.scrollIntoViewIfNeeded();
    await expect(closeUp(row)).toContainText(`Closes ${closingShown}`);
    await expect(row).toContainText('Internship');
    await expect(row).toContainText(`Shared by ${names.nora}`);
    await expect(link).toHaveAttribute('href', 'https://example.com/summer-biotech');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Greta, a lead, sees the opportunity Nora shared', async () => {
    await gamma.signInAs('greta');
    await openOpportunities(page, gamma);
    const row = itemNamed(page, 'Summer Biotech Intern');
    await row.scrollIntoViewIfNeeded();
    await expect(closeUp(row)).toContainText('Internship');
    await expect(row).toContainText(`Closes ${closingShown}`);
  });
});

test('AC2: I can filter by kind and save the ones I like @phone', async ({
  page,
  seeded: { gamma },
}) => {
  await openOpportunities(page, gamma);

  await test.step('Filtering by Grants shows only the grant', async () => {
    await page.getByRole('tab', { name: 'Grants', exact: true }).click();
    await expect(closeUp(listOf(page).getByRole('link'))).toHaveText(['Nordic Life Science Grant']);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Filtering by Courses shows only the course', async () => {
    await page.getByRole('tab', { name: 'Courses', exact: true }).click();
    await expect(closeUp(listOf(page).getByRole('link'))).toHaveText(['Clinical Trials Course']);
  });

  await test.step('Nora saves the grant she likes', async () => {
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    const grant = itemNamed(page, 'Nordic Life Science Grant');
    await stopClock(page);
    await grant.getByRole('button', { name: 'Save Nordic Life Science Grant' }).click();
    await expect(closeUp(page.getByText('Opportunity saved.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The Saved filter shows only her saved opportunity, also after reload', async () => {
    const savedChip = button(page, 'Saved');
    await savedChip.click();
    await expect(savedChip).toHaveAttribute('aria-pressed', 'true');
    await expect(closeUp(listOf(page).getByRole('link'))).toHaveText(['Nordic Life Science Grant']);
    await page.reload();
    await expect(title(page, 'Opportunities')).toBeVisible();
    await button(page, 'Saved').click();
    await expect(listOf(page).getByRole('link')).toHaveText(['Nordic Life Science Grant']);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Unsaving in Saved view removes it and keeps keyboard focus off body', async () => {
    const grant = itemNamed(page, 'Nordic Life Science Grant');
    await grant
      .getByRole('button', { name: 'Remove Nordic Life Science Grant from saved' })
      .click();
    await expect(closeUp(page.getByText('No saved opportunities yet.'))).toBeVisible();
    const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(activeTag).not.toBe('BODY');
  });

  await test.step('Saved bookmarks stay private to each member', async () => {
    await button(page, 'Saved').click();
    await itemNamed(page, 'Nordic Life Science Grant')
      .getByRole('button', { name: 'Save Nordic Life Science Grant' })
      .click();
    await expect(
      itemNamed(page, 'Nordic Life Science Grant').getByRole('button', {
        name: 'Remove Nordic Life Science Grant from saved',
      }),
    ).toBeVisible();
    await gamma.signInAs('carl');
    await openOpportunities(page, gamma);
    const carlGrant = itemNamed(page, 'Nordic Life Science Grant');
    await expect(
      carlGrant.getByRole('button', { name: 'Save Nordic Life Science Grant' }),
    ).toHaveAttribute('aria-pressed', 'false');
    await button(page, 'Saved').click();
    await expect(closeUp(page.getByText('No saved opportunities yet.'))).toBeVisible();
  });
});

test('AC3: a post leaves the list after its closing date @phone', async ({
  page,
  chapter: { gamma, today },
}) => {
  await posted(gamma, 'greta', {
    title: 'Today’s Research Grant',
    kind: 'grant',
    link: 'https://example.com/todays-grant',
    closingDate: today,
  });
  await posted(gamma, 'greta', {
    title: 'Next Week’s Course',
    kind: 'course',
    link: 'https://example.com/next-week-course',
    closingDate: addDays(today, 7),
  });
  await gamma.signInAs('nora');

  await test.step('On its closing date, the post is still in the list', async () => {
    await openOpportunities(page, gamma);
    const grant = itemNamed(page, 'Today’s Research Grant');
    await grant.scrollIntoViewIfNeeded();
    await expect(closeUp(grant)).toBeVisible();
    await expect(itemNamed(page, 'Next Week’s Course')).toBeVisible();
  });

  await test.step('One day later, the closed post has left the list', async () => {
    await daysPass(page, gamma, 1);
    await page.reload();
    await expect(title(page, 'Opportunities')).toBeVisible();
    await expect(itemNamed(page, 'Today’s Research Grant')).toHaveCount(0);
    const course = itemNamed(page, 'Next Week’s Course');
    await course.scrollIntoViewIfNeeded();
    await expect(closeUp(course)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('Form validates fields, rejects unsafe links, keeps drafts on reload and restores focus on close @phone', async ({
  page,
  chapter: { gamma, today },
}) => {
  await gamma.signInAs('nora');
  await openOpportunities(page, gamma);
  const shareBtn = button(page, 'Share an opportunity');
  await shareBtn.click();
  const sheet = page.getByRole('dialog', { name: 'Share an opportunity' });

  await button(sheet, 'Post opportunity').click();
  await expect(sheet.getByText('Give the opportunity a title.')).toBeVisible();
  await expect(sheet.getByText('Enter a link starting with https:// or http://.')).toBeVisible();
  await expect(sheet.getByText('Choose a closing date.')).toBeVisible();
  await expect(field(sheet, 'Title')).toBeFocused();

  await field(sheet, 'Title').fill('Biotech Fellowship');
  await field(sheet, 'Link').fill('javascript:alert(1)');
  await field(sheet, 'Closing date').fill(addDays(today, 5));
  await button(sheet, 'Post opportunity').click();
  await expect(sheet.getByText('Enter a link starting with https:// or http://.')).toBeVisible();
  await expect(field(sheet, 'Link')).toBeFocused();

  await field(sheet, 'Link').fill('data:text/html,<script>alert(1)</script>');
  await button(sheet, 'Post opportunity').click();
  await expect(sheet.getByText('Enter a link starting with https:// or http://.')).toBeVisible();

  await field(sheet, 'Link').fill('https://example.com/fellowship');
  await page.reload();
  await expect(title(page, 'Opportunities')).toBeVisible();
  await shareBtn.click();
  await expect(field(sheet, 'Title')).toHaveValue('Biotech Fellowship');
  await expect(field(sheet, 'Link')).toHaveValue('https://example.com/fellowship');

  await button(sheet, 'Cancel').click();
  await expect(sheet).toBeHidden();
  await expect(shareBtn).toBeFocused();

  await shareBtn.click();
  await expect(field(sheet, 'Title')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(shareBtn).toBeFocused();
});

test('Optimistic save and post roll back on error, and 404 write refusal refreshes without covering the screen', async ({
  page,
  seeded: { gamma, today, ids },
}) => {
  await openOpportunities(page, gamma);
  const grant = itemNamed(page, 'Nordic Life Science Grant');

  // 1. Optimistic save shows immediately while pending (never native disabled), then rolls back on 500.
  const saveHeld = await holdMemberResponse(
    page,
    `**/api/c/${gamma.slug}/opportunities/${ids.grantId}/save`,
    'PUT',
    { refuseBeforeCommit: 500 },
  );
  await stopClock(page);
  await grant.getByRole('button', { name: 'Save Nordic Life Science Grant' }).click();
  await saveHeld.held;
  const pendingBtn = grant.getByRole('button', {
    name: 'Remove Nordic Life Science Grant from saved',
  });
  await expect(pendingBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(pendingBtn).toHaveAttribute('aria-busy', 'true');
  await expect(pendingBtn).toHaveAttribute('aria-disabled', 'true');
  expect(await pendingBtn.evaluate((el) => (el as HTMLButtonElement).disabled)).toBe(false);
  saveHeld.release();
  await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  await expect(
    grant.getByRole('button', { name: 'Save Nordic Life Science Grant' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await saveHeld.remove();
  await page.clock.resume();

  // 2. Object-scoped 404 write refusal rolls back, shows toast, and keeps Opportunities visible.
  const refused404 = await holdMemberResponse(
    page,
    `**/api/c/${gamma.slug}/opportunities/${ids.grantId}/save`,
    'PUT',
    { refuseBeforeCommit: 404 },
  );
  await stopClock(page);
  await grant.getByRole('button', { name: 'Save Nordic Life Science Grant' }).click();
  await refused404.held;
  refused404.release();
  await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  await expect(title(page, 'Opportunities')).toBeVisible();
  await expect(grant).toBeVisible();
  await refused404.remove();
  await page.clock.resume();

  // 3. Optimistic post appears immediately, then rolls back on 500 and keeps draft.
  const postHeld = await holdMemberResponse(page, `**/api/c/${gamma.slug}/opportunities`, 'POST', {
    refuseBeforeCommit: 500,
  });
  await button(page, 'Share an opportunity').click();
  const sheet = page.getByRole('dialog', { name: 'Share an opportunity' });
  await field(sheet, 'Title').fill('Optimistic Grant Rollback');
  await field(sheet, 'Link').fill('https://example.com/rollback');
  await field(sheet, 'Closing date').fill(addDays(today, 9));
  await stopClock(page);
  await button(sheet, 'Post opportunity').click();
  await postHeld.held;
  await expect(itemNamed(page, 'Optimistic Grant Rollback')).toBeVisible();
  postHeld.release();
  await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  await expect(itemNamed(page, 'Optimistic Grant Rollback')).toHaveCount(0);
  await postHeld.remove();
  await page.clock.resume();
  await button(page, 'Share an opportunity').click();
  await expect(field(sheet, 'Title')).toHaveValue('Optimistic Grant Rollback');
});

test('Private saved bookmarks stay hidden while returning to the tab and clear on account switch', async ({
  page,
  seeded: { gamma },
}) => {
  await openOpportunities(page, gamma);
  await itemNamed(page, 'Nordic Life Science Grant')
    .getByRole('button', { name: 'Save Nordic Life Science Grant' })
    .click();
  await expect(
    itemNamed(page, 'Nordic Life Science Grant').getByRole('button', {
      name: 'Remove Nordic Life Science Grant from saved',
    }),
  ).toBeVisible();

  const url = `**/api/c/${gamma.slug}/opportunities`;
  // Unchanged account: covered while away and while read is held, restored on release.
  await returnToMemberTab(page, {
    url,
    covered: async () => {
      await expect(page.getByText('Nordic Life Science Grant')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(
        itemNamed(page, 'Nordic Life Science Grant').getByRole('button', {
          name: 'Remove Nordic Life Science Grant from saved',
        }),
      ).toBeVisible();
    },
  });

  // Replacement account: covered while away and while read is held; Nora's data never returns.
  await returnToMemberTab(page, {
    url,
    switchAccount: async () => {
      await gamma.signInAs('carl');
    },
    covered: async () => {
      await expect(page.getByText('Nordic Life Science Grant')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(page.getByText('Nordic Life Science Grant')).toHaveCount(0);
    },
  });
});

test('Long titles wrap cleanly at 320, 390 and 1440 wide, and failed loads keep the h1 landmark @phone', async ({
  page,
  chapter: { gamma, today },
}) => {
  const longTitle = 'KonstantinopoulouBiotechnologySummerFellowshipProgramme2027';
  await posted(gamma, 'greta', {
    title: longTitle,
    kind: 'internship',
    link: 'https://example.com/konstantinopoulou-fellowship',
    closingDate: addDays(today, 12),
  });
  await gamma.signInAs('nora');

  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    await openOpportunities(page, gamma);
    const row = itemNamed(page, longTitle);
    await expect(row).toBeVisible();
    expect(await misfits(page), `${size.width} wide`).toEqual([]);
    const link = row.getByRole('link', { name: longTitle });
    expect(await linesOutside(link), `${size.width} wide`).toEqual([]);
    const lines = await linesOf(link);
    expect(lines.join(''), `${size.width} wide`).toBe(longTitle);
  }

  // Error state preserves the <h1> landmark and recovers on Try again.
  const held = await holdAnswers(page, `**/api/c/${gamma.slug}/opportunities`);
  await page.goto('about:blank');
  await page.goto(`/${gamma.slug}/growth/opportunities`);
  await held.requested;
  held.answer(false);
  await expect(title(page, 'Opportunities')).toBeVisible();
  await expect(page.getByText('Opportunities could not be loaded.')).toBeVisible();
  await page.unroute(`**/api/c/${gamma.slug}/opportunities`);
  await button(page, 'Try again').click();
  await expect(itemNamed(page, longTitle)).toBeVisible();
});
