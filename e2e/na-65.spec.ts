import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith } from './support/gamma';
import { expectFocusThenTab, holdAnswers } from './support/keyboard';
import { linesOf, linesOutside, misfits } from './support/measure';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Story 10.2, "Handle feedback": as a lead, I see feedback newest first and can mark an item new,
// planned, done or not now, with a reply; the sender is notified when the status changes; and I can
// pass an item to the app's maintainers in one click, without the sender's name unless they agreed.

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
  const res = await gamma.send('POST', `${gamma.at}/feedback`, {
    clientId,
    kind: item.kind,
    body: item.body,
    page: item.page,
    appVersion: item.appVersion ?? appVersion,
    shareNameWithMaintainers: item.shareNameWithMaintainers ?? false,
  });
  const data = (await res.json()) as { memberId: string; items: { id: string; body: string }[] };
  return {
    id: data.items.find((entry) => entry.body === item.body)?.id ?? '',
    memberId: data.memberId,
  };
}

const test = base.extend<{ gamma: Gamma }>({
  gamma: [async ({ page }, use) => use(await gammaOf(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const inboxList = (page: Page) => page.getByRole('list', { name: 'Feedback inbox', exact: true });
const inboxItem = (page: Page, snippet: string) =>
  inboxList(page).getByRole('listitem').filter({ hasText: snippet });
const historyList = (page: Page) =>
  page.getByRole('list', { name: 'Your past feedback', exact: true });
const historyItem = (page: Page, snippet: string) =>
  historyList(page).getByRole('listitem').filter({ hasText: snippet });
const bellLink = (page: Page) => page.getByRole('link', { name: /^Notifications,/ });

test('AC1: as a lead I see feedback newest first and can mark an item new, planned, done or not now, with a reply @phone', async ({
  page,
  gamma,
}) => {
  await sentFeedback(gamma, 'nora', {
    kind: 'problem',
    body: 'Board filter resets after switching tabs.',
    page: `/${gamma.slug}/board`,
  });
  await sentFeedback(gamma, 'carl', {
    kind: 'idea',
    body: 'Add a keyboard shortcut for Focus.',
    page: `/${gamma.slug}/focus`,
  });
  await gamma.signInAs('greta');

  await test.step('Greta opens the Feedback inbox and sees items newest first', async () => {
    await page.goto(`/${gamma.slug}/feedback`);
    await expect(title(page, 'Feedback')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Inbox', selected: true })).toBeVisible();
    const items = inboxList(page).getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('Add a keyboard shortcut for Focus.');
    await expect(items.nth(0)).toContainText('Carl Example');
    await expect(items.nth(1)).toContainText('Board filter resets after switching tabs.');
    await expect(items.nth(1)).toContainText('Nora Example');
    const newestBody = items.nth(0).getByText('Add a keyboard shortcut for Focus.');
    await newestBody.scrollIntoViewIfNeeded();
    await expect(closeUp(newestBody)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('She marks Carl’s idea Planned with a reply', async () => {
    const row = inboxItem(page, 'Add a keyboard shortcut for Focus.');
    await button(row, 'Update status').click();
    const statusSelect = row.getByLabel('Status', { exact: true });
    await expect(statusSelect.locator('option')).toHaveText(['New', 'Planned', 'Done', 'Not now']);
    await statusSelect.selectOption('planned');
    await row.getByLabel('Reply', { exact: true }).fill('Scheduled for next month’s release.');
    await stopClock(page);
    await button(row, 'Save update').click();
    await expect(page.getByText('Feedback updated.', { exact: true })).toBeVisible();
    await page.clock.resume();
    await expect(row).toContainText('Planned');
    const replyBox = row.getByText('Scheduled for next month’s release.');
    await replyBox.scrollIntoViewIfNeeded();
    await expect(closeUp(replyBox)).toBeVisible();
  });

  await test.step('She marks Nora’s problem Done, then Not now, and changes stay after reload', async () => {
    const row = inboxItem(page, 'Board filter resets after switching tabs.');
    await button(row, 'Update status').click();
    await row.getByLabel('Status', { exact: true }).selectOption('done');
    await row.getByLabel('Reply', { exact: true }).fill('Fixed in the latest board update.');
    await button(row, 'Save update').click();
    await expect(row).toContainText('Done');
    await expect(row).toContainText('Fixed in the latest board update.');

    await button(row, 'Update status').click();
    await row.getByLabel('Status', { exact: true }).selectOption('not_now');
    await row.getByLabel('Reply', { exact: true }).fill('Reopened for later review.');
    await button(row, 'Save update').click();
    await expect(row).toContainText('Not now');

    await page.reload();
    await expect(title(page, 'Feedback')).toBeVisible();
    const reloadedCarl = inboxItem(page, 'Add a keyboard shortcut for Focus.');
    await expect(reloadedCarl).toContainText('Planned');
    await expect(reloadedCarl).toContainText('Scheduled for next month’s release.');
    const reloadedNora = inboxItem(page, 'Board filter resets after switching tabs.');
    await expect(reloadedNora).toContainText('Not now');
    const savedReply = reloadedNora.getByText('Reopened for later review.');
    await savedReply.scrollIntoViewIfNeeded();
    await expect(closeUp(savedReply)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: the sender is notified when the status changes @phone', async ({ page, gamma }) => {
  await sentFeedback(gamma, 'nora', {
    kind: 'idea',
    body: 'Show event rooms on the mobile card.',
    page: `/${gamma.slug}/events`,
  });
  await gamma.signInAs('greta');

  await test.step('Greta marks Nora’s feedback Planned with a reply', async () => {
    await page.goto(`/${gamma.slug}/feedback`);
    const row = inboxItem(page, 'Show event rooms on the mobile card.');
    await button(row, 'Update status').click();
    await row.getByLabel('Status', { exact: true }).selectOption('planned');
    await row.getByLabel('Reply', { exact: true }).fill('Adding room names to event cards soon.');
    await button(row, 'Save update').click();
    await expect(button(row, 'Update status')).toBeVisible();
    await expect(row).toContainText('Planned');
    const reply = row.getByText('Adding room names to event cards soon.');
    await reply.scrollIntoViewIfNeeded();
    await expect(closeUp(reply)).toBeVisible();
  });

  await test.step('Nora receives an unread notification for the status change', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/home`);
    await expect(title(page, 'Home')).toBeVisible();
    await expect(bellLink(page)).toHaveAccessibleName('Notifications, 1 unread');
    await bellLink(page).click();
    await expect(title(page, 'Notifications')).toBeVisible();
    const noticeLink = page.getByRole('link', {
      name: /Greta Example marked your feedback Planned: “Show event rooms on the mobile card”/,
    });
    await noticeLink.scrollIntoViewIfNeeded();
    await expect(closeUp(noticeLink)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Opening the notification takes Nora to her updated feedback and clears the unread badge', async () => {
    const noticeLink = page.getByRole('link', {
      name: /Greta Example marked your feedback Planned: “Show event rooms on the mobile card”/,
    });
    await noticeLink.click();
    await expect(title(page, 'Feedback')).toBeVisible();
    await expect(bellLink(page)).toHaveAccessibleName('Notifications, 0 unread');
    const updated = historyItem(page, 'Show event rooms on the mobile card.');
    await expect(updated).toContainText('Planned');
    const replyText = updated.getByText('Adding room names to event cards soon.');
    await replyText.scrollIntoViewIfNeeded();
    await expect(closeUp(replyText)).toBeVisible();
  });
});

test('AC3: I can pass an item to the app’s maintainers in one click, without the sender’s name unless they agreed @phone', async ({
  page,
  gamma,
}) => {
  const noraSent = await sentFeedback(gamma, 'nora', {
    kind: 'problem',
    body: 'Calendar download fails on Safari.',
    page: `/${gamma.slug}/events`,
    shareNameWithMaintainers: false,
  });
  const carlSent = await sentFeedback(gamma, 'carl', {
    kind: 'idea',
    body: 'Export weekly tasks as plain text.',
    page: `/${gamma.slug}/board`,
    shareNameWithMaintainers: true,
  });
  await gamma.signInAs('greta');

  await test.step('Greta passes Nora’s item in one click without sharing Nora’s name', async () => {
    await page.goto(`/${gamma.slug}/feedback`);
    await expect(title(page, 'Feedback')).toBeVisible();
    const noraRow = inboxItem(page, 'Calendar download fails on Safari.');
    await expect(noraRow).toContainText('Sender’s name will not be shared with maintainers.');
    await stopClock(page);
    await button(noraRow, 'Pass to maintainers').click();
    await expect(page.getByText('Passed to maintainers.', { exact: true })).toBeVisible();
    await page.clock.resume();
    const passedNote = noraRow.getByText(/Passed to maintainers on .+ without sender’s name\./);
    await passedNote.scrollIntoViewIfNeeded();
    await expect(closeUp(passedNote)).toBeVisible();
    await expect(button(noraRow, 'Pass to maintainers')).toHaveCount(0);
  });

  await test.step('Greta passes Carl’s item in one click with Carl’s name because he agreed', async () => {
    const carlRow = inboxItem(page, 'Export weekly tasks as plain text.');
    await expect(carlRow).toContainText('Sender agreed to share their name with maintainers.');
    await button(carlRow, 'Pass to maintainers').click();
    const passedNote = carlRow.getByText(/Passed to maintainers on .+ with sender’s name\./);
    await passedNote.scrollIntoViewIfNeeded();
    await expect(closeUp(passedNote)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('The maintainer outbox omits Nora’s name and includes Carl’s name', async () => {
    const inboxRes = await page.request.get('/api/demo/inbox');
    expect(inboxRes.status()).toBe(200);
    const emails = (await inboxRes.json()) as {
      to: string;
      kind: string;
      summary?: string;
      sections?: { heading: string; lines: string[] }[];
    }[];
    const handoffs = emails.filter(
      (mail) => mail.kind === 'maintainer-feedback' && mail.to === 'maintainers@nucleate.test',
    );
    const noraMail = handoffs.find((mail) =>
      JSON.stringify(mail).includes('Calendar download fails on Safari.'),
    );
    const carlMail = handoffs.find((mail) =>
      JSON.stringify(mail).includes('Export weekly tasks as plain text.'),
    );
    expect(noraMail).toBeDefined();
    expect(carlMail).toBeDefined();

    const noraText = JSON.stringify(noraMail);
    expect(noraText).toContain(`/${gamma.slug}/events`);
    expect(noraText).toContain(appVersion);
    expect(noraText).not.toContain('Nora Example');
    expect(noraText).not.toContain(gamma.email('nora'));
    expect(noraText).not.toContain(noraSent.memberId);

    const carlText = JSON.stringify(carlMail);
    expect(carlText).toContain(`/${gamma.slug}/board`);
    expect(carlText).toContain(appVersion);
    expect(carlText).toContain('Carl Example');
    expect(carlText).not.toContain(gamma.email('carl'));
    expect(carlText).not.toContain(carlSent.memberId);

    await page.reload();
    const reloadedCarl = inboxItem(page, 'Export weekly tasks as plain text.');
    const passedNote = reloadedCarl.getByText(/Passed to maintainers on .+ with sender’s name\./);
    await passedNote.scrollIntoViewIfNeeded();
    await expect(closeUp(passedNote)).toBeVisible();
  });
});

test('Non-leads cannot access the inbox, reply-only edits send no notification, and demoted lead writes recover cleanly', async ({
  page,
  gamma,
}) => {
  const { id: feedbackId } = await sentFeedback(gamma, 'nora', {
    kind: 'problem',
    body: 'Reply-only check item.',
    page: `/${gamma.slug}/board`,
  });

  // Member and coordinator do not see the Inbox tab and get 403 on lead inbox endpoints.
  for (const who of ['nora', 'carl'] as const) {
    await gamma.signInAs(who);
    await page.goto(`/${gamma.slug}/feedback`);
    await expect(title(page, 'Feedback')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Inbox' })).toHaveCount(0);
    await gamma.send('GET', `${gamma.at}/feedback/inbox`, undefined, 403);
    await gamma.send(
      'PATCH',
      `${gamma.at}/feedback/${feedbackId}`,
      { status: 'planned', reply: 'Nope' },
      403,
    );
    await gamma.send('POST', `${gamma.at}/feedback/${feedbackId}/pass`, {}, 403);
  }

  // Saving a reply without changing status sends NO notification to the sender.
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/feedback`);
  const row = inboxItem(page, 'Reply-only check item.');
  await button(row, 'Update status').click();
  await row.getByLabel('Reply', { exact: true }).fill('Thanks, looking into this.');
  await button(row, 'Save update').click();
  await expect(row).toContainText('Thanks, looking into this.');

  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/home`);
  await expect(bellLink(page)).toHaveAccessibleName('Notifications, 0 unread');

  // 403 write refusal on an inbox mutation shows toast and keeps screen calm without calling guard.deny.
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/feedback`);
  const gretaRow = inboxItem(page, 'Reply-only check item.');
  await button(gretaRow, 'Update status').click();
  await gretaRow.getByLabel('Status', { exact: true }).selectOption('planned');
  const held403 = await holdMemberResponse(
    page,
    `**/api/c/${gamma.slug}/feedback/${feedbackId}`,
    'PATCH',
    { refuseBeforeCommit: 403 },
  );
  await stopClock(page);
  await button(gretaRow, 'Save update').click();
  await held403.held;
  held403.release();
  await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  await expect(title(page, 'Feedback')).toBeVisible();
  await held403.remove();
  await page.clock.resume();

  // Lead can also switch to My feedback tab and send their own feedback.
  await page.getByRole('tab', { name: 'My feedback' }).click();
  await expect(page.getByLabel('Message', { exact: true })).toBeVisible();
});

test('Lead inbox hides while returning to the tab and clears on account switch', async ({
  page,
  gamma,
}) => {
  await sentFeedback(gamma, 'nora', {
    kind: 'problem',
    body: 'Confidential chapter feedback note.',
    page: `/${gamma.slug}/board`,
  });
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/feedback`);
  await expect(inboxItem(page, 'Confidential chapter feedback note.')).toBeVisible();

  const url = `**/api/c/${gamma.slug}/feedback/inbox`;
  await returnToMemberTab(page, {
    url,
    covered: async () => {
      await expect(page.getByText('Confidential chapter feedback note.')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(inboxItem(page, 'Confidential chapter feedback note.')).toBeVisible();
    },
  });

  await returnToMemberTab(page, {
    url,
    switchAccount: async () => {
      await gamma.signInAs('carl');
    },
    covered: async () => {
      await expect(page.getByText('Confidential chapter feedback note.')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(page.getByText('Confidential chapter feedback note.')).toHaveCount(0);
    },
  });
});

test('Long inbox feedback and replies wrap cleanly at 320, 390 and 1440 wide, and failed loads recover focus @phone', async ({
  page,
  gamma,
}) => {
  const longWord = 'BiotechnologyChapterLeadInboxVerificationString2027LongToken';
  await sentFeedback(gamma, 'nora', {
    kind: 'idea',
    body: longWord,
    page: `/${gamma.slug}/playbooks`,
  });
  await gamma.signInAs('greta');

  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    await page.goto(`/${gamma.slug}/feedback`);
    const row = inboxItem(page, longWord);
    await expect(row).toBeVisible();
    expect(await misfits(page), `${size.width} wide`).toEqual([]);
    const textNode = row.getByText(longWord);
    expect(await linesOutside(textNode), `${size.width} wide`).toEqual([]);
    const lines = await linesOf(textNode);
    expect(lines.join(''), `${size.width} wide`).toBe(longWord);
  }

  // Error state preserves <h1> and restores focus cleanly on Try again.
  const url = `**/api/c/${gamma.slug}/feedback/inbox`;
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
  heldRecover.answer(true);
  await expect(inboxItem(page, longWord)).toBeVisible();
  await expectFocusThenTab(
    title(page, 'Feedback'),
    page.getByRole('tab', { name: 'Inbox', selected: true }),
  );
  await page.unroute(url);
});
