import { randomBytes } from 'node:crypto';
import { meSchema, outboxSchema, peopleSchema, type Profile } from '@nucleate/shared';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { UnauthorizedError } from '@modelcontextprotocol/client';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { atTheClient, connectorClient } from './support/connector-client';
import { closeUp, openEvidencePage, show, test } from './support/evidence';

// Each test starts a chapter of its own, as `pnpm chapter:create` does: a lead here changes roles
// and removes people, which nobody may do to the demo people every spec shares. People join by
// the invitation in their email, read from the local app's outbox, and say who they are.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
const ownPage = () => ({ Origin: test.info().project.use.baseURL ?? '' });

async function linkTo(request: APIRequestContext, email: string) {
  const outbox = await request.get(`/api/demo/outbox?to=${email}`, { headers: bearer(SEED_TOKEN) });
  return outboxSchema.parse(await outbox.json())[0]?.link ?? '';
}

const said = (name: string, skills: string[] = []): Profile => ({
  name,
  line: '',
  work: '',
  skills,
  wants: [],
  timeZone: null,
  showEmail: false,
});

const people = {
  mira: { name: 'Mira Exampleson', role: 'member', skills: ['Fundraising', 'Events'] },
  soren: { name: 'Søren Sample', role: 'coordinator', skills: ['Design'] },
  ase: { name: 'Åse Example', role: 'member', skills: ['Writing'] },
} as const;
type Who = keyof typeof people;

/**
 * Gamma, a chapter of the test's own: its lead, Greta, signed in on the test's page, and the three
 * people above, each joined by their invitation and named. Each of them is also signed in to a
 * browser of their own, kept as `browsers`, which a test asks the server with as they would.
 */
async function gamma(page: Page, newBrowser: () => Promise<APIRequestContext>) {
  const mark = randomBytes(3).toString('hex');
  const email = (first: string) => `${first}.${mark}@nucleate.test`;
  const slug = `gamma-${mark}`;
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: 'Gamma', slug, lead: email('greta') },
  });
  expect(started.status()).toBe(201);
  await page.goto(await linkTo(page.request, email('greta')));
  await expect(page).toHaveURL(`/${slug}/home`);
  const asPage = { headers: ownPage() };
  const named = await page.request.put(`/api/c/${slug}/me`, {
    ...asPage,
    data: said('Greta Example'),
  });
  expect(named.status()).toBe(200);
  const invite = Object.entries(people).map(([who, { role }]) => ({ email: email(who), role }));
  const invited = await page.request.post(`/api/c/${slug}/invitations`, {
    ...asPage,
    data: { people: invite },
  });
  expect(invited.status()).toBe(201);
  const browsers = {} as Record<Who, APIRequestContext>;
  for (const [who, { name, skills }] of Object.entries(people) as [Who, (typeof people)[Who]][]) {
    const browser = await newBrowser();
    const token = (await linkTo(browser, email(who))).split('#')[1];
    expect((await browser.post('/api/invitation', { ...asPage, data: { token } })).status()).toBe(
      200,
    );
    const saved = await browser.put(`/api/c/${slug}/me`, {
      ...asPage,
      data: said(name, [...skills]),
    });
    expect(saved.status()).toBe(200);
    browsers[who] = browser;
  }
  const listed = await page.request.get(`/api/c/${slug}/people`);
  const ids = peopleSchema.parse(await listed.json()).people;
  const idOf = (who: Who) => ids.find(({ name }) => name === people[who].name)?.id ?? '';
  return { slug, email, browsers, idOf };
}

/** A browser of its own, which keeps its cookies, as a second device would. */
const browserFor =
  (playwright: { request: { newContext: (options: object) => Promise<APIRequestContext> } }) =>
  () =>
    playwright.request.newContext({ baseURL: test.info().project.use.baseURL ?? '' });

/** Signs somebody in on the test's page by a sign-in link, as they would, and waits until they arrive. */
async function signInAs(page: Page, email: string, arrival = /\/home$/) {
  await page.goto('about:blank');
  await page.context().clearCookies();
  const asked = await page.request.post('/api/sign-in/links', {
    headers: ownPage(),
    data: { email },
  });
  expect(asked.status()).toBe(204);
  await page.goto(await linkTo(page.request, email));
  await expect(page).toHaveURL(arrival);
}

const list = (page: Page) => page.getByRole('list', { name: 'People in Gamma' });
const rowOf = (page: Page, name: string) =>
  list(page).getByRole('listitem').filter({ hasText: name });
const search = (page: Page) => page.getByLabel('Search by name or skill');
const dialog = (page: Page) => page.getByRole('dialog');

test('AC1: I open People and see everyone in my chapter with their role, and search by name or skill', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  // A member's view: Mira, signed in on this page.
  await signInAs(page, chapter.email('mira'));

  await test.step('Home leads to People', async () => {
    await page.getByRole('button', { name: 'People' }).click();
    await expect(page).toHaveURL(`/${chapter.slug}/people`);
    await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
  });

  await test.step('Everyone in Gamma, by name, each with their role', async () => {
    const rows = closeUp(list(page)).getByRole('listitem');
    // Teams come with story 2.6: until then a row says nothing of a team.
    await expect(rows).toHaveText([
      /Åse Example\s*Member/,
      /Greta Example\s*Lead/,
      /Mira Exampleson\s*Member · You/,
      /Søren Sample\s*Coordinator/,
    ]);
    // Skills stand as tags, one each.
    await expect(rowOf(page, 'Mira').getByText('Fundraising', { exact: true })).toBeVisible();
    // A member changes nobody: no role to choose, nothing to pause or remove.
    await expect(list(page).getByRole('combobox')).toHaveCount(0);
    await expect(list(page).getByRole('button')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('A name with capitals and a letter of its own: “SØREN”, and “soren” too', async () => {
    await search(page).fill('SØREN');
    await expect(closeUp(list(page)).getByRole('listitem')).toHaveText([/Søren Sample/]);
    await search(page).fill('  soren ');
    await expect(list(page).getByRole('listitem')).toHaveText([/Søren Sample/]);
  });

  await test.step('A name without its accent: “ase” finds Åse', async () => {
    await search(page).fill('ase');
    await expect(closeUp(list(page)).getByRole('listitem')).toHaveText([/Åse Example/]);
  });

  await test.step('A skill: “fundraising” finds Mira', async () => {
    await search(page).fill('fundraising');
    await expect(closeUp(list(page)).getByRole('listitem')).toHaveText([/Mira Exampleson/]);
  });

  await test.step('Nobody matches: the list says so', async () => {
    await search(page).fill('Astrophysics');
    await expect(list(page)).toHaveCount(0);
    await expect(closeUp(page.getByText('Nobody here matches “Astrophysics”.'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: as a lead I change a role, pause and remove, and each time I am asked to confirm', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  const role = page.getByLabel('Role for Åse Example');

  await test.step('A new role for Åse asks first, and Escape changes nothing', async () => {
    await role.selectOption('coordinator');
    await expect(closeUp(dialog(page))).toContainText('Make Åse Example a coordinator?');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(closeUp(role)).toHaveValue('member');
  });

  await test.step('Asked again and confirmed: Åse is a coordinator', async () => {
    await role.selectOption('coordinator');
    await dialog(page).getByRole('button', { name: 'Make coordinator' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(closeUp(rowOf(page, 'Åse'))).toContainText('Coordinator');
    await expect(role).toHaveValue('coordinator');
  });

  await test.step('Pause Søren: asked, confirmed, and his row says Paused', async () => {
    await page.getByRole('button', { name: 'Pause Søren Sample' }).click();
    await expect(closeUp(dialog(page))).toContainText('Pause Søren Sample?');
    await dialog(page).getByRole('button', { name: 'Pause' }).click();
    await expect(closeUp(rowOf(page, 'Søren'))).toContainText('Coordinator · Paused');
    await expect(page.getByRole('button', { name: 'Resume Søren Sample' })).toBeVisible();
  });

  await test.step('Remove Mira: asked, with what it means', async () => {
    await page.getByRole('button', { name: 'Remove Mira Exampleson' }).click();
    await expect(closeUp(dialog(page))).toContainText('Remove Mira Exampleson from Gamma?');
    await expect(dialog(page)).toContainText('What they did stays under their name.');
  });

  await test.step('Confirmed: Mira is no longer in the list', async () => {
    await dialog(page).getByRole('button', { name: 'Remove' }).click();
    await expect(closeUp(list(page)).getByRole('listitem')).toHaveText([
      /Åse Example/,
      /Greta Example/,
      /Søren Sample/,
    ]);
  });

  await test.step('Loaded again, the server has kept all three changes', async () => {
    await page.reload();
    await expect(closeUp(list(page)).getByRole('listitem')).toHaveText([
      /Åse Example\s*Coordinator/,
      /Greta Example\s*Lead · You/,
      /Søren Sample\s*Coordinator · Paused/,
    ]);
  });
});

test('AC3: the last lead of a chapter cannot be removed or made a member', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  const greta = rowOf(page, 'Greta');

  await test.step('Greta is the only lead: her own role cannot be changed, and she cannot be removed', async () => {
    await expect(closeUp(greta)).toContainText(
      'You are the only lead. Make someone else a lead first.',
    );
    await expect(page.getByLabel('Role for Greta Example')).toBeDisabled();
    await expect(greta.getByRole('button')).toHaveCount(0);
  });

  await test.step('The server refuses it all the same: 409', async () => {
    const me = meSchema.parse(await (await page.request.get(`/api/c/${chapter.slug}/me`)).json());
    const at = `/api/c/${chapter.slug}/people/${me.member.id}`;
    const asked = [
      { role: 'member' },
      { role: 'coordinator' },
      { status: 'paused' },
      { status: 'removed' },
    ];
    const statuses = await Promise.all(
      asked.map(async (data) =>
        (await page.request.patch(at, { headers: ownPage(), data })).status(),
      ),
    );
    expect(statuses).toEqual([409, 409, 409, 409]);
    await openEvidencePage(page, 'Greta asks to change herself');
    await show(
      page,
      `/api/c/${chapter.slug}/people/<Greta>`,
      asked.map((body, n) => `${statuses[n]}  PATCH ${JSON.stringify(body)}`).join('\n'),
    );
  });

  await test.step('Once Åse is a lead too, Greta may step down', async () => {
    await page.goto(`/${chapter.slug}/people`);
    await page.getByLabel('Role for Åse Example').selectOption('lead');
    await dialog(page).getByRole('button', { name: 'Make lead' }).click();
    await expect(page.getByLabel('Role for Greta Example')).toBeEnabled();
    await page.getByLabel('Role for Greta Example').selectOption('coordinator');
    await dialog(page).getByRole('button', { name: 'Make coordinator' }).click();
    await expect(closeUp(greta)).toContainText('Coordinator · You');
    // No longer a lead, she changes nobody: Åse is now the last lead.
    await expect(list(page).getByRole('combobox')).toHaveCount(0);
  });
});

test('AC4: a removed member can no longer open the chapter, and her name stays', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  const mira = { id: chapter.idOf('mira'), browser: chapter.browsers.mira };
  const at = `/api/c/${chapter.slug}`;

  // Setup: Mira connects Claude, as she may, in her own chapter.
  await signInAs(page, chapter.email('mira'));
  const client = connectorClient('Claude');
  const consent = await client.askToConnect();
  const cameBackTo = await atTheClient(page, async () => {
    await page.goto(consent.href);
    await page.getByRole('button', { name: 'Allow access' }).click();
  });
  await client.takeAnswer(cameBackTo);
  await (await client.connect()).close();

  await test.step('Greta removes Mira', async () => {
    await signInAs(page, chapter.email('greta'));
    await page.goto(`/${chapter.slug}/people`);
    await page.getByRole('button', { name: 'Remove Mira Exampleson' }).click();
    await dialog(page).getByRole('button', { name: 'Remove' }).click();
    await expect(closeUp(list(page))).not.toContainText('Mira');
  });

  await test.step('Her page keeps her name, and says she is no longer a member', async () => {
    await page.goto(`/${chapter.slug}/people/${mira.id}`);
    await expect(closeUp(page.getByRole('heading', { level: 1 }))).toHaveText('Mira Exampleson');
    await expect(closeUp(page.getByText('No longer a member of Gamma.'))).toBeVisible();
  });

  await test.step('The browser she was signed in on is refused at every route of Gamma, and Claude at /mcp', async () => {
    const routes = ['/me', '/people', `/people/${mira.id}`];
    const statuses = await Promise.all(
      routes.map(async (route) => (await mira.browser.get(`${at}${route}`)).status()),
    );
    expect(statuses).toEqual([404, 404, 404]);
    const connector = await client.connect().then(
      () => 'let in',
      (error: unknown) => (error instanceof UnauthorizedError ? 'refused' : String(error)),
    );
    expect(connector).toBe('refused');
    await openEvidencePage(page, 'Asked as Mira, after she was removed');
    const lines = routes.map((route, n) => `${statuses[n]}  GET ${at}${route}`);
    await show(
      page,
      'Her browser and her Claude',
      [...lines, `Claude at /mcp: ${connector}`].join('\n'),
    );
  });

  await test.step('Signed in again, she is in no chapter', async () => {
    await signInAs(page, chapter.email('mira'), /\/$/);
    await expect(
      closeUp(page.getByRole('heading', { name: 'You are not in a chapter' })),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('At Gamma’s address there is nothing for her', async () => {
    await page.goto(`/${chapter.slug}/people`);
    await expect(
      closeUp(page.getByRole('heading', { name: 'There is no chapter here for you' })),
    ).toBeVisible();
  });
});
