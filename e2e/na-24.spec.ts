import { outboxSchema } from '@nucleate/shared';
import { expect, type Cookie, type Page, type Route } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

// A lead starts and fills teams in a chapter of the test's own, started as `pnpm chapter:create`
// starts one: a reset of the demo data, which another spec asks for while this one runs, would
// take Alpha's teams back to the demo data's two. Everybody in it joins by their own invitation,
// read from the local app's outbox, and says their name as their first screen would.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
const ownPage = () => ({ Origin: test.info().project.use.baseURL ?? '' });
const noTimeZone = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };
const onPhone = { width: phone.viewport.width, height: phone.viewport.height };

/** How a test reads the teams of a chapter, as the page does. */
interface Teams {
  people: { id: string; name: string }[];
  teams: { id: string; name: string; members: string[] }[];
}

/**
 * Starts Gamma with its lead and the people named, each with their role, and signs the page in as
 * its lead. `signInAs` puts the page in the shoes of any of them; nobody signs in twice.
 */
async function gammaWith(page: Page, people: Record<string, 'member' | 'coordinator'>) {
  const mark = freshMark();
  const slug = `gamma-${mark}`;
  const email = (who: string) => `${who}.${mark}@nucleate.test`;
  const nameOf = (who: string) => `${who[0]?.toUpperCase() ?? ''}${who.slice(1)} Example`;
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: 'Gamma', slug, country: 'DK', lead: email('lead') },
  });
  expect(started.status()).toBe(201);
  const signedIn = new Map<string, Cookie[]>();
  const join = async (who: string, name: string) => {
    await page.context().clearCookies();
    const outbox = await page.request.get(`/api/demo/outbox?to=${email(who)}`, {
      headers: bearer(SEED_TOKEN),
    });
    const [{ link } = { link: '' }] = outboxSchema.parse(await outbox.json());
    const token = link.split('#')[1];
    const opened = await page.request.post('/api/invitation', {
      headers: ownPage(),
      data: { token },
    });
    expect(opened.status()).toBe(200);
    const named = await page.request.put(`/api/c/${slug}/me`, {
      headers: ownPage(),
      data: { ...noTimeZone, name },
    });
    expect(named.status()).toBe(200);
    signedIn.set(who, await page.context().cookies());
  };
  await join('lead', 'Gamma Lead');
  const invited = await page.request.post(`/api/c/${slug}/invitations`, {
    headers: ownPage(),
    data: { people: Object.entries(people).map(([who, role]) => ({ email: email(who), role })) },
  });
  expect(invited.status()).toBe(201);
  for (const who of Object.keys(people)) await join(who, nameOf(who));
  const signInAs = async (who: string) => {
    await page.context().clearCookies();
    await page.context().addCookies(signedIn.get(who) ?? []);
  };
  await signInAs('lead');

  const teams = async () =>
    (await (await page.request.get(`/api/c/${slug}/teams`)).json()) as Teams;
  const idOf = async (who: string) =>
    (await teams()).people.find(({ name }) => name === nameOf(who))?.id ?? '';
  return {
    slug,
    signInAs,
    nameOf,
    teams,
    /** Starts a team as a lead's page would, and puts the people named on it: what a test needs first. */
    async team(name: string, purpose: string, members: string[] = [], coordinator?: string) {
      const write = async (path: string, data: unknown, method = 'POST') => {
        const sent = await page.request.fetch(`/api/c/${slug}/teams${path}`, {
          method,
          headers: ownPage(),
          data,
        });
        expect(sent.status(), `${method} ${path}`).toBe(200);
        return (await sent.json()) as Teams;
      };
      const made = await write('', { name, purpose });
      const id = made.teams.find((team) => team.name === name)?.id ?? '';
      const ids = await Promise.all(members.map(idOf));
      if (ids.length > 0) await write(`/${id}/members`, { members: ids });
      if (coordinator)
        await write(`/${id}/coordinator`, { member: await idOf(coordinator) }, 'PUT');
      return id;
    },
  };
}

const more = (page: Page) => page.getByRole('button', { name: 'More' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'More' });
const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
const teamList = (page: Page) => page.getByRole('list', { name: 'Teams' });
const teamRow = (page: Page, name: string) =>
  teamList(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name }) });
const members = (page: Page) => page.getByRole('list', { name: 'Members' });
const memberRow = (page: Page, name: string) =>
  members(page).getByRole('listitem').filter({ hasText: name });
const asking = (page: Page) => page.getByRole('list', { name: 'Asking to join' });
const askingRow = (page: Page, name: string) =>
  asking(page).getByRole('listitem').filter({ hasText: name });

test('AC1: as a lead, I create a team with a name and a purpose, and add members and a coordinator', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const name = page.getByLabel('Team name');
  const purpose = page.getByLabel('What the team is for');
  const create = page.getByRole('button', { name: 'Create team' });

  await test.step('Gamma’s lead opens Teams behind More: no teams yet', async () => {
    await page.goto(`/${gamma.slug}/home`);
    await more(page).click();
    await sheet(page).getByRole('link', { name: 'Teams' }).click();
    await expect(page).toHaveURL(`/${gamma.slug}/teams`);
    await expect(title(page, 'Teams')).toBeVisible();
    await expect(closeUp(page.getByText(/^Teams will be listed here/))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Spaces alone are no name, and no purpose', async () => {
    await name.fill('   ');
    await purpose.fill('  ');
    await create.click();
    await expect(closeUp(page.getByText('Enter the team’s name.'))).toBeVisible();
    await expect(closeUp(page.getByText('Say what the team is for.'))).toBeVisible();
    await expect(name).toBeFocused();
  });
  await test.step('She creates Outreach: it is listed at once', async () => {
    await name.fill('Outreach');
    await purpose.fill('Brings new members to the chapter’s events.');
    await create.click();
    const row = teamRow(page, 'Outreach');
    await expect(closeUp(row)).toContainText('Brings new members to the chapter’s events.');
    await expect(row).toContainText('No members yet');
    await expect(name).toHaveValue('');
    await expect(name).toBeFocused();
  });
  await test.step('A second Outreach, in other capitals and spaces: refused', async () => {
    await name.fill('  outreach ');
    await purpose.fill('Another team of the same name.');
    await create.click();
    await expect(
      closeUp(page.getByText('There is a team of this name already. Choose another.')),
    ).toBeVisible();
    await expect(teamList(page).getByRole('listitem')).toHaveCount(1);
  });
  await test.step('She opens Outreach: nobody is on it yet', async () => {
    await teamList(page).getByRole('link', { name: 'Outreach' }).click();
    await expect(title(page, 'Outreach')).toBeVisible();
    await expect(closeUp(page.getByText('Nobody is on this team yet.'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She adds Nora and Carl', async () => {
    const choose = page.getByLabel('Member to add');
    for (const who of ['nora', 'carl']) {
      await choose.selectOption({ label: gamma.nameOf(who) });
      await page.getByRole('button', { name: 'Add to team' }).click();
      await expect(memberRow(page, gamma.nameOf(who))).toBeVisible();
    }
    await expect(closeUp(members(page)).getByRole('listitem')).toContainText([
      'Carl Example',
      'Nora Example',
    ]);
    // Nobody who is on the team is offered again.
    await expect(choose.getByRole('option', { name: 'Nora Example' })).toHaveCount(0);
  });
  await test.step('She makes Nora the team coordinator', async () => {
    await page
      .getByLabel('Team coordinator', { exact: true })
      .selectOption({ label: 'Nora Example' });
    await page.getByRole('button', { name: 'Name team coordinator' }).click();
    const nora = memberRow(page, 'Nora Example');
    await expect(closeUp(nora)).toContainText('Team coordinator');
    await expect(members(page).getByRole('listitem').first()).toContainText('Nora Example');
  });
  await test.step('After a reload: Nora coordinates, Carl is on the team', async () => {
    await page.reload();
    await expect(memberRow(page, 'Nora Example')).toContainText('Team coordinator');
    await expect(closeUp(members(page))).toContainText('Carl Example');
    await expect(memberRow(page, 'Carl Example')).not.toContainText('Team coordinator');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She removes Carl: he leaves the team, and stays off it', async () => {
    await page.getByRole('button', { name: 'Remove Carl Example from the team' }).click();
    await expect(memberRow(page, 'Carl Example')).toHaveCount(0);
    await page.reload();
    await expect(closeUp(members(page).getByRole('listitem'))).toHaveText([/Nora Example/]);
  });
  await test.step('Carl, a member, can create no team', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/teams`);
    // Where the form would stand: between the title's line and the list of teams.
    await expect(closeUp(page.getByText(/^The teams of Gamma:/))).toBeVisible();
    await expect(closeUp(teamList(page).getByRole('link', { name: 'Outreach' }))).toBeVisible();
    await expect(page.getByLabel('Team name')).toHaveCount(0);
    const refused = await page.request.post(`/api/c/${gamma.slug}/teams`, {
      headers: ownPage(),
      data: { name: 'Carl’s own', purpose: 'A team nobody asked for.' },
    });
    expect(refused.status()).toBe(403);
    // The title card begins at the window's top, where a caption lies by default.
    await caption(page, 'Carl, a member, can create no team', 'bottom');
  });
});

test('AC2: everyone in the chapter can see the teams and who is in them', async ({ page, as }) => {
  // Alpha's two teams are the demo data's: a reset gives them again as they were.
  // Alma, a member on no team, comes last: she is the one who opens the teams after.
  for (const [person, who] of [
    ['alpha.lead', 'Asta, a lead'],
    ['alpha.coordinator', 'Aksel, a coordinator'],
    ['alpha.member1', 'Alma, a member on no team'],
  ] as const) {
    await test.step(`${who}: Alpha’s two teams, Events and Partnerships`, async () => {
      await as(person);
      await page.goto('/alpha/teams');
      await expect(closeUp(teamList(page).getByRole('link'))).toHaveText([
        'Events',
        'Partnerships',
      ]);
    });
  }
  await test.step('What each team is for, which Alma reads as everybody does', async () => {
    const purposes = teamList(page).getByRole('listitem').locator('p:first-of-type');
    await expect(closeUp(purposes)).toHaveText([
      'Plans the chapter’s meetups, talks and socials.',
      'Finds sponsors and partners, and keeps them close.',
    ]);
  });
  await test.step('Alma opens Events: Aksel coordinates, with Anton and Asta', async () => {
    await teamList(page).getByRole('link', { name: 'Events' }).click();
    await expect(title(page, 'Events')).toBeVisible();
    await expect(members(page).getByRole('listitem')).toHaveCount(3);
    await expect(members(page).getByRole('listitem').first()).toContainText('Aksel Example');
    await expect(closeUp(memberRow(page, 'Aksel Example'))).toContainText('Team coordinator');
    await expect(closeUp(memberRow(page, 'Anton Example'))).toBeVisible();
    await expect(memberRow(page, 'Asta Example')).toBeVisible();
  });
  await test.step('Each by name and photo only: no email', async () => {
    await expect(closeUp(members(page))).not.toContainText('@');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She opens Partnerships: Agnes, a member, coordinates it', async () => {
    await page.goBack();
    await teamList(page).getByRole('link', { name: 'Partnerships' }).click();
    await expect(closeUp(memberRow(page, 'Agnes Example'))).toContainText('Team coordinator');
    await expect(closeUp(memberRow(page, 'Asta Example'))).toBeVisible();
    await expect(members(page).getByRole('listitem')).toHaveCount(2);
    await expect(members(page)).not.toContainText('@');
  });
  await test.step('On a phone: Teams behind More, and the same teams', async () => {
    await as('alpha.member1');
    await page.setViewportSize(onPhone);
    await page.goto('/alpha/home');
    await more(page).click();
    await expect(closeUp(sheet(page).getByRole('link', { name: 'Teams' }))).toBeVisible();
    await sheet(page).getByRole('link', { name: 'Teams' }).click();
    await expect(closeUp(teamRow(page, 'Events'))).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('A team Alpha does not have, or Beta’s, at Alpha’s address: no team here', async () => {
    for (const team of ['no-such-team', 'demo-beta-team-1']) {
      await page.goto(`/alpha/teams/${team}`);
      await expect(closeUp(title(page, 'There is no team here'))).toBeVisible();
      await expect(page.getByRole('main')).not.toContainText('Outreach');
    }
  });
  await test.step('Beta’s teams, at Beta’s address: nothing of them', async () => {
    await page.goto('/beta/teams');
    await expect(closeUp(title(page, 'There is no chapter here for you'))).toBeVisible();
    expect((await page.request.get('/api/c/beta/teams')).status()).toBe(404);
  });
});

test('AC3: as a member, I ask to join a team, and a lead or its coordinator accepts', async ({
  page,
}) => {
  const gamma = await gammaWith(page, {
    nora: 'member',
    carl: 'member',
    ida: 'member',
    mads: 'coordinator',
  });
  const outreach = await gamma.team(
    'Outreach',
    'Brings new members to the chapter’s events.',
    ['nora'],
    'nora',
  );
  await gamma.team('Website', 'Keeps the chapter’s pages up to date.', ['mads'], 'mads');
  const askToJoin = page.getByRole('button', { name: 'Ask to join' });
  const standing = page.getByRole('status', { name: 'Where you stand' });

  await test.step('Carl, a member, opens Outreach and asks to join', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await expect(title(page, 'Outreach')).toBeVisible();
    await askToJoin.click();
    await expect(closeUp(standing)).toHaveText(
      'You asked to join. A lead or the team coordinator will answer.',
    );
    await expect(askToJoin).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('He asks once: after a reload his request still waits', async () => {
    await page.reload();
    await expect(closeUp(standing)).toHaveText(
      'You asked to join. A lead or the team coordinator will answer.',
    );
    await expect(memberRow(page, 'Carl Example')).toHaveCount(0);
  });
  await test.step('Mads coordinates Website, not Outreach: no request for him', async () => {
    await gamma.signInAs('mads');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    // Where the requests would stand: under the team's members.
    await expect(closeUp(members(page))).toBeVisible();
    await expect(asking(page)).toHaveCount(0);
  });
  await test.step('Nora, Outreach’s team coordinator, sees Carl asking', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await expect(closeUp(askingRow(page, 'Carl Example'))).toBeVisible();
    // While somebody asks, the requests come before the members.
    const [requests, team] = [await asking(page).boundingBox(), await members(page).boundingBox()];
    expect(requests?.y ?? 0).toBeLessThan(team?.y ?? 0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She accepts: Carl is on the team', async () => {
    await page.getByRole('button', { name: 'Accept Carl Example' }).click();
    await expect(closeUp(memberRow(page, 'Carl Example'))).toBeVisible();
    await expect(asking(page)).toHaveCount(0);
  });
  await test.step('Carl sees he is on the team, and may leave it', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await expect(closeUp(standing)).toHaveText('You are on this team.');
    await expect(page.getByRole('button', { name: 'Leave team' })).toBeVisible();
  });
  await test.step('He leaves it: off the list, and he may ask again', async () => {
    await page.getByRole('button', { name: 'Leave team' }).click();
    await expect(memberRow(page, 'Carl Example')).toHaveCount(0);
    await expect(closeUp(askToJoin)).toBeVisible();
    await page.reload();
    await expect(memberRow(page, 'Carl Example')).toHaveCount(0);
  });
  await test.step('Ida asks; Gamma’s lead declines', async () => {
    await gamma.signInAs('ida');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await askToJoin.click();
    await expect(standing).toHaveText(/^You asked to join\./);
    await gamma.signInAs('lead');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await page.getByRole('button', { name: 'Decline Ida Example' }).click();
    await expect(asking(page)).toHaveCount(0);
    await expect(closeUp(members(page))).not.toContainText('Ida Example');
  });
  await test.step('Ida is told, and asks again', async () => {
    await gamma.signInAs('ida');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await expect(closeUp(standing)).toHaveText('Your request was not accepted. You can ask again.');
    await askToJoin.click();
    await expect(standing).toHaveText(/^You asked to join\./);
  });
  await test.step('This time the lead accepts: Ida is on the team', async () => {
    await gamma.signInAs('lead');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await page.getByRole('button', { name: 'Accept Ida Example' }).click();
    await expect(closeUp(memberRow(page, 'Ida Example'))).toBeVisible();
    // Nora and Ida: Carl left a moment ago.
    await expect(members(page).getByRole('listitem')).toHaveCount(2);
  });
});

test('A change the server refuses is taken back, and a toast says so', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.');
  await gamma.signInAs('carl');
  await page.clock.install();
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  await page.route(`**/api/c/${gamma.slug}/teams/${outreach}/requests`, (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.getByRole('button', { name: 'Ask to join' }).click();
  await page.clock.pauseAt(Date.now() + 1_000);
  await expect(
    closeUp(page.getByRole('status').getByText('That did not work. Try again.')),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask to join' })).toBeVisible();
  expect((await gamma.teams()).teams[0]?.members).toEqual([]);
});

test('Carried from story 2.7: the bar keeps its room in a short phone window, More says it opens a dialog, only a modal one holds the page', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const barItems = async () =>
    page
      .getByRole('navigation', { name: 'Places' })
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().height)));
  await page.setViewportSize(onPhone);
  await page.goto('/alpha/home');
  const tall = await barItems();
  // A phone under 664 pixels high: the rail's tighter spacing is the rail's alone.
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await barItems()).toEqual(tall);
  expect(Math.min(...tall)).toBeGreaterThanOrEqual(64);

  await expect(more(page)).toHaveAttribute('aria-haspopup', 'dialog');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(more(page)).toHaveAttribute('aria-haspopup', 'dialog');

  // A dialog that is open and not modal leaves the page to scroll; the sheet, which is, holds it.
  const overflow = () => page.evaluate(() => getComputedStyle(document.documentElement).overflow);
  await page.evaluate(() => {
    const note = document.createElement('dialog');
    note.textContent = 'Not modal';
    document.body.append(note);
    note.show();
  });
  expect(await overflow()).toBe('visible');
  await page.evaluate(() => document.querySelector('dialog:not([aria-label])')?.remove());
  await more(page).click();
  await expect(sheet(page)).toBeVisible();
  expect(await overflow()).toBe('hidden');
});

test('A request accepted while the asker looks shows when the window is in use again', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.');
  const carl = (await gamma.teams()).people.find(({ name }) => name === 'Carl Example')?.id ?? '';
  await gamma.signInAs('carl');
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  await page.getByRole('button', { name: 'Ask to join' }).click();
  const standing = page.getByRole('status', { name: 'Where you stand' });
  await expect(standing).toHaveText(/^You asked to join\./);
  // Gamma's lead accepts on her own device, while Carl's page stands open.
  await gamma.signInAs('lead');
  const accepted = await page.request.post(
    `/api/c/${gamma.slug}/teams/${outreach}/requests/${carl}`,
    { headers: ownPage(), data: { accept: true } },
  );
  expect(accepted.status()).toBe(200);
  await gamma.signInAs('carl');
  await expect(standing).toHaveText(/^You asked to join\./);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(standing).toHaveText('You are on this team.');
  await expect(memberRow(page, 'Carl Example')).toBeVisible();
});

test('A lead’s two selects at every width: labelled, as wide as the list, each button under it', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { 'marie-louise': 'member', carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.', [
    'carl',
  ]);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    // The team coordinator's select is as wide as the list too.
    const coordinator = await page.getByLabel('Team coordinator', { exact: true }).boundingBox();
    const listWidth = Math.round((await members(page).boundingBox())?.width ?? 0);
    expect(Math.round(coordinator?.width ?? 0), `${width}`).toBe(listWidth);
    const choose = page.getByLabel('Member to add');
    await expect(page.getByText('Member to add', { exact: true })).toBeVisible();
    await choose.selectOption({ label: 'Marie-louise Example' });
    const [select, list, add] = await Promise.all([
      choose.boundingBox(),
      members(page).boundingBox(),
      page.getByRole('button', { name: 'Add to team' }).boundingBox(),
    ]);
    expect(Math.round(select?.width ?? 0), `${width}`).toBe(Math.round(list?.width ?? 0));
    expect(add?.y ?? 0, `${width}`).toBeGreaterThanOrEqual(
      (select?.y ?? 0) + (select?.height ?? 0),
    );
    // The chosen name is drawn whole inside the select.
    const room = await choose.evaluate((element) => {
      const style = getComputedStyle(element);
      const measure = document.createElement('canvas').getContext('2d');
      if (!measure) return 0;
      measure.font = `${style.fontSize} ${style.fontFamily}`;
      const text = (element as HTMLSelectElement).selectedOptions[0]?.text ?? '';
      return element.clientWidth - measure.measureText(text).width;
    });
    expect(room, `${width}`).toBeGreaterThan(48);
  }
});

test('Remove by keyboard hands the keyboard to the same button of the next row, and to the heading after the last', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member', ida: 'member' });
  const outreach = await gamma.team(
    'Outreach',
    'Brings new members to the chapter’s events.',
    ['nora', 'carl', 'ida'],
    'nora',
  );
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  const remove = (name: string) =>
    page.getByRole('button', { name: `Remove ${name} Example from the team` });
  // The team coordinator's row, first: its Remove leads to Carl's.
  await remove('Nora').focus();
  await page.keyboard.press('Enter');
  await expect(memberRow(page, 'Nora Example')).toHaveCount(0);
  await expect(remove('Carl')).toBeFocused();
  // Carl is the team coordinator now, above Ida: the last row's Remove leads to his.
  await page
    .getByLabel('Team coordinator', { exact: true })
    .selectOption({ label: 'Carl Example' });
  await page.getByRole('button', { name: 'Name team coordinator' }).click();
  await expect(memberRow(page, 'Carl Example')).toContainText('Team coordinator');
  await remove('Ida').focus();
  await page.keyboard.press('Enter');
  await expect(memberRow(page, 'Ida Example')).toHaveCount(0);
  await expect(remove('Carl')).toBeFocused();
  // The last row: the keyboard goes to the list's heading.
  await page.keyboard.press('Enter');
  await expect(members(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Members' })).toBeFocused();
});

test('A lead’s rows on a phone: one line each, Remove beside the name; Accept and Decline on one line', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member', ida: 'member' });
  const outreach = await gamma.team(
    'Outreach',
    'Brings new members to the chapter’s events.',
    ['nora', 'carl'],
    'nora',
  );
  await gamma.signInAs('ida');
  const asked = await page.request.post(`/api/c/${gamma.slug}/teams/${outreach}/requests`, {
    headers: ownPage(),
  });
  expect(asked.status()).toBe(200);
  await gamma.signInAs('lead');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await expect(members(page).getByRole('listitem')).toHaveCount(2);
    for (const row of await members(page).getByRole('listitem').all()) {
      const [name, remove] = [
        await row.locator('span').filter({ hasText: 'Example' }).first().boundingBox(),
        await row.getByRole('button', { name: /^Remove/ }).boundingBox(),
      ];
      // On the name's line, at its end. The button's own padding is the gap, so its box may begin
      // where the name's column ends.
      expect(remove?.y ?? 0, `${width}`).toBeLessThan((name?.y ?? 0) + (name?.height ?? 0));
      expect(remove?.x ?? 0, `${width}`).toBeGreaterThanOrEqual(
        (name?.x ?? 0) + (name?.width ?? 0),
      );
    }
    const ida = askingRow(page, 'Ida Example');
    const [accept, decline] = [
      await ida.getByRole('button', { name: /^Accept/ }).boundingBox(),
      await ida.getByRole('button', { name: /^Decline/ }).boundingBox(),
    ];
    expect(accept?.y, `${width}`).toBe(decline?.y);
  }
});

test('A create whose answer is lost says so, and the list shows what the server made', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  await page.clock.install();
  await page.goto(`/${gamma.slug}/teams`);
  // The server makes the team; its answer never reaches the page.
  await page.route(`**/api/c/${gamma.slug}/teams`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fetch();
    return route.abort();
  });
  await page.getByLabel('Team name').fill('Outreach');
  await page.getByLabel('What the team is for').fill('Brings new members in.');
  await page.getByRole('button', { name: 'Create team' }).click();
  await page.clock.pauseAt(Date.now() + 1_000);
  await expect(
    closeUp(page.getByRole('status').getByText('No answer. Check the list.')),
  ).toBeVisible();
  await expect(page.getByText('Not created. Try again.')).toHaveCount(0);
  await expect(teamRow(page, 'Outreach')).toBeVisible();
});

test('Two answers that come back out of order: the newer is kept', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member', ida: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.');
  for (const who of ['carl', 'ida']) {
    await gamma.signInAs(who);
    const asked = await page.request.post(`/api/c/${gamma.slug}/teams/${outreach}/requests`, {
      headers: ownPage(),
    });
    expect(asked.status()).toBe(200);
  }
  await gamma.signInAs('lead');
  const { people } = await gamma.teams();
  const carl = people.find(({ name }) => name === 'Carl Example')?.id ?? '';
  const toast = (words: string) => page.getByRole('status').getByText(words, { exact: true });
  // The server takes Carl's accept first and Ida's decline second, so Carl's answer still has
  // Ida asking. The page gets Ida's answer first, and Carl's only once it has shown Ida's.
  const gate: Record<'carlMade' | 'idaShown', (value?: unknown) => void> = {
    carlMade: () => undefined,
    idaShown: () => undefined,
  };
  const carlMade = new Promise((resolve) => (gate.carlMade = resolve));
  const idaShown = new Promise((resolve) => (gate.idaShown = resolve));
  await page.route(`**/teams/${outreach}/requests/*`, async (route) => {
    const isCarl = route.request().url().endsWith(carl);
    if (!isCarl) await carlMade;
    const response = await route.fetch();
    if (isCarl) gate.carlMade();
    if (isCarl) await idaShown;
    await route.fulfill({ response });
  });
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  await page.getByRole('button', { name: 'Accept Carl Example' }).click();
  await page.getByRole('button', { name: 'Decline Ida Example' }).click();
  await expect(toast('Request declined.')).toBeVisible();
  gate.idaShown();
  // Carl's toast is said once the page has taken his answer, the older of the two.
  await expect(toast('Request accepted.')).toBeVisible();
  await expect(asking(page)).toHaveCount(0);
  await expect(members(page).getByRole('listitem')).toHaveText([/Carl Example/]);
});

test('By keyboard: Leave team hands the keyboard to Ask to join, and Ask to join to the sentence that answers it', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.', [
    'carl',
  ]);
  await gamma.signInAs('carl');
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  await page.getByRole('button', { name: 'Leave team' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Ask to join' })).toBeFocused();
  await page.keyboard.press('Enter');
  const standing = page.getByRole('status', { name: 'Where you stand' });
  await expect(standing).toHaveText(/^You asked to join\./);
  await expect(standing).toBeFocused();
});

test('A team that could not be loaded has a title, and Try again loads it', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  let fail = true;
  await page.route('**/api/c/alpha/teams', (route) =>
    fail ? route.fulfill({ status: 500 }) : route.fallback(),
  );
  await page.goto('/alpha/teams/demo-alpha-team-1');
  await expect(title(page, 'This screen could not be loaded')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(title(page, 'Events')).toBeVisible();
});

test('A change somebody else made first: The team changed, and Answered already', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member', ida: 'member' });
  const outreach = await gamma.team(
    'Outreach',
    'Brings new members to the chapter’s events.',
    ['nora', 'ida'],
    'nora',
  );
  const at = `/api/c/${gamma.slug}/teams/${outreach}`;
  const { people } = await gamma.teams();
  const idOf = (name: string) => people.find((person) => person.name === name)?.id ?? '';
  /** Somebody else does something on their own device, while the lead's page stands. */
  const meanwhile = async (who: string, method: string, path: string, data?: unknown) => {
    await gamma.signInAs(who);
    const done = await page.request.fetch(at + path, { method, headers: ownPage(), data });
    expect(done.status(), `${who} ${method} ${path}`).toBe(200);
    await gamma.signInAs('lead');
  };
  await page.clock.install();

  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  await expect(memberRow(page, 'Ida Example')).toBeVisible();
  await meanwhile('ida', 'DELETE', `/members/${idOf('Ida Example')}`);
  await page.getByLabel('Team coordinator', { exact: true }).selectOption({ label: 'Ida Example' });
  await page.getByRole('button', { name: 'Name team coordinator' }).click();
  await page.clock.pauseAt(Date.now() + 1_000);
  await expect(
    closeUp(page.getByRole('status').getByText('The team changed. See it now.')),
  ).toBeVisible();
  await expect(memberRow(page, 'Ida Example')).toHaveCount(0);
  await expect(memberRow(page, 'Nora Example')).toContainText('Team coordinator');
  await page.clock.resume();

  await meanwhile('carl', 'POST', '/requests');
  await page.reload();
  await expect(askingRow(page, 'Carl Example')).toBeVisible();
  await meanwhile('nora', 'POST', `/requests/${idOf('Carl Example')}`, { accept: true });
  await page.getByRole('button', { name: 'Decline Carl Example' }).click();
  await page.clock.pauseAt(Date.now() + 1_000);
  await expect(closeUp(page.getByRole('status').getByText('Answered already.'))).toBeVisible();
  await expect(closeUp(memberRow(page, 'Carl Example'))).toBeVisible();
});

test('By keyboard: Name team coordinator keeps the keyboard on its button', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const outreach = await gamma.team(
    'Outreach',
    'Brings new members to the chapter’s events.',
    ['nora', 'carl'],
    'nora',
  );
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  const coordinator = page.getByLabel('Team coordinator', { exact: true });
  await coordinator.selectOption({ label: 'Carl Example' });
  const name = page.getByRole('button', { name: 'Name team coordinator' });
  await name.focus();
  await page.keyboard.press('Enter');
  await expect(memberRow(page, 'Carl Example')).toContainText('Team coordinator');
  await expect(name).toBeFocused();
  const carl = (await gamma.teams()).people.find(({ name: who }) => who === 'Carl Example');
  await expect(coordinator).toHaveValue(carl?.id ?? '');
});

test('By keyboard: adding the last member hands the keyboard to the sentence that says so', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.', [
    'nora',
  ]);
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  // Gamma's lead and Carl are not on it: two to add, the second the last.
  for (const who of ['Gamma Lead', 'Carl Example']) {
    await page.getByLabel('Member to add').selectOption({ label: who });
    await page.getByRole('button', { name: 'Add to team' }).focus();
    await page.keyboard.press('Enter');
    await expect(memberRow(page, who)).toBeVisible();
  }
  await expect(page.getByLabel('Member to add')).toHaveCount(0);
  await expect(page.getByText('Everybody in Gamma is on this team.')).toBeFocused();
});

test('After Ask to join, a later change to where she stands leaves the keyboard where it is', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.');
  const carl = (await gamma.teams()).people.find(({ name }) => name === 'Carl Example')?.id ?? '';
  await gamma.signInAs('carl');
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  await page.getByRole('button', { name: 'Ask to join' }).focus();
  await page.keyboard.press('Enter');
  const standing = page.getByRole('status', { name: 'Where you stand' });
  await expect(standing).toBeFocused();
  // She moves on to the rail; the lead accepts on her own device; Carl's window comes back.
  const home = page.getByRole('navigation', { name: 'Places' }).getByRole('link', { name: 'Home' });
  await home.focus();
  await gamma.signInAs('lead');
  const accepted = await page.request.post(
    `/api/c/${gamma.slug}/teams/${outreach}/requests/${carl}`,
    { headers: ownPage(), data: { accept: true } },
  );
  expect(accepted.status()).toBe(200);
  await gamma.signInAs('carl');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(standing).toHaveText('You are on this team.');
  await expect(home).toBeFocused();
});

test('At 320 a lead’s rows keep a two-word name on one line beside Remove', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const outreach = await gamma.team(
    'Outreach',
    'Brings new members to the chapter’s events.',
    ['nora', 'carl'],
    'nora',
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`/${gamma.slug}/teams/${outreach}`);
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  const lines = await members(page)
    .getByRole('listitem')
    .locator('span:not([aria-hidden]):not(:has(*))')
    .evaluateAll((words) =>
      words
        .filter((one) => !one.closest('button'))
        .map((one) => {
          const height = one.getBoundingClientRect().height;
          return [
            one.textContent,
            Math.round(height / parseFloat(getComputedStyle(one).lineHeight)),
          ];
        }),
    );
  // A name of about 114 pixels or less keeps one line; the note under the team coordinator's
  // name may take a second.
  expect(lines.filter(([words]) => words !== 'Team coordinator')).toEqual([
    ['Nora Example', 1],
    ['Carl Example', 1],
  ]);
  expect(await misfits(page)).toEqual([]);
});

test('A change refused, or made by somebody else, hands the keyboard to the control back in its place', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.', [
    'carl',
  ]);
  const at = `**/api/c/${gamma.slug}/teams/${outreach}`;
  const refused = (route: Route) => route.fulfill({ status: 500 });
  const status = page.getByRole('status').getByText('That did not work. Try again.');
  const askToJoin = page.getByRole('button', { name: 'Ask to join' });
  const leave = page.getByRole('button', { name: 'Leave team' });

  await test.step('Leave team refused: Leave team is back, with the keyboard', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await page.route(`${at}/members/*`, refused);
    await leave.focus();
    await page.keyboard.press('Enter');
    await expect(status).toBeVisible();
    await expect(leave).toBeFocused();
    await page.unroute(`${at}/members/*`);
  });
  await test.step('Ask to join refused: Ask to join is back, with the keyboard', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await page.route(`${at}/requests`, refused);
    await askToJoin.focus();
    await page.keyboard.press('Enter');
    await expect(status).toBeVisible();
    await expect(askToJoin).toBeFocused();
    await page.unroute(`${at}/requests`);
  });
  await test.step('Adding the last member refused: the form is back, with the keyboard', async () => {
    await gamma.signInAs('lead');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    // Nora and Gamma's lead are not on it: add the lead, then Nora last, refused.
    await page.getByLabel('Member to add').selectOption({ label: 'Gamma Lead' });
    await page.getByRole('button', { name: 'Add to team' }).click();
    await expect(memberRow(page, 'Gamma Lead')).toBeVisible();
    await page.route(`${at}/members`, refused);
    await page.getByLabel('Member to add').selectOption({ label: 'Nora Example' });
    await page.getByRole('button', { name: 'Add to team' }).focus();
    await page.keyboard.press('Enter');
    await expect(status).toBeVisible();
    await expect(page.getByLabel('Member to add')).toBeFocused();
    await page.unroute(`${at}/members`);
  });
  await test.step('Somebody else adds Carl back: Leave team takes Ask to join’s place, and the keyboard', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await leave.focus();
    await page.keyboard.press('Enter');
    await expect(askToJoin).toBeFocused();
    const carl = (await gamma.teams()).people.find(({ name }) => name === 'Carl Example');
    await gamma.signInAs('lead');
    const added = await page.request.post(`/api/c/${gamma.slug}/teams/${outreach}/members`, {
      headers: ownPage(),
      data: { members: [carl?.id] },
    });
    expect(added.status()).toBe(200);
    await gamma.signInAs('carl');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(leave).toBeFocused();
  });
});

test('On a phone, Remove’s focus ring stays inside the card', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const outreach = await gamma.team('Outreach', 'Brings new members to the chapter’s events.', [
    'carl',
  ]);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/${gamma.slug}/teams/${outreach}`);
    await page.getByRole('button', { name: 'Name team coordinator' }).focus();
    await page.keyboard.press('Tab');
    const remove = page.getByRole('button', { name: 'Remove Carl Example from the team' });
    await expect(remove).toBeFocused();
    const [ring, card] = await remove.evaluate((button) => {
      const style = getComputedStyle(button);
      const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const box = button.getBoundingClientRect();
      const around = button.closest('[class*="rounded-card"]')?.getBoundingClientRect();
      return [
        { left: box.left - reach, right: box.right + reach },
        { left: around?.left ?? 0, right: around?.right ?? 0 },
      ];
    });
    expect(ring.right, `${width}`).toBeLessThanOrEqual(card.right);
    expect(ring.left, `${width}`).toBeGreaterThanOrEqual(card.left);
  }
});
