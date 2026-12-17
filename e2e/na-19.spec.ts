import { expect, type Page, type Route } from '@playwright/test';
import { outboxSchema } from '@nucleate/shared';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, openEvidencePage, show, test } from './support/evidence';
import { misfits } from './support/measure';

// No email leaves the machine: a sign-in link is written to the outbox, which the local app shows
// to the holder of the seed token alone. Each test signs in as a demo person of its own, so that
// tests running side by side never read each other's links.
const seedToken = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
const linksTo = async (page: Page, email: string) =>
  outboxSchema
    .parse(
      await (await page.request.get(`/api/demo/outbox?to=${email}`, { headers: seedToken })).json(),
    )
    .map(({ link }) => link);

const sendButton = (page: Page) => page.getByRole('button', { name: 'Email me a sign-in link' });
const checkYourEmail = (page: Page) => page.getByRole('heading', { name: 'Check your email' });
const neutral = (email: string) =>
  `If ${email} has an invitation, a sign-in link is on its way. It works once, for 15 minutes.`;

/** Asks for a link on the sign-in screen, and answers with the link the outbox got for it, if any. */
async function askForALink(page: Page, email: string) {
  const before = await linksTo(page, email);
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await sendButton(page).click();
  await expect(closeUp(page.getByText(neutral(email)))).toBeVisible();
  // Not counted: a link that is written takes those older than fifteen minutes out of the outbox.
  const fresh = async () => (await linksTo(page, email)).filter((link) => !before.includes(link));
  return async () => {
    await expect.poll(fresh).toHaveLength(1);
    return (await fresh())[0] ?? '';
  };
}

/** Lets time pass for one person's sign-in links, and for nothing else on the server. */
async function minutesPass(page: Page, email: string, minutes: number) {
  const data = { email, minutes };
  const answer = await page.request.post('/api/demo/minutes-pass', { headers: seedToken, data });
  expect(answer.status()).toBe(204);
}

const home = (page: Page) => page.getByRole('heading', { name: 'Home' });
const oldLink = (page: Page) => page.getByRole('heading', { name: 'This link no longer works' });
const confirmSignInButton = (page: Page) =>
  page.getByRole('button', { name: 'Sign in', exact: true });

async function openSignInLink(page: Page, link: string) {
  await page.goto(link);
  await confirmSignInButton(page).click();
}

test('AC1: I ask for a sign-in link with my email, and opening the link signs me in', async ({
  page,
}) => {
  const email = 'alpha.member2@nucleate.test';
  const link = await test.step('Anton types his email and asks for a sign-in link', async () => {
    const sent = await askForALink(page, email);
    await expect(checkYourEmail(page)).toBeFocused();
    await expectNoAccessibilityViolations(page);
    return sent();
  });
  await test.step('He opens the link from the email: he is signed in, at Alpha’s home', async () => {
    await page.goto(link);
    await expect(page.getByRole('heading', { name: 'Finish signing in' })).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await confirmSignInButton(page).click();
    await expect(page).toHaveURL('/alpha/home');
    await expect(
      closeUp(page.getByText('You are signed in as Anton Example, a member of Alpha.')),
    ).toBeVisible();
  });
});

test('AC2: an email with no invitation gets the same neutral message, and no link is sent', async ({
  page,
}) => {
  const [stranger, invited] = ['nobody@nucleate.test', 'beta.member2@nucleate.test'];
  await test.step('An email nobody invited: “Check your email”, as for anyone', async () => {
    await askForALink(page, stranger);
    await expect(checkYourEmail(page)).toBeVisible();
  });
  const link =
    await test.step('An invited email, Bente’s: the same message, word for word', async () => {
      const sent = await askForALink(page, invited);
      await expect(checkYourEmail(page)).toBeVisible();
      return sent();
    });
  await test.step('The outbox holds a link for Bente and nothing for the stranger', async () => {
    expect(link).toMatch(/\/sign-in#[0-9a-f]{64}$/);
    const toStranger = await linksTo(page, stranger);
    expect(toStranger).toEqual([]);
    await openEvidencePage(page, 'The outbox');
    await show(page, `To ${invited}`, link.replace(/#.+/, '#… (64 digits)'));
    await show(page, `To ${stranger}`, `${toStranger.length} emails`);
  });
});

test('AC3: a link works once and for 15 minutes; an old link says so and offers a new one', async ({
  page,
}) => {
  const email = 'alpha.member3@nucleate.test';
  const link =
    await test.step('Agnes opens her link 14 minutes after asking: signed in', async () => {
      const link = await (await askForALink(page, email))();
      await minutesPass(page, email, 14);
      await openSignInLink(page, link);
      await expect(page).toHaveURL('/alpha/home');
      await expect(
        closeUp(page.getByText('You are signed in as Agnes Example, a member of Alpha.')),
      ).toBeVisible();
      return link;
    });
  await test.step('She signs out and opens the same link again: it no longer works', async () => {
    // Sign out is behind More since story 2.7.
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(sendButton(page)).toBeVisible();
    await openSignInLink(page, link);
    await expect(closeUp(oldLink(page))).toBeVisible();
    await expect(
      closeUp(page.getByText('A sign-in link works once, for 15 minutes.')),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('“Ask for a new link” takes her back to the sign-in screen', async () => {
    await page.getByRole('button', { name: 'Ask for a new link' }).click();
    await expect(closeUp(page.getByLabel('Email'))).toBeEditable();
  });
  await test.step('A new link, opened 16 minutes after asking: it no longer works either', async () => {
    const second = await (await askForALink(page, email))();
    await minutesPass(page, email, 16);
    await openSignInLink(page, second);
    await expect(closeUp(oldLink(page))).toBeVisible();
    expect((await page.request.get('/api/session')).status()).toBe(401);
  });
});

test('AC4: I stay signed in when I close and reopen the app, and I can sign out', async ({
  page,
  context,
}) => {
  const email = 'beta.member1@nucleate.test';
  await test.step('Birk signs in with a link', async () => {
    const sent = await askForALink(page, email);
    await openSignInLink(page, await sent());
    await expect(page).toHaveURL('/beta/home');
    await expect(
      closeUp(page.getByText('You are signed in as Birk Sample, a member of Beta.')),
    ).toBeVisible();
  });
  await test.step('He closes the browser and opens the app again: still signed in', async () => {
    const cookies = await context.cookies();
    const session = cookies.find(({ name }) => name === '__Host-session');
    const days = ((session?.expires ?? 0) - Date.now() / 1000) / 86_400;
    expect(days, 'Days the session’s cookie is kept').toBeGreaterThan(29);
    expect(days).toBeLessThanOrEqual(30);
    // A browser that closes drops every cookie without an end of its own, and keeps the rest.
    await page.goto('about:blank');
    await context.clearCookies();
    await context.addCookies(cookies.filter(({ expires }) => expires > 0));
    await page.goto('/');
    await expect(page).toHaveURL('/beta/home');
    await expect(
      closeUp(page.getByText('You are signed in as Birk Sample, a member of Beta.')),
    ).toBeVisible();
  });
  await test.step('He presses Sign out: the sign-in screen is back', async () => {
    // Sign out is behind More since story 2.7.
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(closeUp(sendButton(page))).toBeVisible();
    await page.goto('/beta/home');
    await expect(sendButton(page)).toBeVisible();
    expect((await page.request.get('/api/session')).status()).toBe(401);
  });
});

// Carried from the review of story 1.2: this is the product's first button with something under way.
test('While a link is being asked for, the button is busy: a second press does not ask again', async ({
  page,
}) => {
  const asked: Route[] = [];
  await page.route('**/api/sign-in/links', (route) => void asked.push(route));
  await page.goto('/');
  await page.getByLabel('Email').fill('beta.member3@nucleate.test');
  await sendButton(page).click();
  await expect(sendButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(sendButton(page)).toHaveAttribute('aria-busy', 'true');
  // Pressed as a person can press it: a busy button is not switched off, it only keeps still.
  await sendButton(page).click({ force: true });
  await page.getByLabel('Email').press('Enter');
  await Promise.all(asked.map((route) => route.continue()));
  await expect(checkYourEmail(page)).toBeVisible();
  expect(asked).toHaveLength(1);
});

test('“Check your email” keeps its card and its button whatever the address, on a phone and a desktop', async ({
  page,
}) => {
  // A university address of 51 letters, and one with a run of 60 letters that has no place to break.
  const long = [
    'bartholomew.exampleton@biochemistry.university.test',
    `${'a'.repeat(60)}@nucleate.test`,
  ];
  for (const width of [320, 390, 1440]) {
    for (const email of long) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/');
      const form = await sendButton(page).boundingBox();
      await page.getByLabel('Email').fill(email);
      await sendButton(page).click();
      await expect(page.getByText(neutral(email))).toBeVisible();
      const another = page.getByRole('button', { name: 'Use another email' });
      expect(await misfits(page), `${email} at ${width}`).toEqual([]);
      // The button is as wide as the form's was, and where it was: the card did not grow.
      expect(await another.boundingBox(), `${email} at ${width}`).toMatchObject({
        x: form?.x,
        width: form?.width,
      });
    }
  }
});

test('The field says what is no email address, and “Use another email” brings the address back', async ({
  page,
}) => {
  const [field, asked] = [page.getByLabel('Email'), [] as string[]];
  const error = page
    .getByRole('alert')
    .getByText('Enter your email address, such as name@example.org.');
  page.on('request', (request) => request.url().endsWith('/links') && asked.push(request.url()));
  await page.goto('/');

  // One line each: on the sign-in screen a caption of two lines would cut the logotype.
  await test.step('Nothing typed, then half an address: said under the field', async () => {
    await sendButton(page).click();
    await expect(closeUp(error)).toBeVisible();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expectNoAccessibilityViolations(page);
    await field.fill('beta.lead');
    await field.press('Enter');
    await expect(error).toBeVisible();
    expect(asked).toEqual([]);
  });
  await test.step('An address the server refuses: the same sentence', async () => {
    await page.route('**/api/sign-in/links', (route) => route.fulfill({ status: 400 }));
    await field.fill('beta.lead@nucleate.test');
    await field.press('Enter');
    await expect.poll(() => asked).toHaveLength(1);
    await expect(closeUp(error)).toBeVisible();
    await expect(checkYourEmail(page)).toBeHidden();
    await page.unroute('**/api/sign-in/links');
  });
  await test.step('“Use another email” brings the address back to the field', async () => {
    await field.press('Enter');
    await expect(error).toBeHidden();
    await page.getByRole('button', { name: 'Use another email' }).click();
    await expect(closeUp(field)).toHaveValue('beta.lead@nucleate.test');
    await expect(field).toBeFocused();
  });
});

test('A link that could not be checked says so and is not spent: “Try again” or a reload signs the person in', async ({
  page,
}) => {
  const [email, check] = ['beta.coordinator@nucleate.test', '**/api/sign-in'];
  for (const again of ['a press on “Try again”', 'a reload of the page'] as const) {
    await test.step('Bjarke asks for a link, and its check is lost: the screen says so', async () => {
      await page.context().clearCookies();
      const link = await (await askForALink(page, email))();
      await page.route(check, (route) => route.abort());
      await openSignInLink(page, link);
      await expect(
        closeUp(page.getByRole('heading', { name: 'This screen could not be loaded' })),
      ).toBeVisible();
      await page.unroute(check);
    });
    await test.step(`After ${again}, he is signed in: the link was not spent`, async () => {
      if (again === 'a reload of the page') {
        await page.reload();
        await confirmSignInButton(page).click();
      } else {
        await page.getByRole('button', { name: 'Try again' }).click();
      }
      await expect(page).toHaveURL('/beta/home');
      await expect(
        closeUp(page.getByText('You are signed in as Bjarke Sample, a coordinator of Beta.')),
      ).toBeVisible();
    });
  }
});

test('A used link, opened again by its owner who is still signed in, leads to their home', async ({
  page,
}) => {
  const link = await (await askForALink(page, 'alpha.coordinator@nucleate.test'))();
  await openSignInLink(page, link);
  await expect(home(page)).toBeVisible();
  await openSignInLink(page, link);
  await expect(page).toHaveURL('/alpha/home');
  await expect(
    closeUp(page.getByText('You are signed in as Aksel Example, a coordinator of Alpha.')),
  ).toBeVisible();
  await expect(oldLink(page)).toBeHidden();
});

test('Visiting a sign-in link without pressing Sign in never consumes the one-time token (link-scanner safe)', async ({
  page,
}) => {
  const email = 'beta.member3@nucleate.test';
  const link = await (await askForALink(page, email))();
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/sign-in') {
      posts.push(request.url());
    }
  });

  // Simulating an email security scanner opening the link and executing JavaScript without clicking.
  await page.goto(link, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Finish signing in' })).toBeVisible();
  expect(posts).toEqual([]);
  expect((await page.request.get('/api/session')).status()).toBe(401);

  // Reloading / opening the same link a second time and pressing Sign in still succeeds.
  await page.reload({ waitUntil: 'networkidle' });
  expect(posts).toEqual([]);
  await confirmSignInButton(page).click();
  await expect(page).toHaveURL('/beta/home');
  await expect(
    closeUp(page.getByText('You are signed in as Bo Sample, a member of Beta.')),
  ).toBeVisible();
  expect(posts).toHaveLength(1);
});
