import { outboxSchema, pendingInvitationsSchema } from '@nucleate/shared';
import { expect, type Page, type Route } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, openEvidencePage, show, test } from './support/evidence';
import { misfits } from './support/measure';
import { returnToMemberTab } from './support/member-tab';

// A lead invites into a chapter of the test's own, started as `pnpm chapter:create` starts one: a
// reset of the demo data, which another spec asks for while this one runs, takes the invitations
// into Alpha with it, and a chapter of its own has no invitation but the test's. No email leaves
// the machine: an invitation is read from the local app's outbox, newest first.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
const ownPage = () => ({ Origin: test.info().project.use.baseURL ?? '' });

async function invitationsTo(page: Page, email: string) {
  const headers = bearer(SEED_TOKEN);
  const outbox = await page.request.get(`/api/demo/outbox?to=${email}`, { headers });
  return outboxSchema.parse(await outbox.json()).map(({ link }) => link);
}

/** A link as a film shows it: without the token that makes it work. */
const withoutItsToken = (link = '') => link.replace(/#.+/, '#… (64 digits)');

const noTimeZone = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };

/** Starts a chapter, signs its lead in by her invitation, and names people nobody has invited yet. */
async function chapterWithItsLead(page: Page, name = 'Gamma') {
  const mark = freshMark();
  const [slug, lead] = [`${name.toLowerCase()}-${mark}`, `lead.${mark}@nucleate.test`];
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name, slug, country: 'DK', lead },
  });
  expect(started.status()).toBe(201);
  await page.goto((await invitationsTo(page, lead))[0] ?? '');
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page).toHaveURL(`/${slug}/home`);
  // Until her first screen is drawn: a test that then opens a link in a browser where nobody is
  // signed in would otherwise take the cookie from a request of this screen, which sends the page
  // to "/".
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  // Setup: she says her name as her first screen would (story 2.4), and Home is hers.
  const named = await page.request.put(`/api/c/${slug}/me`, {
    headers: ownPage(),
    data: { ...noTimeZone, name: 'Gamma Lead' },
  });
  expect(named.status()).toBe(200);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  return { name, slug, lead, person: (first: string) => `${first}.${mark}@nucleate.test` };
}
type Chapter = Awaited<ReturnType<typeof chapterWithItsLead>>;

/** Invites as the lead's own page would, without the screen: what a test needs before it starts. */
async function invited(page: Page, { slug }: Chapter, ...people: [string, string][]) {
  const data = { people: people.map(([email, role]) => ({ email, role })) };
  const sent = await page.request.post(`/api/c/${slug}/invitations`, { headers: ownPage(), data });
  expect(sent.status()).toBe(201);
}

/** Lets days pass for the invitations to one address, and for nothing else on the server. */
async function daysPass(page: Page, email: string, days: number) {
  const data = { email, minutes: days * 24 * 60 };
  const headers = bearer(SEED_TOKEN);
  expect((await page.request.post('/api/demo/minutes-pass', { headers, data })).status()).toBe(204);
}

const pending = (page: Page) => page.getByRole('region', { name: 'Pending invitations' });
const pendingFor = (page: Page, email: string) =>
  pending(page).getByRole('listitem').filter({ hasText: email });
/** A pending row that a step is about, scrolled into the window as a person scrolls to it. */
async function shown(page: Page, email: string) {
  await pendingFor(page, email).scrollIntoViewIfNeeded();
  return closeUp(pendingFor(page, email));
}
const toInvite = (page: Page) => page.getByRole('list', { name: 'People to invite' });
const signedInAs = (page: Page, email: string, role: string, { name }: Chapter) =>
  page.getByText(`You are signed in as ${email}, ${role} of ${name}.`);
const noLongerWorks = (page: Page) =>
  page.getByRole('heading', { name: 'This invitation no longer works' });

/** Opens a link as the person it was sent to does: in a browser where nobody is signed in. */
async function openAsItsOwner(page: Page, link = '') {
  await page.context().clearCookies();
  await page.goto(link);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
}

test('AC1: I invite one person or paste a list of emails, and choose a role for each', async ({
  page,
  context,
}) => {
  const gamma = await chapterWithItsLead(page);
  const [carl, nora, mads, ida] = ['carl', 'nora', 'mads', 'ida'].map(gamma.person);
  const field = page.getByLabel('Email addresses');
  const send = page.getByRole('button', { name: 'Send invitations' });

  await test.step('A lead of Gamma opens Invitations from her home', async () => {
    // Behind More since story 2.7, where the rail's photo or the bar's More opens it.
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Invitations', exact: true }).click();
    await expect(page).toHaveURL(`/${gamma.slug}/invitations`);
    await expect(
      closeUp(page.getByRole('heading', { level: 1, name: 'Invitations' })),
    ).toBeVisible();
    await expect(closeUp(page.getByText(/^Invite people to Gamma by email\./))).toBeVisible();
    await expect(pending(page).getByText(/^Nobody is waiting to join\./)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She adds one address and chooses coordinator for it', async () => {
    await field.fill(carl ?? '');
    await field.press('Enter');
    await page.getByLabel(`Role for ${carl}`).selectOption('Coordinator');
    // The field's type: a control set smaller makes a phone's browser zoom the page on focus.
    await expect(page.getByLabel(`Role for ${carl}`)).toHaveCSS('font-size', '17px');
    await expect(closeUp(toInvite(page).getByRole('listitem'))).toContainText(carl ?? '');
  });
  await test.step('She sends it: Carl is invited as a coordinator', async () => {
    await send.click();
    await expect(await shown(page, carl ?? '')).toContainText('Coordinator · 14 days left');
    await expect(toInvite(page).getByRole('listitem')).toHaveCount(0);
  });
  await test.step('She pastes a list, with capitals, spaces and one address twice', async () => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const list = ` ${nora?.toUpperCase()} , ${mads}\n${nora};${ida} `;
    await page.evaluate((text) => navigator.clipboard.writeText(text), list);
    await field.focus();
    await page.keyboard.press('ControlOrMeta+V');
    // Each address once, as the server reads it: in small letters, without the spaces.
    await expect(toInvite(page).getByRole('listitem')).toHaveText([
      new RegExp(`^${nora}`),
      new RegExp(`^${mads}`),
      new RegExp(`^${ida}`),
    ]);
    // The three addresses, each in its row: a close-up has room for them, not for three whole rows.
    for (const email of [nora, mads, ida]) {
      await expect(closeUp(toInvite(page).getByText(email ?? '', { exact: true }))).toBeVisible();
    }
  });
  await test.step('She makes Ida a lead, leaves the others members, and sends', async () => {
    await page.getByLabel(`Role for ${ida}`).selectOption('Lead');
    await send.click();
    await expect(await shown(page, ida ?? '')).toContainText('Lead · 14 days left');
    await expect(pendingFor(page, nora ?? '')).toContainText('Member · 14 days left');
    await expect(pendingFor(page, mads ?? '')).toContainText('Member · 14 days left');
    await expect(pending(page).getByRole('listitem')).toHaveCount(4);
  });
  const links = await test.step('Each of the four is sent one invitation', async () => {
    const sent = await Promise.all(
      [carl, nora, mads, ida].map((email) => invitationsTo(page, email ?? '')),
    );
    for (const to of sent)
      expect(to).toEqual([expect.stringMatching(/\/invitation#[0-9a-f]{64}$/)]);
    await openEvidencePage(page, 'The outbox');
    await show(page, `To ${ida}`, withoutItsToken(sent[3]?.[0]));
    await show(page, `To ${carl}, ${nora} and ${mads}`, 'One invitation each');
    return sent.flat();
  });
  await test.step('Ida opens hers: signed in, a lead of Gamma', async () => {
    await openAsItsOwner(page, links[3]);
    await expect(page).toHaveURL(`/${gamma.slug}/home`);
    await expect(closeUp(signedInAs(page, ida ?? '', 'a lead', gamma))).toBeVisible();
  });
  await test.step('Carl opens his: a coordinator of Gamma', async () => {
    await openAsItsOwner(page, links[0]);
    await expect(closeUp(signedInAs(page, carl ?? '', 'a coordinator', gamma))).toBeVisible();
  });
});

test('AC2: I see pending invitations, resend one and cancel one', async ({ page }) => {
  const gamma = await chapterWithItsLead(page);
  const [nora, mads] = [gamma.person('nora'), gamma.person('mads')];
  await invited(page, gamma, [nora, 'member'], [mads, 'coordinator']);
  const [[first = ''], [cancelled = '']] = [
    await invitationsTo(page, nora),
    await invitationsTo(page, mads),
  ];
  await daysPass(page, nora, 5);

  await test.step('The lead sees who is invited and has not joined yet', async () => {
    await page.goto(`/${gamma.slug}/invitations`);
    await expect(pendingFor(page, mads)).toContainText('Coordinator · 14 days left');
    await expect(await shown(page, nora)).toContainText('Member · 9 days left');
    await expect(pending(page).getByRole('listitem')).toHaveCount(2);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She cancels Mads’s invitation: only Nora’s is left', async () => {
    await page.getByRole('button', { name: `Cancel the invitation to ${mads}` }).click();
    await expect(pendingFor(page, mads)).toHaveCount(0);
    await expect(closeUp(pending(page).getByRole('list'))).toContainText(nora);
  });
  await test.step('She sends Nora’s again: it has its 14 days again', async () => {
    await page.getByRole('button', { name: `Send again to ${nora}` }).click();
    await expect(await shown(page, nora)).toContainText('Member · 14 days left');
    await expect.poll(() => invitationsTo(page, nora)).toHaveLength(2);
    // What the screen showed at once is what the server holds.
    await page.reload();
    await expect(pendingFor(page, nora)).toContainText('Member · 14 days left');
    await expect(pending(page).getByRole('listitem')).toHaveCount(1);
  });
  await test.step('Mads opens his cancelled invitation: it no longer works', async () => {
    await openAsItsOwner(page, cancelled);
    await expect(closeUp(noLongerWorks(page))).toBeVisible();
  });
  await test.step('Nora opens the first she was sent: it no longer works', async () => {
    await openAsItsOwner(page, first);
    await expect(closeUp(noLongerWorks(page))).toBeVisible();
    expect((await page.request.get('/api/session')).status()).toBe(401);
  });
  await test.step('She opens the one sent again: a member of Gamma', async () => {
    const [again] = await invitationsTo(page, nora);
    expect(again).not.toBe(first);
    await openAsItsOwner(page, again);
    await expect(closeUp(signedInAs(page, nora, 'a member', gamma))).toBeVisible();
  });
});

test('AC3: an invitation stops working after 14 days, and I see that it expired', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const [nora, mads] = [gamma.person('nora'), gamma.person('mads')];
  await invited(page, gamma, [nora, 'member'], [mads, 'member']);
  const [[toNora], [toMads]] = [await invitationsTo(page, nora), await invitationsTo(page, mads)];

  await test.step('13 days after they were sent, the lead sees 1 day left on both', async () => {
    await daysPass(page, nora, 13);
    await daysPass(page, mads, 13);
    await page.goto(`/${gamma.slug}/invitations`);
    await expect(pendingFor(page, mads)).toContainText('Member · 1 day left');
    await expect(await shown(page, nora)).toContainText('Member · 1 day left');
  });
  await test.step('For Nora’s the 14 days are over: the lead sees that it expired', async () => {
    await daysPass(page, nora, 1);
    await page.reload();
    await expect(await shown(page, nora)).toContainText('Member · Expired');
    await expect(pendingFor(page, mads)).toContainText('Member · 1 day left');
  });
  await test.step('Mads opens his, 13 days old: signed in, a member of Gamma', async () => {
    await openAsItsOwner(page, toMads);
    await expect(closeUp(signedInAs(page, mads, 'a member', gamma))).toBeVisible();
  });
  await test.step('Nora opens hers, 14 days old: the invitation no longer works', async () => {
    await openAsItsOwner(page, toNora);
    await expect(closeUp(noLongerWorks(page))).toBeVisible();
    await expect(page.getByText(/^An invitation works once, within 14 days\./)).toBeVisible();
    await expectNoAccessibilityViolations(page);
    expect((await page.request.get('/api/session')).status()).toBe(401);
  });
});

test('AC4: a member or coordinator cannot open the invitations page', async ({ page, as }) => {
  // Every route of a chapter's invitations (apps/worker/src/api/invitations.ts), asked as a page
  // of the app asks, so that what answers is the route's own check of who is asking.
  const routes = ['GET ', 'POST ', 'POST /an-invitation/resend', 'DELETE /an-invitation'].map(
    (route) => route.split(' ') as [string, string],
  );
  const asked = () =>
    Promise.all(
      routes.map(async ([method, path]) => {
        const data = { people: [{ email: 'friend@nucleate.test', role: 'member' }] };
        const sent = { method, headers: ownPage(), ...(method === 'POST' && !path && { data }) };
        return (await page.request.fetch(`/api/c/alpha/invitations${path}`, sent)).status();
      }),
    );
  const forLeads = page.getByRole('heading', { name: 'This page is for leads' });

  for (const [person, who] of [
    ['alpha.member1', 'Alma, a member of Alpha'],
    ['alpha.coordinator', 'Aksel, a coordinator'],
  ] as const) {
    await test.step(`${who}: no way to it behind More`, async () => {
      await as(person);
      await page.goto('/alpha/home');
      await page.getByRole('button', { name: 'More' }).click();
      // Your profile and Sign out, and no more: a lead has Invitations between them (story 2.7).
      const sheet = page.getByRole('dialog', { name: 'More' });
      await expect(closeUp(sheet.getByRole('link', { name: 'Your profile' }))).toBeVisible();
      await expect(closeUp(sheet.getByRole('button', { name: 'Sign out' }))).toBeVisible();
      await expect(page.getByRole('link', { name: 'Invitations' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Invite people' })).toHaveCount(0);
    });
    await test.step('At its address the page says that it is for leads', async () => {
      await page.goto('/alpha/invitations');
      await expect(closeUp(forLeads)).toBeVisible();
      await expect(page.getByText('Only a lead of Alpha can invite people.')).toBeVisible();
      await expect(page.getByLabel('Email addresses')).toHaveCount(0);
      await expectNoAccessibilityViolations(page);
    });
    await test.step('The server refuses each thing a lead can do there: 403', async () => {
      const statuses = await asked();
      expect(statuses).toEqual([403, 403, 403, 403]);
      await openEvidencePage(page, `Asked as ${who}`);
      const lines = routes.map(([method, path], at) => `${statuses[at]}  ${method} ${path}`);
      await show(page, '/api/c/alpha/invitations', lines.join('\n'));
    });
  }
  await test.step('Asta, a lead, opens the same address: the page is hers', async () => {
    await as('alpha.lead');
    await page.goto('/alpha/invitations');
    await expect(
      closeUp(page.getByRole('heading', { level: 1, name: 'Invitations' })),
    ).toBeVisible();
    await expect(page.getByLabel('Email addresses')).toBeEditable();
    // Only what reads is asked as her: the test writes nothing into Alpha, which every spec shares.
    expect((await page.request.get('/api/c/alpha/invitations')).status()).toBe(200);
  });
});

// Question Q52: an invitation lies in a mailbox for days, so it opens no chapter but its own.
test('An invitation to somebody who has an account already makes her a member, and she signs in the usual way', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const sigma = await chapterWithItsLead(page, 'Sigma');
  await invited(page, sigma, [gamma.lead, 'coordinator']);
  const [link] = await invitationsTo(page, gamma.lead);

  await test.step('She opens an invitation to Sigma: a member, not signed in', async () => {
    await openAsItsOwner(page, link);
    const joined = page.getByRole('heading', { name: 'You are now a member of Sigma' });
    await expect(closeUp(joined)).toBeVisible();
    await expect(page).toHaveURL('/invitation');
    expect((await page.request.get('/api/session')).status()).toBe(401);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She signs in with a link to her email, and lands in Sigma', async () => {
    await page.getByRole('button', { name: 'Go to sign in' }).click();
    await page.getByLabel('Email').fill(gamma.lead);
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    const signInLink = async () => (await invitationsTo(page, gamma.lead))[0];
    await expect.poll(signInLink).toMatch(/\/sign-in#/);
    await page.goto((await signInLink()) ?? '');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    // Gamma comes before Sigma by name: she lands in the chapter that invited her.
    await expect(page).toHaveURL(`/${sigma.slug}/home`);
    await expect(closeUp(signedInAs(page, gamma.lead, 'a coordinator', sigma))).toBeVisible();
  });
});

test('Visiting an invitation link without pressing Accept invitation never consumes the token (link-scanner safe)', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const nora = gamma.person('nora');
  await invited(page, gamma, [nora, 'member']);
  const [link = ''] = await invitationsTo(page, nora);
  await page.context().clearCookies();

  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/invitation') {
      posts.push(request.url());
    }
  });

  // Simulating an email security scanner opening the link and executing JavaScript without clicking.
  await page.goto(link, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Accept your invitation' })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  expect(posts).toEqual([]);
  expect((await page.request.get('/api/session')).status()).toBe(401);

  // Reloading / opening the same invitation a second time and pressing Accept invitation still succeeds.
  await page.reload({ waitUntil: 'networkidle' });
  expect(posts).toEqual([]);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page).toHaveURL(`/${gamma.slug}/home`);
  await expect(closeUp(signedInAs(page, nora, 'a member', gamma))).toBeVisible();
  expect(posts).toHaveLength(1);
});

test('What cannot be invited is said where it stands, and nothing is sent until the list can be', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const [nora, mads] = [gamma.person('nora'), gamma.person('mads')];
  await invited(page, gamma, [nora, 'member']);
  await page.goto(`/${gamma.slug}/invitations`);
  const [field, rows] = [page.getByLabel('Email addresses'), toInvite(page).getByRole('listitem')];
  const send = page.getByRole('button', { name: 'Send invitations' });

  await test.step('Nothing typed, then no address: said under the field', async () => {
    await send.click();
    const alert = page.getByRole('alert');
    await expect(alert).toHaveText('Enter an email address, such as name@example.org.');
    await field.fill(`${mads} not-an-address`);
    await field.press('Enter');
    await expect(closeUp(alert)).toHaveText(/^This is not an email address\./);
    await expect(field).toHaveValue('not-an-address');
    await expect(rows).toHaveText([new RegExp(`^${mads}`)]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She empties the field: the sentence leaves, and Enter sends nothing', async () => {
    // Corrected as the sentence asked: it and the red edge leave with the word.
    await field.fill('');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(field).not.toHaveAttribute('aria-invalid');
    await expect(
      closeUp(page.getByText('Press Enter after an address, or paste a list.')),
    ).toBeVisible();
    // Enter in an empty field sends nothing: Mads waits in his row for a role and for the button.
    await field.press('Enter');
    await expect(closeUp(rows)).toHaveCount(1);
  });
  await test.step('A member, and somebody invited already: each row says why', async () => {
    await field.fill(`${gamma.lead} ${nora}`);
    await send.click();
    const [member, invitedAlready] = [
      'Already a member of this chapter. Remove it to send the others.',
      'Already invited: it is in the list below. Remove it to send the others.',
    ];
    await expect(rows.nth(1)).toContainText(member);
    await expect(closeUp(rows.nth(2))).toContainText(invitedAlready);
    await expect(pending(page).getByRole('listitem')).toHaveCount(1);
    expect(await invitationsTo(page, mads)).toEqual([]);
    // Another role does not make the address one that can be invited: the reason stays, and a
    // screen reader hears it on the row's controls.
    await page.getByLabel(`Role for ${gamma.lead}`).selectOption('Coordinator');
    await expect(rows.nth(1)).toContainText(member);
    await expect(page.getByLabel(`Role for ${gamma.lead}`)).toHaveAccessibleDescription(member);
    const remove = page.getByRole('button', { name: `Remove ${nora}` });
    await expect(remove).toHaveAccessibleDescription(invitedAlready);
  });
  await test.step('She removes the two and sends: Mads is invited', async () => {
    // The keyboard stays in the list, on the row that is left, and goes to no field.
    await page.getByRole('button', { name: `Remove ${nora}` }).click();
    await expect(page.getByRole('button', { name: `Remove ${gamma.lead}` })).toBeFocused();
    await page.getByRole('button', { name: `Remove ${gamma.lead}` }).click();
    await expect(page.getByRole('button', { name: `Remove ${mads}` })).toBeFocused();
    await send.click();
    await expect(await shown(page, mads)).toContainText('Member · 14 days left');
  });
  await test.step('A cancel that fails: the row is back, and a toast says so', async () => {
    await page.route('**/invitations/*', (route) => route.abort());
    await page.getByRole('button', { name: `Cancel the invitation to ${mads}` }).click();
    await expect(page.getByText('That did not work. Try again.')).toBeVisible();
    await expect(await shown(page, mads)).toBeVisible();
    // The keyboard went to the row that took its place, Nora's, and stays in the list.
    await expect(
      page.getByRole('button', { name: `Cancel the invitation to ${nora}` }),
    ).toBeFocused();
    await page.unroute('**/invitations/*');
  });
  await test.step('Cancelled elsewhere meanwhile: the row leaves the list', async () => {
    const [{ id } = { id: '' }] = pendingInvitationsSchema.parse(
      await (await page.request.get(`/api/c/${gamma.slug}/invitations`)).json(),
    ).invitations;
    const headers = ownPage();
    await page.request.delete(`/api/c/${gamma.slug}/invitations/${id}`, { headers });
    await page.getByRole('button', { name: `Send again to ${mads}` }).click();
    await expect(page.getByText('Opened or cancelled already.')).toBeVisible();
    await expect(pendingFor(page, mads)).toHaveCount(0);
  });
  await test.step('The server says it is not her page: the page for leads', async () => {
    await page.route('**/api/c/*/invitations', (route) => route.fulfill({ status: 403 }));
    await page.reload();
    await expect(
      closeUp(page.getByRole('heading', { name: 'This page is for leads' })),
    ).toBeVisible();
  });
});

test('An address of any length breaks inside its card, at 320, 390 and 1440 wide', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  // A university address of 51 letters, and one with a run of 60 letters that has no place to break.
  const long = [`bartholomew.${gamma.person('exampleton')}`, `${'a'.repeat(60)}@nucleate.test`];
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/${gamma.slug}/invitations`);
    const card = await page.getByRole('button', { name: 'Send invitations' }).boundingBox();
    await page.getByLabel('Email addresses').fill(long.join(' '));
    await page.getByLabel('Email addresses').press('Enter');
    await expect(toInvite(page).getByRole('listitem')).toHaveCount(2);
    expect(await misfits(page), `to invite, at ${width}`).toEqual([]);
    if (width === 320)
      await invited(page, gamma, [long[0] ?? '', 'lead'], [long[1] ?? '', 'member']);
    await page.reload();
    await expect(pending(page).getByRole('listitem')).toHaveCount(2);
    expect(await misfits(page), `pending, at ${width}`).toEqual([]);
    // The card is as wide as it was with nothing in it.
    const after = await page.getByRole('button', { name: 'Send invitations' }).boundingBox();
    expect([after?.x, after?.width], `at ${width}`).toEqual([card?.x, card?.width]);
  }
});

test('Two cancels that are both refused, with no connection for a new list: both rows are back', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const [nora, mads] = [gamma.person('nora'), gamma.person('mads')];
  await invited(page, gamma, [nora, 'member'], [mads, 'lead']);
  await page.goto(`/${gamma.slug}/invitations`);
  await expect(pending(page).getByRole('listitem')).toHaveCount(2);
  // Each cancel waits for its answer, and then gets none; nor does the list that is asked for anew.
  const held: Route[] = [];
  await page.route('**/api/c/*/invitations/*', (route) => void held.push(route));
  await page.route('**/api/c/*/invitations', (route) => route.abort());

  await page.getByRole('button', { name: `Cancel the invitation to ${nora}` }).click();
  await page.getByRole('button', { name: `Cancel the invitation to ${mads}` }).click();
  await expect(pending(page).getByRole('listitem')).toHaveCount(0);
  // With the last row gone the keyboard is on the list's heading, never on nothing.
  await expect(page.getByRole('heading', { name: 'Pending invitations' })).toBeFocused();
  for (const route of held) await route.abort();

  await expect(page.getByText('That did not work. Try again.')).toBeVisible();
  await expect(pending(page).getByRole('listitem')).toHaveText([
    new RegExp(`^${mads}Lead · 14 days left`),
    new RegExp(`^${nora}Member · 14 days left`),
  ]);
  await page.unroute('**/api/c/*/invitations');
  const covered = () => expect(pending(page).getByRole('listitem')).toHaveCount(0);
  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/invitations`,
    switchAccount: { name: 'Agnes Example', chapter: 'alpha' },
    covered,
    afterRelease: async () => {
      await expect(page.getByRole('link', { name: 'View chapter access' })).toBeVisible();
      await covered();
    },
  });
});

// A member with no name yet (story 2.4) sees their own address on the first screen, the name step.
test('Home keeps its card for somebody whose address is long, at 320, 390 and 1440 wide', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  // The university address of the design review, 51 letters and the run's mark, and a run of 60
  // letters with no place to break. Each is a person for good once it has joined: new in every run.
  const long = [
    gamma.person('bartholomew.exampleton').replace('nucleate', 'biochemistry.university'),
    `${'a'.repeat(54)}${gamma.person('')}`,
  ];
  await invited(page, gamma, [long[0] ?? '', 'member'], [long[1] ?? '', 'coordinator']);
  for (const email of long) {
    await openAsItsOwner(page, (await invitationsTo(page, email))[0]);
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.getByText(`You are signed in as ${email}`)).toBeVisible();
      expect(await misfits(page), `${email} at ${width}`).toEqual([]);
    }
  }
});

test('More than fifty pasted: Send invites fifty, and those who wait become rows for the next round', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  await page.goto(`/${gamma.slug}/invitations`);
  const [field, rows] = [page.getByLabel('Email addresses'), toInvite(page).getByRole('listitem')];
  const [send, alert] = [
    page.getByRole('button', { name: 'Send invitations' }),
    page.getByRole('alert'),
  ];
  const many = Array.from({ length: 53 }, (_, at) => gamma.person(`p${at}`));
  const rest = many.slice(51).join(' ');
  const scrolled = () => page.evaluate(() => scrollY);

  await test.step('A list of 53: fifty rows, and three addresses stay in the field', async () => {
    await field.fill(many.join(' '));
    await field.press('Enter');
    await expect(rows).toHaveCount(50);
    await expect(field).toHaveValue(many.slice(50).join(' '));
    await expect(closeUp(alert)).toHaveText(
      'You can invite 50 people at a time. Send these first.',
    );
  });
  await test.step('Remove, far down the list: the window does not move', async () => {
    await page.getByRole('button', { name: `Remove ${many[40]}` }).click();
    const next = page.getByRole('button', { name: `Remove ${many[41]}` });
    const before = await scrolled();
    expect(before).toBeGreaterThan(1000);
    await expect(closeUp(next)).toBeFocused();
    await expect(rows).toHaveCount(49);
    expect(await scrolled()).toBe(before);
  });
  await test.step('No address in the field: Send waits, the field is in view', async () => {
    await field.fill(`${many.slice(50).join(' ')} not-an-address`);
    await send.click();
    await expect(closeUp(alert)).toHaveText(/^This is not an email address\./);
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport();
    await expect(pending(page).getByRole('listitem')).toHaveCount(0);
  });
  await test.step('She takes the word out: the field is right again', async () => {
    await field.fill(rest);
    await expect(alert).toHaveCount(0);
    await expect(field).not.toHaveAttribute('aria-invalid');
    await expect(
      closeUp(page.getByText('Press Enter after an address, or paste a list.')),
    ).toBeVisible();
  });
  await test.step('Send invites fifty: the two that wait are rows now', async () => {
    await send.click();
    await expect(pending(page).getByRole('listitem')).toHaveCount(50);
    // What waited in the field is taken as a paste is: each has its row, and a role to choose.
    await expect(rows).toHaveText(many.slice(51).map((email) => new RegExp(`^${email}`)));
    await expect(field).toHaveValue('');
    await expect(page.getByText('50 invited, 2 more wait.')).toBeVisible();
    await expect(
      closeUp(
        page.getByText(
          '50 invited. 2 more wait here: choose their roles and press Send invitations again.',
        ),
      ),
    ).toBeVisible();
    // The form is in view again, with the keyboard on the field, and nothing in it is marked wrong.
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport();
    await expect(alert).toHaveCount(0);
  });
  await test.step('She makes one of the two a lead and sends: both are invited', async () => {
    await page.getByLabel(`Role for ${many[52]}`).selectOption('Lead');
    await send.click();
    await expect(page.getByText('Invitations sent.')).toBeVisible();
    await expect(pending(page).getByRole('listitem')).toHaveCount(52);
    await expect(await shown(page, many[52] ?? '')).toContainText('Lead · 14 days left');
    await expect(page.getByText(/more waits? here/)).toHaveCount(0);
  });
  await test.step('Cancel, far down the list: the window does not move', async () => {
    const cancel = (at: number) =>
      pending(page).getByRole('listitem').nth(at).getByRole('button', { name: 'Cancel' });
    await cancel(30).click();
    const before = await scrolled();
    expect(before).toBeGreaterThan(1000);
    await expect(closeUp(cancel(30))).toBeFocused();
    await expect(pending(page).getByRole('listitem')).toHaveCount(51);
    expect(await scrolled()).toBe(before);
  });
});

// The row that takes a removed row's place stands where the press was, with the keyboard on its
// button: the second click of a double and a key that is held down must not take it too.
test('A second press of the same gesture on Cancel or Remove leaves the next row as it was', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const people = ['anna', 'bo', 'carl', 'dora', 'emil', 'finn'].map(gamma.person);
  await invited(page, gamma, ...people.map((email): [string, string] => [email, 'member']));
  await page.goto(`/${gamma.slug}/invitations`);
  const [waiting, rows] = [
    pending(page).getByRole('listitem'),
    toInvite(page).getByRole('listitem'),
  ];
  // A key held down: the press, and two repeats of it before it is let go.
  const hold = async (key: string) => {
    for (let presses = 0; presses < 3; presses += 1) await page.keyboard.down(key);
    await page.keyboard.up(key);
  };

  await test.step('A double click on Cancel cancels one invitation, not two', async () => {
    await page.getByRole('button', { name: `Cancel the invitation to ${people[0]}` }).dblclick();
    await expect(page.getByText('Invitation cancelled.')).toBeVisible();
    await expect(closeUp(waiting.first())).toContainText(people[1] ?? '');
    await expect(waiting).toHaveCount(5);
  });
  await test.step('Enter held down on Cancel cancels one invitation', async () => {
    await page.getByRole('button', { name: `Cancel the invitation to ${people[1]}` }).focus();
    await hold('Enter');
    await expect(closeUp(waiting.first())).toContainText(people[2] ?? '');
    await expect(waiting).toHaveCount(4);
    // The keyboard is on the next row's Cancel, and a press of its own does work.
    await page.keyboard.press('Enter');
    await expect(waiting).toHaveCount(3);
    await page.reload();
    await expect(waiting).toHaveText(people.slice(3).map((email) => new RegExp(`^${email}`)));
  });
  await test.step('The same for Remove, among the rows not sent yet', async () => {
    await page
      .getByLabel('Email addresses')
      .fill(['gry', 'hans', 'ida', 'jon'].map(gamma.person).join(' '));
    await page.getByLabel('Email addresses').press('Enter');
    await page.getByRole('button', { name: `Remove ${gamma.person('gry')}` }).dblclick();
    await expect(rows).toHaveCount(3);
    await page.getByRole('button', { name: `Remove ${gamma.person('hans')}` }).focus();
    await hold('Enter');
    await expect(closeUp(rows.first())).toContainText(gamma.person('ida'));
    await expect(rows).toHaveCount(2);
    // The keyboard is on the next row's Remove, and a press of its own does work.
    await page.keyboard.press('Enter');
    await expect(rows).toHaveText([new RegExp(`^${gamma.person('jon')}`)]);
  });
});

/**
 * Nothing was sent: a send the press may have started has had its answer, and nobody is pending or
 * has an invitation in the outbox.
 */
async function nothingSent(page: Page, ...emails: string[]) {
  await expect(page.getByRole('button', { name: 'Send invitations' })).not.toHaveAttribute(
    'aria-busy',
  );
  await expect(pending(page).getByRole('listitem')).toHaveCount(0);
  for (const email of emails) expect(await invitationsTo(page, email)).toEqual([]);
}

// When the last row leaves, "Send invitations" moves up under the pointer: the second click of the
// same double click lands on it, and must send nobody.
test('A double click on the last row’s Remove does not press Send invitations', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const [ada, ben] = ['ada', 'ben'].map(gamma.person) as [string, string];
  await page.goto(`/${gamma.slug}/invitations`);
  const [field, rows] = [page.getByLabel('Email addresses'), toInvite(page).getByRole('listitem')];
  const [send, alert] = [
    page.getByRole('button', { name: 'Send invitations' }),
    page.getByRole('alert'),
  ];

  await test.step('A double click on the last Remove of two: one row stays, none sent', async () => {
    await field.fill(`${ada} ${ben}`);
    await field.press('Enter');
    await expect(rows).toHaveCount(2);
    await page.getByRole('button', { name: `Remove ${ben}` }).dblclick();
    await nothingSent(page, ada, ben);
    await expect(closeUp(toInvite(page))).toHaveText(new RegExp(`^${ada}`));
    await expect(rows).toHaveCount(1);
    await expect(page.getByText('Invitations sent.')).toHaveCount(0);
    await expect(alert).toHaveCount(0);
  });
  await test.step('A double click on the only Remove: nothing is said under the field', async () => {
    await page.getByRole('button', { name: `Remove ${ada}` }).dblclick();
    await expect(rows).toHaveCount(0);
    await expect(alert).toHaveCount(0);
    await expect(closeUp(field)).not.toHaveAttribute('aria-invalid');
    await nothingSent(page, ada, ben);
  });
  await test.step('Enter on Send invitations still sends', async () => {
    await field.fill(ada);
    await field.press('Enter');
    await send.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Invitations sent.')).toBeVisible();
    await expect(await shown(page, ada)).toContainText('Member · 14 days left');
    await expect(pending(page).getByRole('listitem')).toHaveCount(1);
  });
});

test.describe('On a touch screen', () => {
  test.use({ hasTouch: true });
  test('Two quick taps on the last row’s Remove send nobody', async ({ page }) => {
    const gamma = await chapterWithItsLead(page);
    const [ada, ben] = ['ada', 'ben'].map(gamma.person) as [string, string];
    await page.goto(`/${gamma.slug}/invitations`);
    const [field, rows] = [
      page.getByLabel('Email addresses'),
      toInvite(page).getByRole('listitem'),
    ];
    await field.fill(`${ada} ${ben}`);
    await field.press('Enter');
    await expect(rows).toHaveCount(2);
    const remove = page.getByRole('button', { name: `Remove ${ben}` });
    const { x = 0, y = 0, width = 0, height = 0 } = (await remove.boundingBox()) ?? {};
    await test.step('Two quick taps on the last Remove: one row stays, none sent', async () => {
      // The second tap lands where "Send invitations" has come to stand.
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await nothingSent(page, ada, ben);
      await expect(closeUp(toInvite(page))).toHaveText(new RegExp(`^${ada}`));
      await expect(rows).toHaveCount(1);
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  });
  test('Two quick taps on Cancel cancel one invitation, not two', async ({ page }) => {
    const gamma = await chapterWithItsLead(page);
    const people = ['anna', 'bo', 'carl'].map(gamma.person);
    await invited(page, gamma, ...people.map((email): [string, string] => [email, 'member']));
    await page.goto(`/${gamma.slug}/invitations`);
    const cancel = page.getByRole('button', { name: `Cancel the invitation to ${people[0]}` });
    await cancel.scrollIntoViewIfNeeded();
    const { x = 0, y = 0, width = 0, height = 0 } = (await cancel.boundingBox()) ?? {};
    await test.step('Two quick taps on the first Cancel: the next invitation stays', async () => {
      // The second tap lands where the next row's Cancel has come to stand.
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await expect(page.getByText('Invitation cancelled.')).toBeVisible();
      await expect(closeUp(pending(page).getByRole('listitem').first())).toContainText(
        people[1] ?? '',
      );
      await expect(pending(page).getByRole('listitem')).toHaveText(
        people.slice(1).map((email) => new RegExp(`^${email}`)),
      );
    });
  });
});

test('Of 120 pasted, each press of Send invites fifty, and the field says how many wait', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  await page.goto(`/${gamma.slug}/invitations`);
  const [field, rows] = [page.getByLabel('Email addresses'), toInvite(page).getByRole('listitem')];
  const send = page.getByRole('button', { name: 'Send invitations' });
  const many = Array.from({ length: 120 }, (_, at) => gamma.person(`p${at}`));
  // While everybody who waits is a row, they wait here, with roles to choose. While the field holds
  // more than the rows, roles can be chosen for the rows only, and the next press sends only them.
  const waitHere = (count: number) =>
    page.getByText(
      `50 invited. ${count} more wait here: choose their roles and press Send invitations again.`,
    );
  const fiftyOfSeventy = page.getByText(
    '50 invited. 70 more wait. Choose roles for the 50 below and press Send invitations again.',
  );
  await field.fill(many.join(' '));
  await field.press('Enter');
  await expect(rows).toHaveCount(50);

  await test.step('Fifty invited: fifty more are rows, twenty wait in the field', async () => {
    await send.click();
    await expect(pending(page).getByRole('listitem')).toHaveCount(50);
    await expect(rows).toHaveCount(50);
    await expect(rows.first()).toContainText(many[50] ?? '');
    await expect(field).toHaveValue(many.slice(100).join(' '));
    await expect(page.getByText('50 invited, 70 more wait.')).toBeVisible();
    await expect(closeUp(fiftyOfSeventy)).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText(
      'You can invite 50 people at a time. Send these first.',
    );
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport();
  });
  await test.step('The next fifty: the last twenty are rows, and the field is empty', async () => {
    await send.click();
    await expect(pending(page).getByRole('listitem')).toHaveCount(100);
    await expect(rows).toHaveCount(20);
    await expect(field).toHaveValue('');
    await expect(closeUp(waitHere(20))).toBeVisible();
    await expect(field).toBeInViewport();
  });
  await test.step('The last twenty: all 120 are invited, and nothing waits', async () => {
    await send.click();
    await expect(page.getByText('Invitations sent.')).toBeVisible();
    await expect(pending(page).getByRole('listitem')).toHaveCount(120);
    await expect(rows).toHaveCount(0);
    await expect(page.getByText(/^\d+ invited\. \d+ more waits?/)).toHaveCount(0);
    await expect(await shown(page, many[119] ?? '')).toContainText('Member · 14 days left');
  });
});

// The rows can be removed by hand while more wait in the field: no row is left to choose a role on,
// and the sentence says where the others are and how their roles are chosen.
test('Of 120 pasted, every row removed after the first send: the rest wait in the field', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  await page.goto(`/${gamma.slug}/invitations`);
  const [field, rows] = [page.getByLabel('Email addresses'), toInvite(page).getByRole('listitem')];
  const many = Array.from({ length: 120 }, (_, at) => gamma.person(`p${at}`));
  await field.fill(many.join(' '));
  await field.press('Enter');
  await page.getByRole('button', { name: 'Send invitations' }).click();
  await expect(rows).toHaveCount(50);

  await test.step('She removes the fifty rows: twenty wait in the field', async () => {
    for (const email of many.slice(50, 100)) {
      await page.getByRole('button', { name: `Remove ${email}` }).click();
    }
    await expect(rows).toHaveCount(0);
    await expect(field).toHaveValue(many.slice(100).join(' '));
    await expect(
      closeUp(
        page.getByText('50 invited. 20 more wait in the field: press Enter to choose their roles.'),
      ),
    ).toBeVisible();
  });
  await test.step('Enter there: the twenty are rows, each with a role to choose', async () => {
    await field.press('Enter');
    await expect(rows).toHaveCount(20);
    await expect(
      closeUp(
        page.getByText(
          '50 invited. 20 more wait here: choose their roles and press Send invitations again.',
        ),
      ),
    ).toBeVisible();
    await expect(pending(page).getByRole('listitem')).toHaveCount(50);
  });
});
