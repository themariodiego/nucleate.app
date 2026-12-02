import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';

const form = '/alpha/events/proposals/new';
const title = 'Private exchange idea';

async function expireDuringSubmit(page: Page) {
  await page.goto(form);
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Goal', { exact: true }).fill('Help new volunteers learn.');
  await page.getByLabel('Who is it for?').fill('New volunteers');
  await page.getByLabel('Rough date').fill('2027-03-12');
  await page.getByLabel('What does it need?').fill('A meeting room');
  await page.getByLabel('Budget estimate (DKK)').fill('125.50');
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
