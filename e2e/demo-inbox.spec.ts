import { demoInboxSchema, outboxSchema, type DemoInbox } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

// The preview's demo inbox (answer A20), which is a change of its own and no story's: on the
// preview no email leaves the machine, and what it would have sent is listed on the demo page,
// behind the demo door's code, so that sign-in by link and invitations can be tried there.
//
// The app on this machine asks for no code. So where a test is about a door that has one, the page
// is handed the preview's refusals until the code is typed: 401 from everything that asks for the
// code there. From then on the app on this machine answers for itself, and the emails are its own.
// That the Worker refuses so, and whom, is held by apps/worker/src/demo/inbox.test.ts.
async function aDoorWithACode(page: Page) {
  let typed = false;
  for (const behindTheDoor of ['people', 'inbox'].map((route) => `**/api/demo/${route}`)) {
    await page.route(behindTheDoor, (route) =>
      typed ? route.fallback() : route.fulfill({ status: 401 }),
    );
  }
  await page.route('**/api/sign-in/links', (route) =>
    typed ? route.fallback() : route.fulfill({ status: 401 }),
  );
  // Of a chapter's invitations, the two routes that make a link: inviting and sending again.
  for (const makesALink of ['', '/*/resend'].map((rest) => `**/api/c/*/invitations${rest}`)) {
    await page.route(makesALink, (route) =>
      typed || route.request().method() !== 'POST'
        ? route.fallback()
        : route.fulfill({ status: 401 }),
    );
  }
  await page.route('**/api/demo/code', (route) => {
    typed = true;
    return route.fulfill({ status: 204 });
  });
  return {
    /** The code changes, as a deploy or the dashboard changes it: every device is asked again. */
    change: () => {
      typed = false;
    },
    /** The code is typed on this device elsewhere, in another tab: the page under test stays as it is. */
    typeElsewhere: () => {
      typed = true;
    },
  };
}
/** A code as a deploy makes one. This one opens nothing anywhere. */
async function typeTheCode(page: Page) {
  await page.getByRole('textbox', { name: 'Code' }).fill('k7mq-x2vd-9hpn');
  await page.getByRole('button', { name: 'Open the preview' }).click();
}

const inboxTitle = (page: Page) => page.getByRole('heading', { level: 1, name: 'Demo inbox' });
const emails = (page: Page) => page.getByRole('list', { name: 'Emails' });
/** What the inbox says aloud when its list has come or could not: a toast's place is another. */
const heard = (page: Page) => page.getByRole('region', { name: 'Emails' }).getByRole('status');
/** The newest email to an address: the tests beside this one fill the same inbox with theirs. */
const emailTo = (page: Page, to: string) =>
  emails(page).getByRole('listitem').filter({ hasText: to }).first();
/**
 * Waits until the app has written an email to the address. It writes after it has answered, so
 * that the answer's time says nothing of whose address it is: an inbox opened at once may not
 * hold the email yet. Asked beside the page, as nothing of the page's is: on this machine the
 * door has no code.
 */
async function written(page: Page, to: string) {
  const sentTo = async () =>
    demoInboxSchema
      .parse(await (await page.request.get('/api/demo/inbox')).json())
      .filter((email) => email.to === to).length;
  await expect.poll(sentTo).toBeGreaterThan(0);
}

test('Where the door has a code, a demo person asks for a sign-in link, finds it in the demo inbox behind the code, and is signed in by it', async ({
  page,
}) => {
  const email = 'alpha.lead@nucleate.test';
  const send = page.getByRole('button', { name: 'Email me a sign-in link' });
  await aDoorWithACode(page);

  await test.step('Asta asks for a sign-in link on a device that has not typed the code', async () => {
    await page.goto('/');
    await page.getByLabel('Email').fill(email);
    await send.click();
    const closed = page.getByRole('heading', { name: 'This preview is closed to visitors' });
    // The button she pressed is gone: the keyboard is on the title that took the form's place.
    await expect(closeUp(closed)).toBeFocused();
    await expect(page.getByText(/^A sign-in link is made here only for a device/)).toBeVisible();
    // Nothing says a link is on its way, to her address or to anybody's.
    await expect(page.getByRole('heading', { name: 'Check your email' })).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The screen leads to the demo page, where she types the code once', async () => {
    await page.getByRole('link', { name: 'Enter the code' }).click();
    await expect(page).toHaveURL('/demo');
    await typeTheCode(page);
    await expect(closeUp(page.getByRole('button', { name: 'Asta Example, lead' }))).toBeVisible();
  });
  await test.step('She asks again: the screen says no email is sent, and where the link is', async () => {
    await page.getByRole('link', { name: 'Back to sign-in' }).click();
    await page.getByLabel('Email').fill(email);
    await send.click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
    await expect(
      closeUp(page.getByText(/^This is a preview: no email is sent\. A link to an address/)),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await written(page, email);
  });
  await test.step('The demo inbox lists the email: to whom, what it is, when, and its link', async () => {
    await page.getByRole('link', { name: 'Open the demo inbox' }).click();
    await expect(page).toHaveURL('/demo/inbox');
    await expect(inboxTitle(page)).toBeVisible();
    await expect(closeUp(emailTo(page, email))).toContainText(/Sign-in link · \d\d:\d\d/);
    await expect(emailTo(page, email).locator('time')).toHaveAttribute('datetime', /T.+Z$/);
  });
  await test.step('She follows the link: signed in, at Alpha’s home', async () => {
    // The link's name says whose it is, for somebody who hears the list and does not see it.
    // Following the link first exchanges it, then loads the app again at "/" to read the
    // new session. Wait for that authenticated read before checking its chapter destination.
    const session = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/session' && response.status() === 200,
    );
    await emailTo(page, email)
      .getByRole('link', { name: `Open sign-in link to ${email}` })
      .click();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await session;
    await expect(page).toHaveURL('/alpha/home');
    await expect(
      closeUp(page.getByText('You are signed in as Asta Example, a lead of Alpha.')),
    ).toBeVisible();
  });
});

// A lead invites into a chapter of the test's own, as every browser test that invites does
// (docs/TEST_STRATEGY.md, section 2): a reset of the demo data, which another spec asks for while
// this one runs, takes the invitations into Alpha and Beta with it. On the preview the lead is a
// demo lead, and that a demo lead's invitation is kept, listed and opened there is the Worker
// test's (apps/worker/src/demo/inbox.test.ts). The screens are the same ones.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });

/** Starts a chapter and signs its lead in by her invitation, with her name said as her first screen asks. */
async function chapterWithItsLead(page: Page) {
  const mark = freshMark();
  const [slug, lead] = [`gamma-${mark}`, `lead.${mark}@nucleate.test`];
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: 'Gamma', slug, country: 'DK', lead },
  });
  expect(started.status()).toBe(201);
  const headers = bearer(SEED_TOKEN);
  const outbox = await page.request.get(`/api/demo/outbox?to=${lead}`, { headers });
  await page.goto(outboxSchema.parse(await outbox.json())[0]?.link ?? '');
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page).toHaveURL(`/${slug}/home`);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  const said = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };
  const named = await page.request.put(`/api/c/${slug}/me`, {
    headers: { Origin: test.info().project.use.baseURL ?? '' },
    data: { ...said, name: 'Gamma Lead' },
  });
  expect(named.status()).toBe(200);
  return { slug, person: (first: string) => `${first}.${mark}@nucleate.test` };
}

test('Where the door has a code, a lead invites a demo address, finds the invitation in the demo inbox, and its link makes its owner a member, signed in', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const carl = gamma.person('carl');
  await aDoorWithACode(page);

  await test.step('On a device that has typed the code, Gamma’s lead opens Invitations', async () => {
    await page.goto('/demo');
    await typeTheCode(page);
    // The demo page names its inbox where it says what the page is, above the people: the link
    // itself stands under them, below the first screen.
    await expect(
      page.getByText(
        /Choose who to be\. The emails it would have sent are in the demo inbox, below\.$/,
      ),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the demo inbox' })).toBeVisible();
    await page.goto(`/${gamma.slug}/invitations`);
    // The page says that no email is sent, and which addresses the inbox lists.
    await expect(
      closeUp(page.getByText(/^This is a preview: no email is sent\. An invitation to an address/)),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She invites Carl, at an address of the demo data’s kind', async () => {
    await page.getByLabel('Email addresses').fill(carl);
    await page.getByLabel('Email addresses').press('Enter');
    await page.getByRole('button', { name: 'Send invitations' }).click();
    const pending = page.getByRole('region', { name: 'Pending invitations' });
    await expect(closeUp(pending.getByRole('listitem'))).toContainText(carl);
    await written(page, carl);
  });
  await test.step('The demo inbox lists the invitation to Carl, with its link', async () => {
    await page.getByRole('link', { name: 'Open the demo inbox' }).click();
    await expect(page).toHaveURL('/demo/inbox');
    await expect(closeUp(emailTo(page, carl))).toContainText(/Invitation · \d\d:\d\d/);
  });
  await test.step('The link is followed as Carl would: he is a member of Gamma, signed in', async () => {
    await emailTo(page, carl)
      .getByRole('link', { name: `Open invitation to ${carl}` })
      .click();
    await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    await expect(page).toHaveURL(`/${gamma.slug}/home`);
    await expect(
      closeUp(page.getByText(`You are signed in as ${carl}, a member of Gamma.`)),
    ).toBeVisible();
  });
});

test('A lead on a device that has not typed the code: inviting and sending again say that the preview is closed, lead to the code, and keep what was typed', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const [nora, carl] = [gamma.person('nora'), gamma.person('carl')];
  // Nora is invited already, asked for beside the page: on this machine the door has no code.
  const invited = await page.request.post(`/api/c/${gamma.slug}/invitations`, {
    headers: { Origin: test.info().project.use.baseURL ?? '' },
    data: { people: [{ email: nora, role: 'member' }] },
  });
  expect(invited.status()).toBe(201);
  const door = await aDoorWithACode(page);
  const closed = page
    .getByRole('alert')
    .filter({ hasText: /^An invitation is sent from here only by a device that has entered/ });
  const toTheCode = page.getByRole('link', { name: 'Enter the code' });
  const pending = page.getByRole('region', { name: 'Pending invitations' });
  const send = page.getByRole('button', { name: 'Send invitations' });
  const sendAgain = pending.getByRole('button', { name: `Send again to ${nora}` });

  await test.step('She adds Carl and sends: nothing is sent, and the page says why', async () => {
    await page.goto(`/${gamma.slug}/invitations`);
    await page.getByLabel('Email addresses').fill(carl);
    await page.getByLabel('Email addresses').press('Enter');
    await send.click();
    await expect(closeUp(closed)).toBeVisible();
    // The keyboard is on the way to the code, which brings the sentence into view with it.
    await expect(toTheCode).toBeFocused();
    await expect(closed).toBeInViewport();
    // The server answered, and refused: nothing says that no answer came.
    await expect(page.getByText('No answer. Check the list below.')).toHaveCount(0);
    await expect(pending.getByRole('listitem')).toHaveCount(1);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('What she typed is kept: Carl’s row, with its role, waits for the code', async () => {
    const rows = page.getByRole('list', { name: 'People to invite' }).getByRole('listitem');
    await expect(closeUp(rows)).toContainText(carl);
  });
  await test.step('Send again for Nora: the same words, and her invitation stays as it was', async () => {
    const saidBefore = await closed.elementHandle({ timeout: 5000 });
    await sendAgain.click();
    // The keyboard has left the button for the way to the code again.
    await expect(toTheCode).toBeFocused();
    await expect(closeUp(closed)).toBeVisible();
    // Said anew to somebody who hears the screen: the alert is a new one, drawn for this refusal.
    expect(await saidBefore.evaluate((alert) => alert.isConnected)).toBe(false);
    await expect(page.getByText('That did not work. Try again.')).toHaveCount(0);
    await expect(pending.getByRole('listitem')).toContainText('14 days left');
  });
  await test.step('The code is typed on this device, in another tab: Carl is invited, and the sentence goes', async () => {
    door.typeElsewhere();
    await send.click();
    await expect(closeUp(pending.getByRole('listitem').filter({ hasText: carl }))).toBeVisible();
    await expect(closed).toHaveCount(0);
    await expect(toTheCode).toHaveCount(0);
  });
  await test.step('The code changes: Send again says it once more, and the way leads to the code’s field', async () => {
    door.change();
    await sendAgain.click();
    await expect(closed).toBeVisible();
    await toTheCode.click();
    await expect(page).toHaveURL('/demo');
    await expect(closeUp(page.getByRole('textbox', { name: 'Code' }))).toBeVisible();
  });
});

// The same refusal, 401, is what a lead gets whose session has ended, as everybody's does at each
// deploy of the preview, while the device keeps its proof of the code. The page asks who is
// signed in before it speaks of a code. Here the door has no code at all, as in the local app.
test('A lead whose session has ended while Invitations was open is taken to sign in, and is not told to enter a code', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  await page.goto(`/${gamma.slug}/invitations`);
  await page.getByLabel('Email addresses').fill(gamma.person('carl'));
  await page.getByLabel('Email addresses').press('Enter');

  await test.step('Her session ends, as a deploy ends it, and she presses Send invitations', async () => {
    const ended = await page.request.delete('/api/session', {
      headers: { Origin: test.info().project.use.baseURL ?? '' },
    });
    expect(ended.status()).toBe(204);
    await page.getByRole('button', { name: 'Send invitations' }).click();
    await expect(page).toHaveURL('/');
    await expect(
      closeUp(page.getByRole('heading', { name: 'Sign in to your chapter' })),
    ).toBeVisible();
    // Nothing spoke of a code: the device may well have typed it, and here there is none.
    await expect(page.getByText(/entered the preview’s code/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Enter the code' })).toHaveCount(0);
  });
});

test('Invitations on the smallest phone, 320 by 568: “Send invitations” stands above the bar as it opens, and the way to the demo inbox is in view after a send', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  const send = page.getByRole('button', { name: 'Send invitations' });
  const toTheInbox = page.getByRole('link', { name: 'Open the demo inbox' });
  await page.setViewportSize({ width: 320, height: 568 });

  await test.step('The page opens: the form’s one button is whole, above the bar', async () => {
    await page.goto(`/${gamma.slug}/invitations`);
    await expect(send).toBeVisible();
    const [button, bar] = [
      await send.boundingBox(),
      await page.getByRole('navigation', { name: 'Places' }).boundingBox(),
    ];
    // The demo's sentence stands with the pending invitations, not between the title and the form.
    expect((button?.y ?? 0) + (button?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
    expect(await misfits(page)).toEqual([]);
  });
  await test.step('She invites Carl: where his email is, and the way there, are in view', async () => {
    await page.getByLabel('Email addresses').fill(gamma.person('carl'));
    await page.getByLabel('Email addresses').press('Enter');
    await send.click();
    const pending = page.getByRole('region', { name: 'Pending invitations' });
    await expect(pending.getByRole('listitem')).toContainText(gamma.person('carl'));
    await expect(
      closeUp(pending.getByText(/^This is a preview: no email is sent\./)),
    ).toBeInViewport({ ratio: 1 });
    await expect(toTheInbox).toBeInViewport({ ratio: 1 });
  });
});

/** An email of the inbox as its route answers one, sent now. The tokens open nothing. */
const anEmail = (to: string, kind: DemoInbox[number]['kind'], digit: string) => ({
  to,
  kind,
  link: `/${kind}#${digit.repeat(64)}`,
  sentAt: new Date().toISOString(),
});

test('The demo inbox on a phone and a desktop: it waits without moving, says when it is empty or could not be loaded, and keeps a long address inside its card', async ({
  page,
}) => {
  const inbox = '**/api/demo/inbox';
  const again = page.getByRole('button', { name: 'Check again' });
  // An address with a run of 60 letters that has no place to break, and one of the usual kind.
  const long = `${'a'.repeat(60)}@nucleate.test`;
  const listed = [
    anEmail(long, 'invitation', 'a'),
    anEmail('alpha.member2@nucleate.test', 'sign-in', 'b'),
  ];

  await test.step('While the inbox is asked for: its title and words, and the list on its way', async () => {
    // The answer is held back until the waiting screen has been looked at.
    const answer: { arrives?: () => void } = {};
    const held = new Promise<void>((resolve) => (answer.arrives = resolve));
    await page.route(inbox, async (route) => {
      await held;
      await route.fulfill({ json: [] });
    });
    await page.goto('/demo/inbox');
    await expect(inboxTitle(page)).toBeVisible();
    await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    // Nobody has pressed Check again yet: it keeps its words, and shows nothing as under way.
    await expect(again).not.toHaveAttribute('aria-busy');
    const waiting = await inboxTitle(page).boundingBox();
    answer.arrives?.();
    // An invitation's email leaves the list after fifteen minutes: the empty list says how it comes back.
    await expect(
      closeUp(
        page.getByText(
          'No emails in the last 15 minutes. Ask for a sign-in link or send an invitation. “Send again” on Invitations lists an older invitation anew.',
        ),
      ),
    ).toBeVisible();
    await expect(heard(page)).toHaveText('No emails');
    await expect(page.getByRole('main')).not.toHaveAttribute('aria-busy');
    // The page starts at the top of the window: nothing above the list moved when it came.
    expect(await inboxTitle(page).boundingBox()).toEqual(waiting);
    await expect(page.getByText(/^No email leaves this preview\./)).toBeVisible();
    // What a press on a link does, said before anybody presses one.
    await expect(
      page.getByText(
        'Opening a sign-in or invitation link signs this browser in as the recipient. Each link works once. Notification links open the chapter or stop one kind of email.',
      ),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.unroute(inbox);
  });
  await test.step('The server fails: the inbox says so, and what to do', async () => {
    await page.route(inbox, (route) => route.fulfill({ status: 500 }));
    await again.click();
    // Said as it comes, to somebody who hears the screen, by the place that says what a check led to.
    await expect(closeUp(heard(page))).toHaveText(
      'The inbox could not be loaded. Check again in a moment.',
    );
    await expect(heard(page)).toBeVisible();
    await page.unroute(inbox);
  });
  await test.step('Check again asks anew, and the emails are listed', async () => {
    await page.route(inbox, (route) => route.fulfill({ json: listed }));
    await again.click();
    await expect(emails(page).getByRole('listitem')).toHaveCount(2);
    // How many came is said too, and drawn nowhere: the list shows it.
    await expect(heard(page)).toHaveText('2 emails');
    // The button that asked keeps the keyboard through both answers.
    await expect(closeUp(again)).toBeFocused();
  });
  await test.step('Two emails, one to an address of 60 letters without a break: each in its row', async () => {
    await expect(closeUp(emailTo(page, 'alpha.member2@nucleate.test'))).toContainText(
      /Sign-in link · \d\d:\d\d/,
    );
    await expect(emailTo(page, long)).toContainText(/Invitation · \d\d:\d\d/);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Check again while two are listed: they stay while it checks, then a third joins', async () => {
    const answer: { arrives?: () => void } = {};
    const held = new Promise<void>((resolve) => (answer.arrives = resolve));
    const third = anEmail('beta.lead@nucleate.test', 'sign-in', 'c');
    await page.unroute(inbox);
    await page.route(inbox, async (route) => {
      await held;
      await route.fulfill({ json: [third, ...listed] });
    });
    await again.click();
    await expect(again).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    // The list is not taken away for a grey row while the answer is on its way.
    await expect(emails(page).getByRole('listitem')).toHaveCount(2);
    answer.arrives?.();
    await expect(closeUp(emailTo(page, 'beta.lead@nucleate.test'))).toBeVisible();
    await expect(heard(page)).toHaveText('3 emails');
  });
  await test.step('The window comes back into use: the inbox asks anew by itself', async () => {
    await page.unroute(inbox);
    await page.route(inbox, (route) => route.fulfill({ json: listed }));
    // As when somebody returns from the tab where they asked for a link.
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(emails(page).getByRole('listitem')).toHaveCount(2);
    await expect(heard(page)).toHaveText('2 emails');
  });
  await test.step('At 320, 390 and 1440 wide nothing sticks out, and the address breaks inside its card', async () => {
    const card = page.getByRole('region', { name: 'Emails' });
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(emailTo(page, long)).toBeVisible();
      expect(await misfits(page), `at ${width}`).toEqual([]);
      const [around, address] = [
        await card.boundingBox(),
        await emailTo(page, long).getByText(long, { exact: true }).boundingBox(),
      ];
      const [left, right] = [around?.x ?? 0, (around?.x ?? 0) + (around?.width ?? 0)];
      expect(address?.x, `at ${width}`).toBeGreaterThanOrEqual(left);
      expect((address?.x ?? 0) + (address?.width ?? 0), `at ${width}`).toBeLessThanOrEqual(right);
      // Each link is a target of 44 pixels, whatever the window.
      const target = await emails(page).getByRole('link').first().boundingBox();
      expect(target?.height, `at ${width}`).toBeGreaterThanOrEqual(44);
    }
  });
  await test.step('By the keyboard: Check again and the two ways back, then each email’s link, named by whose it is', async () => {
    await page.reload();
    await expect(emails(page).getByRole('listitem')).toHaveCount(2);
    const links = [
      page.getByRole('link', { name: `Open invitation to ${long}` }),
      page.getByRole('link', { name: 'Open sign-in link to alpha.member2@nucleate.test' }),
    ];
    // What asks and leads away stands above the list, so it is reached first and never moves.
    const stops = [
      again,
      page.getByRole('link', { name: 'Back to the demo people' }),
      page.getByRole('link', { name: 'Back to sign-in' }),
      ...links,
    ];
    for (const stop of stops) {
      await page.keyboard.press('Tab');
      await expect(stop).toBeFocused();
    }
    // A link leads into the app and nowhere else, token and all.
    await expect(links[0] ?? again).toHaveAttribute('href', `/invitation#${'a'.repeat(64)}`);
  });
});

test('The demo inbox is behind the door: it asks for the code at its own address, opens with it, and asks again when the code has changed', async ({
  page,
}) => {
  const door = await aDoorWithACode(page);
  const field = page.getByRole('textbox', { name: 'Code' });

  await test.step('A device that has not typed the code opens the inbox: the code is asked for', async () => {
    await page.goto('/demo/inbox');
    await expect(closeUp(field)).toBeVisible();
    await expect(inboxTitle(page)).toHaveCount(0);
    await expect(emails(page)).toHaveCount(0);
  });
  await test.step('With the code typed, the inbox opens where the form stood', async () => {
    await typeTheCode(page);
    await expect(closeUp(inboxTitle(page))).toBeVisible();
    await expect(page).toHaveURL('/demo/inbox');
    // The form took the keyboard with it: it is on the screen that took its place, not on nothing.
    await expect(page.getByRole('main')).toBeFocused();
  });
  await test.step('The code changes while the inbox is open: Check again asks for the new one', async () => {
    door.change();
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(closeUp(page.getByRole('alert'))).toHaveText(
      'The code has changed. Enter the new one.',
    );
    await expect(field).toBeFocused();
    await expect(inboxTitle(page)).toHaveCount(0);
  });
});
