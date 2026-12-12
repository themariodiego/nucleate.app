import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith } from './support/gamma';
import { expectFocusThenTab, holdAnswers } from './support/keyboard';
import { linesOf, linesOutside, misfits } from './support/measure';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Story 10.1, "Send feedback about the app": on every screen a member can open Feedback, choose
// problem, idea or praise, and write; the page they were on and the app version are attached for
// them; and they can see their own past feedback and its status.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const appVersion = '0.1.0';

async function gammaOf(page: Page) {
  return gammaWith(page, { carl: 'coordinator', nora: 'member' });
}

async function sentFeedback(
  gamma: Gamma,
  who: 'greta' | 'carl' | 'nora',
  item: {
    clientId?: string;
    kind: 'problem' | 'idea' | 'praise';
    body: string;
    page: string;
    appVersion?: string;
    shareNameWithMaintainers?: boolean;
  },
) {
  const clientId = item.clientId ?? randomUUID();
  await gamma.signInAs(who);
  await gamma.send('POST', `${gamma.at}/feedback`, {
    clientId,
    kind: item.kind,
    body: item.body,
    page: item.page,
    appVersion: item.appVersion ?? appVersion,
    shareNameWithMaintainers: item.shareNameWithMaintainers ?? false,
  });
}

const test = base.extend<{ gamma: Gamma }>({
  gamma: [async ({ page }, use) => use(await gammaOf(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const feedbackLink = (page: Page) => page.getByRole('link', { name: 'Feedback', exact: true });
const messageField = (page: Page) => page.getByLabel('Message', { exact: true });
const attachedRegion = (page: Page) =>
  page.getByRole('region', { name: 'Attached automatically', exact: true });
const historyList = (page: Page) =>
  page.getByRole('list', { name: 'Your past feedback', exact: true });
const historyItem = (page: Page, snippet: string) =>
  historyList(page).getByRole('listitem').filter({ hasText: snippet });

test('AC1: on every screen I can open Feedback, choose problem, idea or praise, and write @phone', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('nora');

  await test.step('Feedback is available on Home, Events, Growth and Board', async () => {
    for (const screen of ['home', 'events', 'growth', 'board']) {
      await page.goto(`/${gamma.slug}/${screen}`);
      const link = feedbackLink(page);
      await link.scrollIntoViewIfNeeded();
      await expect(link, `Feedback link on /${screen}`).toBeVisible();
    }
    const link = feedbackLink(page);
    await link.scrollIntoViewIfNeeded();
    await expect(closeUp(link)).toBeVisible();
  });

  await test.step('Nora opens Feedback from Board and sees problem, idea and praise choices', async () => {
    const link = feedbackLink(page);
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(title(page, 'Feedback')).toBeVisible();
    const kinds = page.getByRole('radiogroup', { name: 'Kind' });
    await kinds.scrollIntoViewIfNeeded();
    await expect(closeUp(kinds)).toBeVisible();
    await expect(kinds.getByRole('radio', { name: 'Problem' })).toBeVisible();
    await expect(kinds.getByRole('radio', { name: 'Idea' })).toBeVisible();
    await expect(kinds.getByRole('radio', { name: 'Praise' })).toBeVisible();
  });

  await test.step('She chooses Idea, writes her suggestion and sends it: “Feedback sent.”', async () => {
    await page.getByRole('radio', { name: 'Idea' }).check();
    await messageField(page).fill('Add a keyboard shortcut to jump straight to Focus.');
    await stopClock(page);
    await button(page, 'Send feedback').click();
    await expect(closeUp(page.getByText('Feedback sent.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  const isFeedbackPost = (response: {
    url(): string;
    request(): { method(): string };
    status(): number;
  }) =>
    response.url().includes(`/api/c/${gamma.slug}/feedback`) &&
    response.request().method() === 'POST' &&
    response.status() === 200;

  await test.step('She sends a problem report too', async () => {
    await page.getByRole('radio', { name: 'Problem' }).check();
    await messageField(page).fill('Date picker closes before selecting a day.');
    await Promise.all([
      page.waitForResponse(isFeedbackPost),
      button(page, 'Send feedback').click(),
    ]);
    await expect(messageField(page)).toHaveValue('');
    const problemRow = historyItem(page, 'Date picker closes');
    await problemRow.scrollIntoViewIfNeeded();
    await expect(closeUp(problemRow)).toContainText('Problem');
  });

  await test.step('She sends praise too, and all three stay saved after reload', async () => {
    await page.getByRole('radio', { name: 'Praise' }).check();
    await messageField(page).fill('The calm layout makes tasks easy to scan.');
    await Promise.all([
      page.waitForResponse(isFeedbackPost),
      button(page, 'Send feedback').click(),
    ]);
    await expect(messageField(page)).toHaveValue('');
    await expect(historyItem(page, 'The calm layout')).toContainText('Praise');

    await page.reload();
    await expect(title(page, 'Feedback')).toBeVisible();
    await expect(historyItem(page, 'Add a keyboard shortcut')).toContainText('Idea');
    await expect(historyItem(page, 'Date picker closes')).toContainText('Problem');
    const praiseRow = historyItem(page, 'The calm layout');
    await praiseRow.scrollIntoViewIfNeeded();
    await expect(closeUp(praiseRow)).toContainText('Praise');
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: the page I was on and the app version are attached for me @phone', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('nora');

  await test.step('Opening Feedback from Events attaches that page and the app version', async () => {
    await page.goto(`/${gamma.slug}/events`);
    await expect(title(page, 'Events')).toBeVisible();
    const link = feedbackLink(page);
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(title(page, 'Feedback')).toBeVisible();
    const attached = attachedRegion(page);
    await attached.scrollIntoViewIfNeeded();
    await expect(closeUp(attached)).toContainText(`/${gamma.slug}/events`);
    await expect(attached).toContainText(appVersion);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('The submitted feedback keeps the attached page and version after reload', async () => {
    await page.getByRole('radio', { name: 'Problem' }).check();
    await messageField(page).fill('Event date wraps awkwardly on a small screen.');
    await stopClock(page);
    await button(page, 'Send feedback').click();
    await expect(page.getByText('Feedback sent.', { exact: true })).toBeVisible();
    await page.clock.resume();

    await page.reload();
    await expect(title(page, 'Feedback')).toBeVisible();
    const meta = historyItem(page, 'Event date wraps awkwardly').getByText(`/${gamma.slug}/events`);
    await meta.scrollIntoViewIfNeeded();
    await expect(closeUp(meta)).toContainText(appVersion);
  });

  await test.step('Opening Feedback from Growth attaches the Growth page instead', async () => {
    await page.goto(`/${gamma.slug}/growth`);
    await expect(title(page, 'Growth')).toBeVisible();
    const link = feedbackLink(page);
    await link.scrollIntoViewIfNeeded();
    await link.click();
    const attached = attachedRegion(page);
    await attached.scrollIntoViewIfNeeded();
    await expect(closeUp(attached)).toContainText(`/${gamma.slug}/growth`);
    await expect(attached).toContainText(appVersion);
  });
});

test('AC3: I can see my past feedback and its status @phone', async ({ page, gamma }) => {
  await sentFeedback(gamma, 'nora', {
    kind: 'problem',
    body: 'First report about board filters.',
    page: `/${gamma.slug}/board`,
  });
  await sentFeedback(gamma, 'nora', {
    kind: 'praise',
    body: 'Second note praising weekly stats.',
    page: `/${gamma.slug}/focus`,
  });
  await gamma.signInAs('nora');

  await test.step('Nora sees her past feedback items newest first with their status', async () => {
    await page.goto(`/${gamma.slug}/feedback`);
    await expect(title(page, 'Feedback')).toBeVisible();
    const items = historyList(page).getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('Second note praising weekly stats.');
    await expect(items.nth(0)).toContainText('Praise');
    await expect(items.nth(0)).toContainText('New');
    await expect(items.nth(1)).toContainText('First report about board filters.');
    await expect(items.nth(1)).toContainText('Problem');
    await expect(items.nth(1)).toContainText('New');
    const latest = items.nth(0);
    await latest.scrollIntoViewIfNeeded();
    await expect(closeUp(latest)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Another member sees only their own feedback, never Nora’s', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/feedback`);
    await expect(title(page, 'Feedback')).toBeVisible();
    const empty = page
      .getByRole('region', { name: 'Your past feedback' })
      .getByText('You have not sent any feedback yet.');
    await expect(empty).toBeVisible();
    await empty.scrollIntoViewIfNeeded();
    await expect(closeUp(empty)).toBeVisible();
    await expect(page.getByText('First report about board filters.')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
});

test('Form validates empty message, keeps draft on reload and while sending, handles rollback, and preserves keyboard focus', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('nora');
  // Arrive via the top-bar Feedback link so TitleTakesKeyboard is active and tested across re-renders.
  await page.goto(`/${gamma.slug}/home`);
  await expect(title(page, 'Home')).toBeVisible();
  const link = feedbackLink(page);
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(title(page, 'Feedback')).toBeVisible();

  // Empty submit shows inline error and focuses message field without writing an empty draft.
  await button(page, 'Send feedback').click();
  await expect(page.getByText('Write a short message before sending.')).toBeVisible();
  await expect(messageField(page)).toBeFocused();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('feedback:')),
    ),
  ).toEqual([]);

  // Draft persists across reload.
  await page.getByRole('radio', { name: 'Idea' }).check();
  await messageField(page).fill('Draft feedback that survives reload.');
  await page.reload();
  await expect(title(page, 'Feedback')).toBeVisible();
  await expect(messageField(page)).toHaveValue('Draft feedback that survives reload.');
  await expect(page.getByRole('radio', { name: 'Idea' })).toBeChecked();

  // Optimistic create shows immediately while pending (never native disabled), then rolls back on 500.
  const held500 = await holdMemberResponse(page, `**/api/c/${gamma.slug}/feedback`, 'POST', {
    refuseBeforeCommit: 500,
  });
  await stopClock(page);
  const submitBtn = button(page, 'Send feedback');
  await submitBtn.focus();
  await submitBtn.press('Enter');
  await held500.held;
  await expect(submitBtn).toHaveAttribute('aria-busy', 'true');
  await expect(submitBtn).toHaveAttribute('aria-disabled', 'true');
  expect(await submitBtn.evaluate((el) => (el as HTMLButtonElement).disabled)).toBe(false);
  await expect(historyItem(page, 'Draft feedback that survives reload.')).toBeVisible();
  held500.release();
  await expect(page.getByText('Not sent. Try again.', { exact: true })).toBeVisible();
  await expect(historyItem(page, 'Draft feedback that survives reload.')).toHaveCount(0);
  await expect(messageField(page)).toHaveValue('Draft feedback that survives reload.');
  await held500.remove();
  await page.clock.resume();

  // 404 write refusal rolls back and keeps Feedback visible without covering the screen.
  const held404 = await holdMemberResponse(page, `**/api/c/${gamma.slug}/feedback`, 'POST', {
    refuseBeforeCommit: 404,
  });
  await stopClock(page);
  await submitBtn.click();
  await held404.held;
  held404.release();
  await expect(page.getByText('Not sent. Try again.', { exact: true })).toBeVisible();
  await expect(title(page, 'Feedback')).toBeVisible();
  await expect(messageField(page)).toHaveValue('Draft feedback that survives reload.');
  await held404.remove();
  await page.clock.resume();

  // Typing a new note while a send is in flight preserves the new draft and mints a fresh clientId.
  const heldOk = await holdMemberResponse(page, `**/api/c/${gamma.slug}/feedback`, 'POST');
  await stopClock(page);
  await submitBtn.focus();
  await submitBtn.press('Enter');
  await heldOk.held;
  await messageField(page).fill('Follow-up typed while first note is sending.');
  await expect(messageField(page)).toBeFocused();
  heldOk.release();
  await expect(page.getByText('Feedback sent.', { exact: true })).toBeVisible();
  await expect(historyItem(page, 'Draft feedback that survives reload.')).toBeVisible();
  await expect(messageField(page)).toHaveValue('Follow-up typed while first note is sending.');
  await expect(messageField(page)).toBeFocused();
  await heldOk.remove();
  await page.clock.resume();

  // Submitting the follow-up via keyboard settles cleanly and keeps focus on Send feedback.
  await submitBtn.focus();
  await submitBtn.press('Enter');
  await expect(historyItem(page, 'Follow-up typed while first note is sending.')).toBeVisible();
  await expect(messageField(page)).toHaveValue('');
  await expect(submitBtn).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expectFocusThenTab(
    page.getByRole('checkbox', {
      name: 'Share my name if a lead passes this to the app’s maintainers',
    }),
    submitBtn,
  );
});

test('Private past feedback stays hidden while returning to the tab and clears on account switch', async ({
  page,
  gamma,
}) => {
  await sentFeedback(gamma, 'nora', {
    kind: 'problem',
    body: 'Nora private feedback line.',
    page: `/${gamma.slug}/board`,
  });
  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/feedback`);
  await expect(historyItem(page, 'Nora private feedback line.')).toBeVisible();

  const url = `**/api/c/${gamma.slug}/feedback`;
  await returnToMemberTab(page, {
    url,
    covered: async () => {
      await expect(page.getByText('Nora private feedback line.')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(historyItem(page, 'Nora private feedback line.')).toBeVisible();
    },
  });

  await returnToMemberTab(page, {
    url,
    switchAccount: async () => {
      await gamma.signInAs('carl');
    },
    covered: async () => {
      await expect(page.getByText('Nora private feedback line.')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(page.getByText('Nora private feedback line.')).toHaveCount(0);
    },
  });
});

test('Long feedback wraps cleanly at 320, 390 and 1440 wide, and failed loads keep the h1 landmark and keyboard focus @phone', async ({
  page,
  gamma,
}) => {
  const longWord = 'KonstantinopoulouBiotechnologyFeedbackVerificationToken2027';
  await sentFeedback(gamma, 'nora', {
    kind: 'idea',
    body: longWord,
    page: `/${gamma.slug}/playbooks`,
  });
  await gamma.signInAs('nora');

  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    await page.goto(
      `/${gamma.slug}/feedback?from=${encodeURIComponent(`/${gamma.slug}/playbooks`)}`,
    );
    const row = historyItem(page, longWord);
    await expect(row).toBeVisible();
    expect(await misfits(page), `${size.width} wide`).toEqual([]);
    const textNode = row.getByText(longWord);
    expect(await linesOutside(textNode), `${size.width} wide`).toEqual([]);
    const lines = await linesOf(textNode);
    expect(lines.join(''), `${size.width} wide`).toBe(longWord);
  }

  // Error state preserves the mounted <h1> landmark and restores keyboard focus cleanly on Try again.
  const url = `**/api/c/${gamma.slug}/feedback`;
  const heldFail = await holdAnswers(page, url);
  await page.goto('about:blank');
  await page.goto(`/${gamma.slug}/feedback`);
  await heldFail.requested;
  heldFail.answer(false);
  await expect(title(page, 'Feedback')).toBeVisible();
  await expect(page.getByText('Feedback could not be loaded.')).toBeVisible();
  const retryBtn = button(page, 'Try again');
  await expect(retryBtn).toBeFocused();

  await page.unroute(url);
  const heldRecover = await holdAnswers(page, url);
  await retryBtn.press('Enter');
  await heldRecover.requested;
  await expect(title(page, 'Feedback')).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN');
  heldRecover.answer(true);
  await expect(historyItem(page, longWord)).toBeVisible();
  await expectFocusThenTab(title(page, 'Feedback'), page.getByRole('radio', { name: 'Problem' }));
  await page.unroute(url);

  // If the reader moves focus away before a held retry answers, focus stays where they moved it.
  const heldFailAgain = await holdAnswers(page, url);
  await page.goto('about:blank');
  await page.goto(`/${gamma.slug}/feedback`);
  await heldFailAgain.requested;
  heldFailAgain.answer(false);
  const retryAgain = button(page, 'Try again');
  await expect(retryAgain).toBeFocused();

  await page.unroute(url);
  const heldRecoverAway = await holdAnswers(page, url);
  await retryAgain.press('Enter');
  await heldRecoverAway.requested;
  const elsewhere = feedbackLink(page);
  await elsewhere.focus();
  await expect(elsewhere).toBeFocused();
  heldRecoverAway.answer(true);
  await expect(historyItem(page, longWord)).toBeVisible();
  await expect(elsewhere).toBeFocused();
  await page.unroute(url);
});
