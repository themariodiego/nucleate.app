import { UnauthorizedError } from '@modelcontextprotocol/client';
import { meSchema, outboxSchema, peopleSchema, teamsSchema, type Profile } from '@nucleate/shared';
import { expect, type APIRequestContext, type Page, type Route } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { atTheClient, connectorClient } from './support/connector-client';
import { closeUp, openEvidencePage, show, test } from './support/evidence';
import { misfits } from './support/measure';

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
 * Gamma, a chapter of the test's own: its lead, Greta, signed in on the test's page; the three
 * people above, each joined by their invitation and named, and each signed in to a browser of
 * their own (`browsers`); and a team, Outreach, with Mira and Søren on it.
 */
async function gamma(page: Page, newBrowser: () => Promise<APIRequestContext>) {
  const mark = freshMark();
  const email = (first: string) => `${first}.${mark}@nucleate.test`;
  const slug = `gamma-${mark}`;
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: 'Gamma', slug, country: 'DK', lead: email('greta') },
  });
  expect(started.status()).toBe(201);
  await page.goto(await linkTo(page.request, email('greta')));
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page).toHaveURL(`/${slug}/home`);
  const asPage = { headers: ownPage() };
  const at = `/api/c/${slug}`;
  const named = await page.request.put(`${at}/me`, { ...asPage, data: said('Greta Example') });
  expect(named.status()).toBe(200);
  const invite = Object.entries(people).map(([who, { role }]) => ({ email: email(who), role }));
  const invited = await page.request.post(`${at}/invitations`, {
    ...asPage,
    data: { people: invite },
  });
  expect(invited.status()).toBe(201);
  const browsers = {} as Record<Who, APIRequestContext>;
  for (const [who, { name, skills }] of Object.entries(people) as [Who, (typeof people)[Who]][]) {
    const browser = await newBrowser();
    const token = (await linkTo(browser, email(who))).split('#')[1];
    const opened = await browser.post('/api/invitation', { ...asPage, data: { token } });
    expect(opened.status()).toBe(200);
    const saved = await browser.put(`${at}/me`, { ...asPage, data: said(name, [...skills]) });
    expect(saved.status()).toBe(200);
    browsers[who] = browser;
  }
  const listed = peopleSchema.parse(await (await page.request.get(`${at}/people`)).json());
  const idOf = (who: Who) => listed.people.find(({ name }) => name === people[who].name)?.id ?? '';
  const team = { name: 'Outreach', purpose: 'Brings new members in.' };
  const made = await page.request.post(`${at}/teams`, { ...asPage, data: team });
  const outreach = teamsSchema.parse(await made.json()).teams[0]?.id ?? '';
  const members = [idOf('mira'), idOf('soren')];
  const added = await page.request.post(`${at}/teams/${outreach}/members`, {
    ...asPage,
    data: { members },
  });
  expect(added.status()).toBe(200);
  await page.reload();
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
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(arrival);
}

const list = (page: Page) => page.getByRole('list', { name: 'People in Gamma' });
const rowOf = (page: Page, name: string) =>
  list(page).getByRole('listitem').filter({ hasText: name });
const search = (page: Page) => page.getByLabel('Search by name or skill');
const sheet = (page: Page) => page.getByRole('dialog');

/** Opens what a lead can change of one person, from their row. */
async function change(page: Page, name: string) {
  await page.getByRole('button', { name: `Change ${name}` }).click();
  await expect(sheet(page)).toBeVisible();
}

test('AC1: I open People and see everyone in my chapter with their team and role, and search by name or skill', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  // A member's view: Mira, signed in on this page.
  await signInAs(page, chapter.email('mira'));

  await test.step('More: People is the first of the chapter’s pages', async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await expect(closeUp(sheet(page).getByRole('link', { name: 'People' }))).toBeFocused();
  });

  await test.step('People: everyone in Gamma, by name', async () => {
    await sheet(page).getByRole('link', { name: 'People' }).click();
    await expect(page).toHaveURL(`/${chapter.slug}/people`);
    await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
    await expect(list(page).getByRole('listitem')).toHaveText([
      /Åse Example\s*Member\s*On no team yet/,
      /Greta Example\s*Lead\s*On no team yet/,
      /Mira Exampleson\s*Member · You\s*On Outreach/,
      /Søren Sample\s*Coordinator\s*On Outreach/,
    ]);
  });

  // One person a step: a row with its role and its team is what a close-up has room for.
  for (const [name, says] of [
    ['Åse', 'Åse: a member, on no team yet'],
    ['Greta', 'Greta: the lead, on no team yet'],
    ['Mira', 'Mira herself: a member, on Outreach, her skills as tags'],
    ['Søren', 'Søren: a coordinator, on Outreach'],
  ] as const) {
    await test.step(says, async () => {
      await rowOf(page, name).scrollIntoViewIfNeeded();
      await expect(closeUp(rowOf(page, name))).toBeVisible();
    });
  }
  await expect(rowOf(page, 'Mira').getByText('Fundraising', { exact: true })).toBeVisible();

  await test.step('A member changes nobody: no Change on any row', async () => {
    await expect(closeUp(rowOf(page, 'Søren'))).toBeVisible();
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

  await test.step('Åse: a lead chooses what to change', async () => {
    await change(page, 'Åse Example');
    await expect(closeUp(sheet(page).getByRole('heading', { name: 'Åse Example' }))).toBeVisible();
    await expect(
      closeUp(sheet(page).getByRole('button', { name: 'Make coordinator' })),
    ).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'Remove from Gamma' })).toBeVisible();
  });

  // Each question has a step of its own, and rests on film while it is asked: the film runs about a
  // second behind the page, and a question answered in the same step would never reach it.
  const question = (asked: string) => sheet(page).getByRole('heading', { name: asked });

  await test.step('A new role asks first: “Make Åse Example a coordinator?”', async () => {
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    await expect(closeUp(question('Make Åse Example a coordinator?'))).toBeVisible();
    await expect(
      closeUp(sheet(page).getByRole('button', { name: 'Make coordinator' })),
    ).toBeVisible();
  });

  await test.step('Escape changes nothing: Åse is still a member', async () => {
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(closeUp(rowOf(page, 'Åse'))).toContainText('Member');
  });

  await test.step('Asked again, the same question', async () => {
    await change(page, 'Åse Example');
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    await expect(closeUp(question('Make Åse Example a coordinator?'))).toBeVisible();
  });

  await test.step('Confirmed: Åse is a coordinator', async () => {
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(closeUp(rowOf(page, 'Åse'))).toContainText('Coordinator');
  });

  await test.step('Pause Søren: asked first, with what it means', async () => {
    await change(page, 'Søren Sample');
    await sheet(page).getByRole('button', { name: 'Pause membership' }).click();
    await expect(closeUp(question('Pause Søren Sample?'))).toBeVisible();
    await expect(closeUp(sheet(page).getByText(/until a lead resumes them/))).toBeVisible();
  });

  await test.step('Confirmed: his row says Paused', async () => {
    await sheet(page).getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(closeUp(rowOf(page, 'Søren'))).toContainText('Coordinator · Paused');
  });

  await test.step('Remove Mira: asked, with what it means', async () => {
    await change(page, 'Mira Exampleson');
    await sheet(page).getByRole('button', { name: 'Remove from Gamma' }).click();
    const question = sheet(page).getByRole('heading', {
      name: 'Remove Mira Exampleson from Gamma?',
    });
    await expect(closeUp(question)).toBeVisible();
    await expect(
      closeUp(sheet(page).getByText(/What they did stays under their name\./)),
    ).toBeVisible();
  });

  await test.step('Confirmed: Mira is no longer in the list, between Greta and Søren', async () => {
    await sheet(page).getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(list(page).getByRole('listitem')).toHaveText([
      /Åse Example/,
      /Greta Example/,
      /Søren Sample/,
    ]);
    await expect(closeUp(rowOf(page, 'Greta').getByText(/^You are the only lead/))).toBeVisible();
    await expect(closeUp(page.getByRole('link', { name: 'Søren Sample' }))).toBeVisible();
  });

  await test.step('Loaded again: Åse is still a coordinator', async () => {
    await page.reload();
    await expect(list(page).getByRole('listitem')).toHaveText([
      /Åse Example\s*Coordinator/,
      /Greta Example\s*Lead · You/,
      /Søren Sample\s*Coordinator · Paused/,
    ]);
    await expect(closeUp(rowOf(page, 'Åse'))).toContainText('Coordinator');
  });

  await test.step('And Søren is still paused, with nobody between him and Greta', async () => {
    await expect(closeUp(rowOf(page, 'Greta').getByText(/^You are the only lead/))).toBeVisible();
    await expect(closeUp(rowOf(page, 'Søren'))).toContainText('Coordinator · Paused');
    // He is on no team's list while paused, and the row says nothing of teams.
    await expect(rowOf(page, 'Søren')).not.toContainText('team');
  });

  await test.step('Resume Søren: asked, with what it means for Claude', async () => {
    await change(page, 'Søren Sample');
    await sheet(page).getByRole('button', { name: 'Resume membership' }).click();
    await expect(
      closeUp(sheet(page).getByRole('heading', { name: 'Resume Søren Sample?' })),
    ).toBeVisible();
    await expect(closeUp(sheet(page).getByText(/has to be connected again\./))).toBeVisible();
  });

  await test.step('Resumed: a coordinator again, on Outreach again', async () => {
    await sheet(page).getByRole('button', { name: 'Resume', exact: true }).click();
    await expect(rowOf(page, 'Søren')).toContainText('On Outreach');
    // The toast lies over the last row's foot on the film until it leaves, four seconds on.
    await expect(page.getByText('Membership resumed.')).toBeHidden({ timeout: 10_000 });
    await expect(closeUp(rowOf(page, 'Søren'))).toContainText('On Outreach');
    await expect(rowOf(page, 'Søren')).toContainText('Coordinator');
    await expect(rowOf(page, 'Søren')).not.toContainText('Paused');
  });
});

test('AC3: the last lead of a chapter cannot be removed or made a member', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  const greta = rowOf(page, 'Greta');

  await test.step('Greta is the only lead: nothing on her row changes her', async () => {
    await expect(closeUp(greta)).toContainText(
      'You are the only lead. Make someone else a lead first.',
    );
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

  await test.step('Once Åse is a lead too, Greta may step down, and is told what it means', async () => {
    await page.goto(`/${chapter.slug}/people`);
    await change(page, 'Åse Example');
    await sheet(page).getByRole('button', { name: 'Make lead' }).click();
    await sheet(page).getByRole('button', { name: 'Make lead' }).click();
    await change(page, 'Greta Example');
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    const question = sheet(page).getByRole('heading', { name: 'Make yourself a coordinator?' });
    await expect(closeUp(question)).toBeVisible();
    await expect(closeUp(sheet(page).getByText(/You will no longer be a lead/))).toBeVisible();
  });

  await test.step('Confirmed: she is a coordinator, and changes nobody now', async () => {
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    await expect(closeUp(greta)).toContainText('Coordinator · You');
    await expect(list(page).getByRole('button')).toHaveCount(0);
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
    await change(page, 'Mira Exampleson');
    await sheet(page).getByRole('button', { name: 'Remove from Gamma' }).click();
    await sheet(page).getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(list(page)).not.toContainText('Mira');
    // Where she stood: between Greta's last line and Søren.
    await expect(closeUp(rowOf(page, 'Greta').getByText(/^You are the only lead/))).toBeVisible();
    await expect(closeUp(page.getByRole('link', { name: 'Søren Sample' }))).toBeVisible();
  });

  await test.step('Her page keeps her name, and tells a lead she is no longer a member', async () => {
    await page.goto(`/${chapter.slug}/people/${mira.id}`);
    await expect(closeUp(page.getByRole('heading', { level: 1 }))).toHaveText('Mira Exampleson');
    await expect(closeUp(page.getByText('No longer a member of Gamma.'))).toBeVisible();
  });

  await test.step('The browser she was signed in on is refused at every route of Gamma, and Claude at /mcp', async () => {
    const routes = ['/me', '/people', `/people/${mira.id}`, '/teams'];
    const statuses = await Promise.all(
      routes.map(async (route) => (await mira.browser.get(`${at}${route}`)).status()),
    );
    expect(statuses).toEqual([404, 404, 404, 404]);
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
    // True of somebody removed and of somebody paused, whom a lead resumes.
    await expect(
      closeUp(
        page.getByText(
          'No chapter has you as a member now. A lead of your chapter can let you in again.',
        ),
      ),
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

  await test.step('In no chapter at all, she is offered Sign out, not a chapter to go to', async () => {
    await expect(closeUp(page.getByRole('button', { name: 'Sign out' }))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to your chapter' })).toHaveCount(0);
  });
});

test('By keyboard alone a lead pauses and removes, and the keyboard is never left on nothing', async ({
  page,
  playwright,
}) => {
  await gamma(page, browserFor(playwright));
  await page.goto(page.url().replace(/\/home$/, '/people'));
  const changeSoren = page.getByRole('button', { name: 'Change Søren Sample' });
  await changeSoren.focus();
  await page.keyboard.press('Enter');
  // Søren is a coordinator: Make lead, Make member, then Pause membership.
  await expect(sheet(page).getByRole('button', { name: 'Make lead' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(sheet(page).getByRole('button', { name: 'Pause membership' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(sheet(page).getByRole('button', { name: 'Pause', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toBeHidden();
  await expect(rowOf(page, 'Søren')).toContainText('Coordinator · Paused');
  await expect(changeSoren).toBeFocused();

  await page.keyboard.press('Enter');
  for (let tab = 0; tab < 3; tab += 1) await page.keyboard.press('Tab');
  await expect(sheet(page).getByRole('button', { name: 'Remove from Gamma' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(rowOf(page, 'Søren')).toHaveCount(0);
  // The last row left: the keyboard is on the same button of the row before it.
  await expect(page.getByRole('button', { name: 'Change Mira Exampleson' })).toBeFocused();
});

test('A refused change and one with no answer are taken back with a message; a double click makes one', async ({
  page,
  playwright,
}) => {
  await gamma(page, browserFor(playwright));
  await page.goto(page.url().replace(/\/home$/, '/people'));
  const toCoordinator = async (
    confirm = (button: ReturnType<Page['getByRole']>) => button.click(),
  ) => {
    await change(page, 'Åse Example');
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    await confirm(sheet(page).getByRole('button', { name: 'Make coordinator' }));
  };
  const changes = '**/api/c/*/people/*';

  await page.route(changes, (route) => route.fulfill({ status: 500 }));
  await toCoordinator();
  await expect(page.getByText('That did not work. Try again.')).toBeVisible();
  await expect(rowOf(page, 'Åse')).toContainText('Member');

  await page.unroute(changes);
  await page.route(changes, (route) => route.abort());
  await toCoordinator();
  await expect(page.getByText('No answer. Check the list.')).toBeVisible();
  await expect(rowOf(page, 'Åse')).toContainText('Member');
  await page.unroute(changes);

  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') sent.push(request.url());
  });
  // Whatever stands under the sheet, a link or another row's Change, would hear the second click
  // of the gesture: the page counts every such click that reaches it.
  await page.evaluate(() => {
    document.addEventListener('click', (event) => {
      if (event.detail > 1) document.body.dataset.secondClicks = 'heard';
    });
  });
  const at = page.url();
  await toCoordinator((button) => button.dblclick());
  await expect(rowOf(page, 'Åse')).toContainText('Coordinator');
  expect(sent).toHaveLength(1);
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('body')).not.toHaveAttribute('data-second-clicks');
  expect(page.url()).toBe(at);
});

test('On a phone of 320, a lead’s list keeps names of 60 letters, many skills and Change inside each card', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  const longest = 'Maximilianealexandrakonstantinopouloswolfeschlegelsteinerinx';
  expect(longest).toHaveLength(60);
  const skills = Array.from({ length: 12 }, (_, at) => `Skill number ${at + 1}`);
  const renamed = await chapter.browsers.ase.put(`/api/c/${chapter.slug}/me`, {
    headers: ownPage(),
    data: said(longest, skills),
  });
  expect(renamed.status()).toBe(200);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`/${chapter.slug}/people`);
  await expect(rowOf(page, longest)).toBeVisible();
  const avatar = rowOf(page, longest).locator('img, [aria-hidden]').first();
  expect(await avatar.boundingBox()).toMatchObject({ width: 32, height: 32 });
  const changeIt = page.getByRole('button', { name: `Change ${longest}` });
  await expect(changeIt).toBeInViewport();
  expect(await misfits(page)).toEqual([]);
  // The role and team lines take the row's whole width, from its left edge, as the tags do; on a
  // computer they stand under the name, beside the photo.
  const leftOf = async (thing: ReturnType<Page['getByText']>) => (await thing.boundingBox())?.x;
  const row = rowOf(page, longest);
  const [role, team, tag] = [
    row.getByText('Member', { exact: true }),
    row.getByText('On no team yet'),
    row.getByText('Skill number 1', { exact: true }),
  ];
  expect([await leftOf(role), await leftOf(team)]).toEqual([
    await leftOf(avatar),
    await leftOf(avatar),
  ]);
  expect(await leftOf(tag)).toBe(await leftOf(avatar));
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = row.getByRole('link', { name: longest });
  expect([await leftOf(role), await leftOf(team)]).toEqual([
    await leftOf(name),
    await leftOf(name),
  ]);
  await page.setViewportSize({ width: 320, height: 568 });
  await changeIt.click();
  await sheet(page).getByRole('button', { name: 'Remove from Gamma' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Remove', exact: true })).toBeInViewport();
  expect(await misfits(page)).toEqual([]);
});

test('A lead whose own step down is not made keeps the lead role on screen and the keyboard on her Change', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  const makeLead = await page.request.patch(
    `/api/c/${chapter.slug}/people/${chapter.idOf('ase')}`,
    {
      headers: ownPage(),
      data: { role: 'lead' },
    },
  );
  expect(makeLead.status()).toBe(200);
  await page.goto(`/${chapter.slug}/people`);
  const own = page.getByRole('button', { name: 'Change Greta Example' });
  const changes = '**/api/c/*/people/*';
  for (const fails of [
    (route: Route) => route.fulfill({ status: 500 }),
    (route: Route) => route.abort(),
  ]) {
    await page.route(changes, fails);
    await own.focus();
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByRole('button', { name: 'Make coordinator' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByRole('button', { name: 'Make coordinator' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeHidden();
    await expect(rowOf(page, 'Greta')).toContainText('Lead · You');
    await expect(own).toBeFocused();
    await page.unroute(changes);
  }
  // Still a lead to the shell: the way to the invitations, a lead's page, is in her More sheet.
  await page.getByRole('button', { name: 'More' }).click();
  await expect(
    page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: 'Invitations' }),
  ).toBeVisible();
});

test('A search for a long word without spaces, or a pasted address, finds nobody inside its card at every size', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  for (const typed of [
    'Supercalifragilisticexpialidocious',
    'bartholomew.exampleton@biochemistry.university.example',
  ]) {
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await search(page).fill(typed);
      await expect(page.getByText(`Nobody here matches “${typed}”.`)).toBeVisible();
      expect(await misfits(page), `${typed} at ${width}`).toEqual([]);
    }
  }
});

test('A change refused as not a lead’s, as somebody gone, or as leaving no lead says which', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  const changes = '**/api/c/*/people/*';
  for (const [status, body, said] of [
    [403, '', 'Only a lead can do that.'],
    [404, '', 'This person is no longer here.'],
    [409, JSON.stringify({ refused: 'lastLead' }), 'A chapter needs a lead.'],
  ] as const) {
    await page.route(changes, (route) =>
      route.fulfill({ status, body, contentType: 'application/json' }),
    );
    await change(page, 'Åse Example');
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
    await expect(page.getByText(said), String(status)).toBeVisible();
    await expect(rowOf(page, 'Åse')).toContainText('Member');
    await page.unroute(changes);
  }
});

test('A removal that is refused gives the keyboard back to the row that returns', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  await page.route('**/api/c/*/people/*', (route) => route.fulfill({ status: 500 }));
  const changeMira = page.getByRole('button', { name: 'Change Mira Exampleson' });
  await changeMira.focus();
  await page.keyboard.press('Enter');
  for (let tab = 0; tab < 3; tab += 1) await page.keyboard.press('Tab');
  await expect(sheet(page).getByRole('button', { name: 'Remove from Gamma' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByText('That did not work. Try again.')).toBeVisible();
  await expect(rowOf(page, 'Mira')).toBeVisible();
  await expect(changeMira).toBeFocused();

  // Once, as the row returned: a search that hides her row and shows it again leaves the keyboard
  // in the search, with every letter typed.
  await search(page).focus();
  // "sør" finds Søren alone; "sø" finds Mira Exampleson too.
  await page.keyboard.type('sør');
  await expect(rowOf(page, 'Mira')).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(rowOf(page, 'Mira')).toBeVisible();
  await page.keyboard.type('ren');
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue('søren');
  await expect(sheet(page)).toBeHidden();
});

test('A list asked for before a change and answered after it does not take the change back', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  // The page's own first list is in before anything is held back.
  await expect(list(page).getByRole('listitem')).toHaveCount(4);
  // A refused change asks for the list anew; this list is read at once and answered late.
  await page.route('**/api/c/*/people/*', (route) => route.fulfill({ status: 500 }), { times: 1 });
  let answerLate = true;
  const opened: (() => void)[] = [];
  const gate = new Promise<void>((open) => opened.push(open));
  const release = () => {
    for (const open of opened) open();
  };
  await page.route(`**/api/c/${chapter.slug}/people`, async (route) => {
    if (!answerLate) return route.continue();
    answerLate = false;
    const read = await route.fetch();
    // Answered once the server has answered the pause below.
    await gate;
    await route.fulfill({ response: read });
  });
  const late = page.waitForResponse((response) =>
    response.url().endsWith(`/api/c/${chapter.slug}/people`),
  );
  await change(page, 'Åse Example');
  await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
  await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
  await expect(page.getByText('That did not work. Try again.')).toBeVisible();

  await change(page, 'Søren Sample');
  await sheet(page).getByRole('button', { name: 'Pause membership' }).click();
  await sheet(page).getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(rowOf(page, 'Søren')).toContainText('Paused');
  await expect(page.getByText('Membership paused.')).toBeVisible();
  release();
  // The late list, read before the pause, arrives now: once the page has read it and drawn ten
  // frames, the pause is where it was.
  await (await late).finished();
  for (let frame = 0; frame < 10; frame += 1) {
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(drawn)));
  }
  await expect(rowOf(page, 'Søren')).toContainText('Paused', { timeout: 0 });
});

test('Two changes answered in the other order are both kept', async ({ page, playwright }) => {
  const chapter = await gamma(page, browserFor(playwright));
  await page.goto(`/${chapter.slug}/people`);
  await expect(list(page).getByRole('listitem')).toHaveCount(4);
  // Åse's new role is made at once and answered only after Søren's pause has been.
  const opened: (() => void)[] = [];
  const gate = new Promise<void>((open) => opened.push(open));
  let first = true;
  await page.route('**/api/c/*/people/*', async (route) => {
    if (!first) return route.continue();
    first = false;
    const made = await route.fetch();
    await gate;
    await route.fulfill({ response: made });
  });
  await change(page, 'Åse Example');
  await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
  await sheet(page).getByRole('button', { name: 'Make coordinator' }).click();
  await change(page, 'Søren Sample');
  await sheet(page).getByRole('button', { name: 'Pause membership' }).click();
  await sheet(page).getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByText('Membership paused.')).toBeVisible();
  for (const open of opened) open();
  await expect(page.getByText('Role changed.')).toBeVisible();
  await expect(rowOf(page, 'Åse')).toContainText('Coordinator');
  await expect(rowOf(page, 'Søren')).toContainText('Paused');
});

test('Between a resume and the teams asked for anew, the row says nothing of teams', async ({
  page,
  playwright,
}) => {
  const chapter = await gamma(page, browserFor(playwright));
  const paused = await page.request.patch(
    `/api/c/${chapter.slug}/people/${chapter.idOf('soren')}`,
    {
      headers: ownPage(),
      data: { status: 'paused' },
    },
  );
  expect(paused.status()).toBe(200);
  await page.goto(`/${chapter.slug}/people`);
  await expect(rowOf(page, 'Søren')).toContainText('Paused');
  // The teams asked for anew after the resume are answered only when the test says so.
  const opened: (() => void)[] = [];
  const gate = new Promise<void>((open) => opened.push(open));
  await page.route(`**/api/c/${chapter.slug}/teams`, async (route) => {
    const read = await route.fetch();
    await gate;
    await route.fulfill({ response: read });
  });
  await change(page, 'Søren Sample');
  await sheet(page).getByRole('button', { name: 'Resume membership' }).click();
  await sheet(page).getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByText('Membership resumed.')).toBeVisible();
  await expect(rowOf(page, 'Søren')).not.toContainText('Paused');
  await expect(rowOf(page, 'Søren')).not.toContainText('team');
  for (const open of opened) open();
  await expect(rowOf(page, 'Søren')).toContainText('On Outreach');
});
