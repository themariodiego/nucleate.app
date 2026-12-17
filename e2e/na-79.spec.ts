import { outboxSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { auditChapterSetup } from '../scripts/lib/chapter-setup.mjs';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, openEvidencePage, run, show, test } from './support/evidence';
import { startingTasks, welcomePlaybook } from './support/gamma';

const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });

const starterSteps = [
  'Complete your profile',
  'Read the welcome playbook',
  'Join a team',
  'Claim a first task',
  'Connect Claude',
];

function freshChapter(name = 'Nordic') {
  const mark = freshMark();
  const slug = `${name.toLowerCase()}-${mark}`;
  return { name, slug, lead: `${slug}.lead@nucleate.test` };
}

/** Reads invitations for an email from the local outbox. */
async function invitationsTo(page: Page, email: string) {
  const response = await page.request.get(`/api/demo/outbox?to=${email}`, {
    headers: bearer(SEED_TOKEN),
  });
  return outboxSchema.parse(await response.json()).map(({ link }) => link);
}

/** Redacts the secret fragment before displaying an invitation link in an evidence film. */
const withoutItsToken = (link: string) => link.replace(/#.+/, '#… (64 digits)');

/** Completes the first-sign-in name screen shown to a newly invited lead. */
async function completeFirstSignIn(page: Page, chapterName: string, leadName: string) {
  await expect(
    page.getByRole('heading', { level: 1, name: `Welcome to ${chapterName}` }),
  ).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill(leadName);
  await page.getByRole('button', { name: 'Save and continue' }).click();
}

test('AC1: following the setup guide, a new chapter is live with its first lead invited in under 30 minutes', async ({
  page,
}) => {
  const startedAt = Date.now();
  const chapter = freshChapter('Nordic');
  const leadName = 'Freja Example';

  await openEvidencePage(page, 'Set up a new chapter');

  const invitationLink =
    await test.step('Run pnpm chapter:create from the setup guide', async () => {
      const { exitCode, output } = await run(page, [
        'pnpm',
        'chapter:create',
        '--name',
        chapter.name,
        '--slug',
        chapter.slug,
        '--country',
        'DK',
        '--lead',
        chapter.lead,
      ]);
      expect(exitCode).toBe(0);
      expect(output).toContain(`Created the chapter ${chapter.name} at `);
      expect(output).toContain('DKK');
      expect(output).toContain(`Invited ${chapter.lead} to lead it.`);

      const [link = '', ...others] = await invitationsTo(page, chapter.lead);
      expect(others).toEqual([]);
      expect(link).toMatch(/\/invitation#[0-9a-f]{64}$/);
      return link;
    });

  await test.step('The first lead receives a single-use invitation', async () => {
    await show(page, `Invitation to ${chapter.lead}`, withoutItsToken(invitationLink));
  });

  await test.step('The first lead signs in: chapter live in under 30 minutes', async () => {
    await page.goto(invitationLink);
    await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    await expect(page).toHaveURL(`/${chapter.slug}/home`);
    await completeFirstSignIn(page, chapter.name, leadName);

    const signedInLine = page.getByText(
      `You are signed in as ${leadName}, a lead of ${chapter.name}.`,
    );
    await expect(closeUp(signedInLine)).toBeVisible();

    const elapsedMs = Date.now() - startedAt;
    expect(elapsedMs).toBeLessThan(30 * 60_000);

    const health = await page.request.get('/api/health');
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ app: 'nucleate.app' });
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: the guide names every account and setting needed and what each costs', async ({
  page,
}) => {
  const audit = auditChapterSetup();

  expect(audit.readmeLinked).toBe(true);
  expect(audit.paths).toEqual({
    sharedDeployment: true,
    ownDeployment: true,
    timeBudgetUnder30Min: true,
  });
  expect(audit.cliFlags.missing).toEqual([]);
  expect(audit.settings.missing).toEqual([]);
  expect(audit.accounts.filter((entry) => !entry.documented)).toEqual([]);
  expect(audit.starterContent.missing).toEqual([]);
  expect(audit.security).toEqual({
    euResidency: true,
    separateAccountA24: true,
    domainPlanA25: true,
    domainNoteQ60: true,
    resendUsNoteQ19: true,
    productionDemoCheck: true,
  });
  expect(audit.leakedPersonalData).toEqual([]);

  await openEvidencePage(page, 'docs/CHAPTER_SETUP.md');

  await test.step('README links to the guide, covering both paths under 30 minutes', async () => {
    await show(
      page,
      'Setup paths & CLI flags verified',
      [
        'README → docs/CHAPTER_SETUP.md: linked',
        'Path 1 (shared deploy): ~5 minutes',
        'Path 2 (own deploy): 28-min budget',
        `Flags: ${audit.cliFlags.required.join(' ')}`,
      ].join('\n'),
    );
  });

  await test.step('Every account and transparent cost is documented', async () => {
    const accountLines = audit.accounts.map(({ name, cost }) => `${name}: ${cost}`);
    for (const line of accountLines) expect(line.length).toBeLessThanOrEqual(40);
    await show(page, 'Accounts & costs verified', accountLines.join('\n'));
  });

  await test.step('Every Worker binding, variable and secret matches the codebase', async () => {
    await show(
      page,
      `${audit.settings.required.length} settings verified (0 missing)`,
      `${audit.settings.required.join(', ')}\nSecurity: EU, A24, A25, Q60, pnpm check`,
    );
  });
});

test('AC3: the chapter’s starter content is there and ready to edit', async ({ page }) => {
  const chapter = freshChapter('Fjord');
  const leadName = 'Freja Example';

  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: chapter.name, slug: chapter.slug, country: 'DK', lead: chapter.lead },
  });
  expect(started.status()).toBe(201);

  const [link = ''] = await invitationsTo(page, chapter.lead);
  expect(link).toMatch(/\/invitation#[0-9a-f]{64}$/);

  await page.goto(link);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page).toHaveURL(`/${chapter.slug}/home`);
  await completeFirstSignIn(page, chapter.name, leadName);

  await test.step('Home shows the starter onboarding checklist', async () => {
    const checklist = page.getByRole('region', { name: 'Your first steps' });
    await expect(closeUp(checklist.getByRole('heading'))).toHaveText('Your first steps');
    await expect(checklist.getByRole('listitem')).toHaveCount(starterSteps.length);
    for (const step of starterSteps) {
      await expect(checklist.getByText(step, { exact: true })).toBeVisible();
    }
  });

  await test.step('Edit the starter onboarding checklist', async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Manage onboarding' }).click();
    await expect(page).toHaveURL(`/${chapter.slug}/onboarding`);
    await expect(page.getByRole('heading', { name: 'Chapter onboarding' })).toBeVisible();

    await page.locator('summary').filter({ hasText: 'Edit checklist' }).click();
    const form = page.getByRole('group', { name: 'Edit checklist' });
    const customStep = 'Meet your chapter buddy';
    await page.getByLabel('New custom step').fill(customStep);
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().endsWith('/onboarding/manage'),
    );
    await page.getByRole('button', { name: 'Add step', exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(form).not.toHaveAttribute('aria-busy', 'true');

    const added = form.getByText(customStep, { exact: true });
    await added.scrollIntoViewIfNeeded();
    await expect(closeUp(added)).toBeVisible();
  });

  await test.step('Playbooks has the welcome guide, ready to edit and publish', async () => {
    await page.goto(`/${chapter.slug}/playbooks`);
    await page.getByRole('link', { name: welcomePlaybook }).click();
    await expect(page.getByRole('heading', { name: 'Meet your team' })).toBeVisible();

    await page.getByRole('button', { name: 'Edit playbook' }).click();
    await page
      .getByLabel('Guide text')
      .fill('## Welcome to Fjord\nStart here for our chapter handbook and weekly tasks.');
    await page.getByRole('button', { name: 'Preview' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(closeUp(page.getByRole('heading', { name: 'Welcome to Fjord' }))).toBeVisible();
  });

  await test.step('Board lists all three example tasks in Open', async () => {
    await page.goto(`/${chapter.slug}/board`);
    await expect(page.getByRole('main').locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(closeUp(page.getByRole('heading', { level: 2, name: 'Open 3' }))).toBeVisible();
    await expect(page.getByRole('list', { name: 'Open tasks' }).getByRole('link')).toHaveText(
      startingTasks,
    );
  });

  await test.step('An example task can be opened and claimed right away', async () => {
    await page.getByRole('link', { name: startingTasks[0] ?? '' }).click();
    await page.getByRole('button', { name: 'Claim task' }).click();
    const holder = page.getByText('You hold this task.', { exact: true });
    await holder.scrollIntoViewIfNeeded();
    await expect(closeUp(holder)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});
