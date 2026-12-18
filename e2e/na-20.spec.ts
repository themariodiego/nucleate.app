import { chapterContentsSchema, outboxSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { closeUp, openEvidencePage, run, show, test } from './support/evidence';

// The command asks the local app, as `pnpm seed` does. A short name is taken for good, and the
// suite runs again and again against one app: every test makes a chapter with a short name of its
// own. No email leaves the machine, so the invitation is read from the local app's outbox.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });

function newChapter(name = 'Gamma') {
  const slug = `${name.toLowerCase()}-${freshMark()}`;
  return { name, slug, lead: `${slug}.lead@nucleate.test` };
}
type Chapter = ReturnType<typeof newChapter>;

/** Each chapter here is at home in Denmark (answer A50; `e2e/chapter-home-currency.spec.ts`). */
const home = ['--country', 'DK'];
const create = (page: Page, { name, slug, lead }: Chapter) =>
  run(page, ['pnpm', 'chapter:create', '--name', name, '--slug', slug, ...home, '--lead', lead]);

/** The invitations that the outbox holds for an email, as the links they carry. */
async function invitationsTo(page: Page, email: string) {
  const headers = bearer(SEED_TOKEN);
  const outbox = await page.request.get(`/api/demo/outbox?to=${email}`, { headers });
  return outboxSchema.parse(await outbox.json()).map(({ link }) => link);
}

/** Creates a chapter with the command, and answers with what it printed and the lead's invitation. */
async function created(page: Page, chapter: Chapter) {
  const { exitCode, output } = await create(page, chapter);
  expect(exitCode).toBe(0);
  const [link = '', ...others] = await invitationsTo(page, chapter.lead);
  expect(others).toEqual([]);
  return { output, link };
}

/** A link as a film shows it: without the token that makes it work. */
const withoutItsToken = (link: string) => link.replace(/#.+/, '#… (64 digits)');

const signedInAsLeadOf = (page: Page, { name, lead }: Chapter) =>
  page.getByText(`You are signed in as ${lead}, a lead of ${name}.`);

async function acceptInvitation(page: Page, link: string) {
  await page.goto(link);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
}

test('AC1: one command creates the workspace and sends the lead an invitation', async ({
  page,
}) => {
  const gamma = newChapter();
  await openEvidencePage(page, 'pnpm chapter:create');
  const link = await test.step('pnpm chapter:create: a name, a short name, an email', async () => {
    const { output, link } = await created(page, gamma);
    expect(output).toContain(`Created the chapter Gamma at ${test.info().project.use.baseURL}/`);
    expect(output).toContain(`Invited ${gamma.lead} to lead it.`);
    return link;
  });
  await test.step('The invitation is in the lead’s email', async () => {
    expect(link).toMatch(/\/invitation#[0-9a-f]{64}$/);
    await show(page, `To ${gamma.lead}`, withoutItsToken(link));
  });
  await test.step('The lead opens it: signed in, a lead of Gamma', async () => {
    await acceptInvitation(page, link);
    await expect(page).toHaveURL(`/${gamma.slug}/home`);
    await expect(closeUp(signedInAsLeadOf(page, gamma))).toBeVisible();
  });
});

test('AC2: the new chapter starts with a welcome playbook, an onboarding checklist and three example tasks', async ({
  page,
}) => {
  const gamma = newChapter();
  await openEvidencePage(page, 'A new chapter');
  const found = await test.step('Gamma is created, and its lead opens the invitation', async () => {
    await acceptInvitation(page, (await created(page, gamma)).link);
    await expect(closeUp(signedInAsLeadOf(page, gamma))).toBeVisible();
    // No screen shows playbooks or tasks yet (Epics 3 and 5): the lead's browser asks for them.
    const contents = await page.request.get(`/api/c/${gamma.slug}/contents`);
    return chapterContentsSchema.parse(await contents.json());
  });
  const titles = (things: { title: string }[]) => things.map(({ title }) => title);

  await test.step('One playbook, the welcome playbook', async () => {
    // Opened inside the step: a step starts on the whole screen, and the one before ended close.
    await openEvidencePage(page, 'What the lead finds in Gamma');
    expect(titles(found.playbooks)).toEqual(['Welcome to your chapter workspace']);
    await show(page, 'Playbooks', titles(found.playbooks).join('\n'));
  });
  await test.step('An onboarding checklist of five steps', async () => {
    expect(found.onboardingSteps).toHaveLength(5);
    const steps = titles(found.onboardingSteps).map((title, at) => `${at + 1}. ${title}`);
    await show(page, 'Onboarding checklist', steps.join('\n'));
  });
  await test.step('Three tasks, each marked as an example', async () => {
    expect(found.tasks.map(({ example }) => example)).toEqual([true, true, true]);
    const tasks = found.tasks.map(
      ({ title, example }) => `${example ? 'Example' : 'Task'}: ${title}`,
    );
    await show(page, 'Tasks', tasks.join('\n'));
  });
});

test('AC3: the person who ran the command cannot open the chapter’s content afterwards', async ({
  page,
  as,
}) => {
  const gamma = newChapter();
  // Every route of a chapter (apps/worker/src/api/api.ts, api/profiles.ts and connector/consent.ts),
  // asked as a page of the app asks, so that what answers is the route's own check of who is asking.
  const routes = ['GET /me', 'GET /contents', 'GET /connector/consent', 'POST /connector/consent']
    .concat('DELETE /connector/approvals', 'PUT /me', 'PUT /me/photo', 'DELETE /me/photo')
    .concat('GET /people/a-member', 'GET /photos/a-photo', 'PUT /events/sample-workshop/signup')
    .map((route) => route.split(' ') as [string, string]);
  const asked = (headers: Record<string, string> = {}) =>
    Promise.all(
      routes.map(async ([method, path]) => {
        const origin = { Origin: test.info().project.use.baseURL ?? '' };
        const address = `/api/c/${gamma.slug}${path}`;
        return (
          await page.request.fetch(address, { method, headers: { ...origin, ...headers } })
        ).status();
      }),
    );

  await openEvidencePage(page, 'The person who runs the command');
  const link = await test.step('The command prints no link and no code', async () => {
    const { output, link } = await created(page, gamma);
    expect(output).not.toMatch(/sign-in|[0-9a-f]{32}/);
    return link;
  });
  await test.step('Neither token opens a route of the chapter: 401', async () => {
    // The person who ran the command holds two: the operator's, and the seed token of the demo data.
    const [operators, seeds] = [
      await asked(bearer(OPERATOR_TOKEN)),
      await asked(bearer(SEED_TOKEN)),
    ];
    expect([operators, seeds]).toEqual([routes.map(() => 401), routes.map(() => 401)]);
    const lines = routes.map(
      ([method, path], at) => `${operators[at]}  ${seeds[at]}  ${method} ${path}`,
    );
    await show(page, `/api/c/${gamma.slug}: operator’s token, seed token`, lines.join('\n'));
    // Nor does the seed token read the chapter's people: that route knows Alpha's and Beta's only.
    const roster = `/api/demo/chapters/${gamma.slug}/roster`;
    expect((await page.request.get(roster, { headers: bearer(SEED_TOKEN) })).status()).toBe(404);
  });
  await test.step('Signed in as herself, Asta finds no chapter there', async () => {
    await as('alpha.lead');
    expect(await asked()).toEqual(routes.map(() => 404));
    await page.goto(`/${gamma.slug}/home`);
    const noChapter = page.getByRole('heading', { name: 'There is no chapter here for you' });
    await expect(closeUp(noChapter)).toBeVisible();
  });
  await test.step('The boundary: here the outbox is the lead’s mailbox', async () => {
    // What no test on one machine can show (question Q50). The seed token does read the outbox,
    // which is how this test has the invitation; only a real email goes to the lead alone.
    expect(await invitationsTo(page, gamma.lead)).toEqual([link]);
    await openEvidencePage(page, 'What this machine cannot show');
    const email = `To ${gamma.lead}\n${withoutItsToken(link)}`;
    await show(page, 'The outbox, read with the seed token', email);
    await show(
      page,
      'So, on this machine',
      'The outbox stands in for the lead’s mailbox. Whoever is at the keyboard could read ' +
        'the invitation. A real email goes to the lead alone (question Q50).',
    );
  });
  await test.step('The lead opens the invitation: the chapter is there', async () => {
    await acceptInvitation(page, link);
    await expect(closeUp(signedInAsLeadOf(page, gamma))).toBeVisible();
    expect((await asked()).slice(0, 2)).toEqual([200, 200]);
  });
});

test('AC4: a short name that is already taken is refused with a clear message', async ({
  page,
}) => {
  const gamma = newChapter();
  const delta = { ...newChapter('Delta'), slug: gamma.slug };
  const refused = async (chapter: Chapter, words: string) => {
    const { exitCode, output } = await create(page, chapter);
    expect(exitCode).toBe(1);
    expect(output).toContain(words);
    expect(output).not.toContain('Created');
    expect(await invitationsTo(page, chapter.lead)).toEqual([]);
  };

  await openEvidencePage(page, 'A short name that is taken');
  const link = await test.step('Gamma takes a short name', async () => {
    return (await created(page, gamma)).link;
  });
  await test.step('The same short name for Delta: refused', async () => {
    await refused(delta, `The short name ${gamma.slug} is already taken. Choose another.`);
  });
  await test.step('So is one the app keeps, and one that is none', async () => {
    await refused({ ...delta, slug: 'api' }, 'The short name api is kept for the app itself.');
    await refused({ ...delta, slug: 'Delta!' }, 'A short name is 2 to 32 small letters');
  });
  await test.step('The short name is still Gamma’s', async () => {
    await acceptInvitation(page, link);
    await expect(page).toHaveURL(`/${gamma.slug}/home`);
    await expect(closeUp(signedInAsLeadOf(page, gamma))).toBeVisible();
  });
});
