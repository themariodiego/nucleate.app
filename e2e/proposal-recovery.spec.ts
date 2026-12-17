import { outboxSchema } from '@nucleate/shared';
import { changeInOtherTab, holdMemberResponse } from './support/member-tab';
import { expect, type Page } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { holdAnswers } from './support/keyboard';

import { form, title, fillProposal } from './support/proposals';

const { SEED_TOKEN } = readSettings();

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
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('An expired proposer signs back in to the same draft and submitting clears it @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await expireDuringSubmit(page);
  const original = page.waitForResponse('/api/c/alpha/me');
  await signInByMail(page, 'alpha.member2');
  const restored = await original;
  expect(await restored.request().headerValue('X-Expected-Member')).toBe(
    'member-demo-alpha.member2',
  );
  expect(restored.status()).toBe(200);
  expect(await restored.headerValue('Set-Cookie')).toBeNull();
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
  const original = page.waitForResponse('/api/c/alpha/me');
  await signInByMail(page, 'alpha.member3');
  const declined = await original;
  expect(await declined.request().headerValue('X-Expected-Member')).toBe(
    'member-demo-alpha.member2',
  );
  expect(declined.status()).toBe(412);
  expect(await declined.headerValue('Set-Cookie')).toBeNull();
  await expect(page).toHaveURL('/alpha/home');
  await page.goto(form);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('');
  await as('beta.member2');
  await page.goto('/beta/events/proposals/new');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  // Signing in as a different member on the shared tab wiped the prior proposer's sessionStorage draft.
  await as('alpha.member2');
  await page.goto(form);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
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
  await page.routeWebSocket('**/live*', () => undefined);
  for (const detail of [false, true]) {
    await as('alpha.member1');
    await page.goto(detail ? '/alpha/events/proposals' : '/alpha/events');
    const link = page.getByRole('link', {
      name: detail ? 'Open lab afternoon' : 'Your proposals',
      exact: true,
    });
    await expect(link).toBeVisible();
    // Let the starting screen finish verifying before expiring the session on normal entry.
    await expect(page.getByRole('banner').getByRole('link')).toHaveAccessibleName(/unread/);
    if (!detail)
      await expect(page.getByRole('link', { name: 'Winter welcome evening' })).toBeVisible();
    await page.context().clearCookies();
    await link.click();
    await expect(page.getByRole('alert')).toContainText('Your session has ended');
    await page.getByRole('link', { name: 'Sign in again' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
  }
});

test('An open chapter verifies the account before restoring a draft on normal form entry @phone', async ({
  page,
  as,
}) => {
  await page.routeWebSocket('**/live*', () => undefined);
  await as('alpha.member2');
  await fillProposal(page);
  await page.getByRole('link', { name: 'Your proposals' }).click();
  await page.getByRole('link', { name: 'All events' }).click();
  await expect(page.getByRole('link', { name: 'Winter welcome evening' })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link')).toHaveAccessibleName(/unread/);
  // An unannounced cookie change makes the new form the first reader of the replacement account.
  await as('alpha.member3');
  await page.getByRole('link', { name: 'Propose an event', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await page.getByLabel('Title', { exact: true }).fill('Agnes’s own draft');
  const other = await page.context().newPage();
  await changeInOtherTab(other, { name: 'Anton Example', chapter: 'alpha' });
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
  const url = '/api/c/alpha/proposals';
  const firstList = page.waitForRequest(url);
  const held = await holdMemberResponse(page, url, 'GET');
  await page.goto('/alpha/events/proposals');
  await held.held;
  held.letNewThrough();
  await changeInOtherTab(other, { name: 'Agnes Example', chapter: 'alpha' });
  try {
    await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  } finally {
    held.release();
  }
  await held.delivered;
  expect((await firstList).headers()['x-expected-member']).toBe('member-demo-alpha.member1');
  await expect(page.getByRole('link', { name: 'Open lab afternoon' })).toHaveCount(0);

  await changeInOtherTab(other, { name: 'Alma Example', chapter: 'alpha' });
  const firstDetail = page.waitForRequest(url + '/alpha-lab');
  await page.goto('/alpha/events/proposals/alpha-lab');
  const comment = page.getByText('How many tables will you need?', { exact: true });
  await expect(comment).toBeVisible();
  expect((await firstDetail).headers()['x-expected-member']).toBe('member-demo-alpha.member1');
  await changeInOtherTab(other, { name: 'Agnes Example', chapter: 'alpha' });
  await expect(comment).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'This proposal is unavailable' })).toBeVisible();
  await other.goto('/alpha/profile');
  await other.getByRole('button', { name: 'See how others see you' }).click();
  await expect(other.getByRole('heading', { name: 'Agnes Example' })).toBeVisible();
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
    const held = await holdMemberResponse(page, '/api/c/alpha/proposals', 'POST');
    await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
    expect(await held.held).toBe(412);
    const elsewhere = page.getByRole('link', { name: 'Your proposals' });
    if (moveOn) await page.keyboard.press('Tab');
    if (moveOn) await expect(elsewhere).toBeFocused();
    held.release();
    const reload = page.getByRole('button', { name: 'Reload page' });
    await expect(reload).toHaveAccessibleDescription(/sign-in has changed/i);
    await expect(moveOn ? elsewhere : reload).toBeFocused();
    await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);
  }
});

test('Accepting an invitation as a newly signed-in user on the same tab wipes the prior proposer’s draft @phone', async ({
  page,
  as,
}) => {
  const email = `invitee.${freshMark()}@nucleate.test`;
  await as('alpha.lead');
  const origin = test.info().project.use.baseURL ?? '';
  const invited = await page.request.post('/api/c/alpha/invitations', {
    headers: { Origin: origin },
    data: { people: [{ email, role: 'member' }] },
  });
  expect(invited.status()).toBe(201);
  const outbox = await page.request.get(`/api/demo/outbox?to=${encodeURIComponent(email)}`, {
    headers: { Authorization: `Bearer ${SEED_TOKEN}` },
  });
  const [link = ''] = outboxSchema.parse(await outbox.json()).map((entry) => entry.link);
  expect(link).toMatch(/\/invitation#[0-9a-f]{64}$/);

  // Prior member expires mid-proposal on this shared tab, leaving proposal:* and return-to-event-proposals in sessionStorage.
  await as('alpha.member2');
  await expireDuringSubmit(page);
  const before = await page.evaluate(() => ({
    returnKey: sessionStorage.getItem('return-to-event-proposals'),
    proposalKeys: Object.keys(sessionStorage).filter((key) => key.startsWith('proposal:')),
  }));
  expect(before.returnKey).not.toBeNull();
  expect(before.proposalKeys.length).toBeGreaterThan(0);

  // Brand-new invitee accepts the invitation on the same tab (signedIn: true) and lands on /alpha/home.
  await page.goto(link);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page).toHaveURL('/alpha/home');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  const after = await page.evaluate(() => ({
    returnKey: sessionStorage.getItem('return-to-event-proposals'),
    proposalKeys: Object.keys(sessionStorage).filter((key) => key.startsWith('proposal:')),
  }));
  expect(after).toEqual({ returnKey: null, proposalKeys: [] });

  // Returning later as the prior proposer confirms their lingering proposal draft was wiped.
  await as('alpha.member2');
  await page.goto(form);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('');
});
