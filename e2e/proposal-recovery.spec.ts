import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { holdAnswers } from './support/keyboard';

const form = '/alpha/events/proposals/new';
const title = 'Private exchange idea';

async function fillProposal(page: Page) {
  await page.goto(form);
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Goal', { exact: true }).fill('Help new volunteers learn.');
  await page.getByLabel('Who is it for?').fill('New volunteers');
  await page.getByLabel('Rough date').fill('2027-03-12');
  await page.getByLabel('What does it need?').fill('A meeting room');
  await page.getByLabel('Budget estimate (DKK)').fill('125.50');
}

async function expireDuringSubmit(page: Page) {
  await fillProposal(page);
  await page.context().clearCookies();
  const refused = page.waitForResponse(
    (r) => r.url().endsWith('/api/c/alpha/proposals') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Submit proposal' }).click();
  expect((await refused).status()).toBe(401);
  await page.getByRole('link', { name: 'Sign in again' }).click({ timeout: 5000 });
  await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
}

async function signInByMail(page: Page, person: string) {
  const email = person + '@nucleate.test';
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await page.getByRole('link', { name: 'Open the demo inbox' }).click();
  await page
    .getByRole('link', { name: 'Open sign-in link to ' + email, exact: true })
    .first()
    .click();
}

test('An expired proposer signs back in to the same draft and submitting clears it @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await expireDuringSubmit(page);
  await signInByMail(page, 'alpha.member2');
  await expect(page).toHaveURL(form);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);
  await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('125.50');
  await page.getByRole('button', { name: 'Submit proposal' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('link', { name: 'Your proposals' }).click();
  await page.getByRole('link', { name: 'Propose an event' }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('');
});

test('A different member signing in on the same tab cannot recover the proposer’s draft @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await expireDuringSubmit(page);
  await signInByMail(page, 'alpha.member3');
  await expect(page).toHaveURL('/alpha/home');
  await page.goto(form);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('');
  await as('beta.member2');
  await page.goto('/beta/events/proposals/new');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await as('alpha.member2');
  await page.goto(form);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);
});

test('A full 60-character lead name wraps inside the proposal comment at each width @phone', async ({
  page,
  as,
}) => {
  const name = 'A'.repeat(60);
  await as('alpha.member1');
  await page.route('/api/c/alpha/proposals/alpha-lab', async (route) => {
    const response = await route.fetch();
    const proposal = (await response.json()) as { comments: { author: string }[] };
    for (const comment of proposal.comments) comment.author = name;
    await route.fulfill({ response, json: proposal });
  });
  await page.goto('/alpha/events/proposals/alpha-lab');
  const author = page.getByText(name, { exact: true });
  await expect(author).toBeVisible();
  const fits = await author.evaluate((element) => {
    const card = element.closest('.rounded-card')?.getBoundingClientRect();
    if (!card) return false;
    const words = document.createRange();
    words.selectNodeContents(element);
    return (
      Array.from(words.getClientRects()).every(
        (line) => line.left >= card.left && line.right <= card.right,
      ) && document.documentElement.scrollWidth <= document.documentElement.clientWidth
    );
  });
  expect(fits).toBe(true);
});

test('An expired session offers sign-in for the proposal list and detail @phone', async ({
  page,
  as,
}) => {
  for (const detail of [false, true]) {
    await as('alpha.member1');
    await page.goto(detail ? '/alpha/events/proposals' : '/alpha/events');
    const link = page.getByRole('link', {
      name: detail ? 'Open lab afternoon' : 'Your proposals',
      exact: true,
    });
    await expect(link).toBeVisible();
    await page.context().clearCookies();
    await link.click();
    await expect(page.getByRole('alert')).toContainText('Your session has ended');
    await page.getByRole('link', { name: 'Sign in again' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
  }
});

async function changeInOtherTab(other: Page, name: string) {
  await other.goto('/demo');
  await other.getByRole('button', { name: new RegExp(name) }).click();
  await expect(other).toHaveURL('/alpha/home');
}

test('An open chapter verifies the account before restoring a draft on normal form entry @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await fillProposal(page);
  await page.getByRole('link', { name: 'Your proposals' }).click();
  await page.getByRole('link', { name: 'All events' }).click();
  const other = await page.context().newPage();
  await changeInOtherTab(other, 'Agnes Example');
  await page.getByRole('link', { name: 'Propose an event', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await page.getByLabel('Title', { exact: true }).fill('Agnes’s own draft');
  await changeInOtherTab(other, 'Anton Example');
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);
});

test('A proposal tab discards an earlier list answer and hides private detail when the account changes @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const other = await page.context().newPage();
  let release!: () => void;
  let arrived!: () => void;
  const gate = new Promise<void>((done) => {
    release = done;
  });
  const held = new Promise<void>((done) => {
    arrived = done;
  });
  await page.route(
    '/api/c/alpha/proposals',
    async (route) => {
      const response = await route.fetch();
      arrived();
      await gate;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await page.goto('/alpha/events/proposals');
  await held;
  await changeInOtherTab(other, 'Agnes Example');
  release();
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open lab afternoon' })).toHaveCount(0);

  await changeInOtherTab(other, 'Alma Example');
  await page.goto('/alpha/events/proposals/alpha-lab');
  const comment = page.getByText('How many tables will you need?', { exact: true });
  await expect(comment).toBeVisible();
  await changeInOtherTab(other, 'Agnes Example');
  await expect(comment).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'This proposal is unavailable' })).toBeVisible();
});

test('Returning to a proposal form hides the draft while the current account is checked @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await fillProposal(page);
  // A cookie can change without any other app window announcing the new session.
  await as('alpha.member3');
  const held = await holdAnswers(page, '/api/c/alpha/proposals');
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
  });
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
  await held.requested;
  held.answer(true);
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
});

test('A real account-change refusal explains itself at the keyboard and respects a later focus choice @phone', async ({
  page,
  as,
}) => {
  for (const moveOn of [false, true]) {
    await as('alpha.member2');
    await fillProposal(page);
    await as('alpha.member3');
    let release!: () => void;
    let arrived!: () => void;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const refused = new Promise<void>((done) => {
      arrived = done;
    });
    await page.route(
      '/api/c/alpha/proposals',
      async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(412);
        arrived();
        await gate;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
    await refused;
    const elsewhere = page.getByRole('link', { name: 'Your proposals' });
    if (moveOn) await page.keyboard.press('Tab');
    if (moveOn) await expect(elsewhere).toBeFocused();
    release();
    const reload = page.getByRole('button', { name: 'Reload page' });
    await expect(reload).toHaveAccessibleDescription(/sign-in has changed/i);
    await expect(moveOn ? elsewhere : reload).toBeFocused();
    await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
  }
});
