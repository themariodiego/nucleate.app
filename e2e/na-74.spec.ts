import { randomUUID } from 'node:crypto';
import { addDays, dateIn, eventsSchema, meSchema, playbooksSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp, hold } from './support/evidence';
import { title } from './support/focus';
import { gammaWith } from './support/gamma';

// Story 11.6 (NA-74), "Attach files by link" (covers R5):
// Members can paste links on tasks, playbooks and events; Google Docs, Sheets, Slides and Drive
// links show the right icon and an editable title; links open in a new tab and the app never asks
// for Google Drive access.

const docsUrl = 'https://docs.google.com/document/d/demo-meeting-notes/edit';
const sheetsUrl = 'https://docs.google.com/spreadsheets/d/demo-venue-budget/edit';
const slidesUrl = 'https://docs.google.com/presentation/d/demo-kickoff-deck/edit';
const driveUrl = 'https://drive.google.com/drive/folders/demo-event-assets';

/** Starts Gamma with Greta (lead), Nora (member), a starter task, welcome playbook, and one published event. */
async function gammaWithTargets(page: Page) {
  const gamma = await gammaWith(page, { nora: 'member' });
  const board = await gamma.kept();
  const task = board.tasks[0];
  if (!task) throw new Error('Expected a starter task in Gamma.');

  const guides = playbooksSchema.parse(
    await (await gamma.send('GET', `${gamma.at}/playbooks`)).json(),
  );
  const playbook = guides[0];
  if (!playbook) throw new Error('Expected the welcome playbook in Gamma.');

  const me = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json());
  const draftId = randomUUID();
  const futureDay = addDays(dateIn(new Date(), 'Europe/Copenhagen'), 10);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    {
      expectedMember: me.member.id,
      id: draftId,
      title: 'Winter workshop',
    },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/draft-${draftId}`,
    {
      expectedMember: me.member.id,
      base: 0,
      publish: true,
      title: 'Winter workshop',
      description: 'Gather the team and plan the season.',
      audience: 'Members',
      location: 'Commons',
      startsAt: `${futureDay}T17:00:00.000Z`,
      endsAt: `${futureDay}T19:00:00.000Z`,
      capacity: 30,
    },
    204,
  );
  const listedEvents = eventsSchema.parse(
    await (await gamma.send('GET', `${gamma.at}/events`)).json(),
  );
  const event = listedEvents.upcoming.find((one) => one.title === 'Winter workshop');
  if (!event) throw new Error('Expected the published Winter workshop event in Gamma.');

  await gamma.signInAs('nora');
  return { gamma, task, playbook, event };
}

const test = base.extend<{
  workspace: Awaited<ReturnType<typeof gammaWithTargets>>;
}>({
  workspace: [async ({ page }, use) => use(await gammaWithTargets(page)), { timeout: 60_000 }],
});

const linksCard = (page: Page) => page.getByRole('region', { name: 'Attached links', exact: true });

const linkRow = (scope: Locator, name: string) =>
  scope
    .getByRole('list', { name: 'Attached links', exact: true })
    .getByRole('listitem')
    .filter({
      has: scope.page().getByRole('link', { name: `${name} (opens in a new tab)`, exact: true }),
    });

async function pasteAndAttach(
  card: Locator,
  url: string,
  expectedDefaultTitle: string,
  expectedKindLabel: string,
  editedTitle?: string,
) {
  await card.getByRole('button', { name: 'Add link', exact: true }).click();
  const urlField = card.getByLabel('Link', { exact: true });
  await urlField.fill(url);
  await expect(card.getByTestId('link-kind-preview')).toContainText(expectedKindLabel);
  const titleField = card.getByLabel('Title', { exact: true });
  await expect(titleField).toHaveValue(expectedDefaultTitle);
  if (editedTitle !== undefined) {
    await titleField.fill(editedTitle);
  }
  await card.getByRole('button', { name: 'Attach link', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Add link', exact: true })).toBeVisible();
}

test('AC1: on tasks, playbooks and events I can paste a link with the right Google icon and an editable title @phone', async ({
  page,
  workspace: { gamma, task, playbook, event },
}) => {
  await test.step('Nora opens a task and pastes a Google Docs link with an editable title', async () => {
    await page.goto(`/${gamma.slug}/task/${task.id}`);
    await expect(title(page, task.title)).toBeVisible();
    const card = linksCard(page);
    await card.scrollIntoViewIfNeeded();
    await expect(card.getByText('No links attached yet.')).toBeVisible();

    await pasteAndAttach(card, docsUrl, 'Google Doc', 'Google Doc', 'Meeting notes');
    const row = linkRow(card, 'Meeting notes');
    await row.scrollIntoViewIfNeeded();
    await expect(closeUp(row.getByTestId('link-row-summary'))).toContainText('Meeting notes');
    await expect(row.getByTestId('link-row-summary')).toContainText('Google Doc');
    await expect(row.locator('[data-link-kind="google_doc"]')).toBeVisible();
  });

  await test.step('Nora pastes a Google Sheets link on the task and edits its title in place', async () => {
    const card = linksCard(page);
    await pasteAndAttach(card, sheetsUrl, 'Google Sheet', 'Google Sheet');
    const initialRow = linkRow(card, 'Google Sheet');
    await initialRow.scrollIntoViewIfNeeded();
    await expect(initialRow.locator('[data-link-kind="google_sheet"]')).toBeVisible();

    await initialRow
      .getByRole('button', { name: 'Edit title for Google Sheet', exact: true })
      .click();
    const editInput = card.getByLabel('Title', { exact: true });
    await editInput.fill('Venue budget sheet');
    await card.getByRole('button', { name: 'Save title', exact: true }).click();

    const renamedRow = linkRow(card, 'Venue budget sheet');
    await renamedRow.scrollIntoViewIfNeeded();
    await expect(renamedRow.getByTestId('link-row-summary')).toContainText('Venue budget sheet');
    await expect(renamedRow.getByTestId('link-row-summary')).toContainText('Google Sheet');

    // Unsafe javascript: links are refused with an inline message and never attached.
    await card.getByRole('button', { name: 'Add link', exact: true }).click();
    await card.getByLabel('Link', { exact: true }).fill('javascript:alert(1)');
    await card.getByLabel('Title', { exact: true }).fill('Bad script');
    await card.getByRole('button', { name: 'Attach link', exact: true }).click();
    await expect(card.getByRole('alert')).toContainText(
      'Enter a link starting with https:// or http://.',
    );
    await card.getByRole('button', { name: 'Cancel', exact: true }).click();

    // Reload confirms links and edited titles persist.
    await page.reload();
    await expect(title(page, task.title)).toBeVisible();
    const reloadedCard = linksCard(page);
    const reloadedRow = linkRow(reloadedCard, 'Venue budget sheet');
    await reloadedRow.scrollIntoViewIfNeeded();
    await expect(closeUp(reloadedRow.getByTestId('link-row-summary'))).toContainText(
      'Venue budget sheet',
    );
    await expect(linkRow(reloadedCard, 'Meeting notes')).toBeVisible();
  });

  await test.step('Nora attaches a Google Slides link to a playbook', async () => {
    await page.goto(`/${gamma.slug}/playbooks/${playbook.id}`);
    await expect(title(page, playbook.title)).toBeVisible();
    const card = linksCard(page);
    await card.scrollIntoViewIfNeeded();
    await pasteAndAttach(card, slidesUrl, 'Google Slides', 'Google Slides', 'Kickoff slides');
    const row = linkRow(card, 'Kickoff slides');
    await row.scrollIntoViewIfNeeded();
    await expect(closeUp(row.getByTestId('link-row-summary'))).toContainText('Kickoff slides');
    await expect(row.getByTestId('link-row-summary')).toContainText('Google Slides');
    await expect(row.locator('[data-link-kind="google_slides"]')).toBeVisible();
  });

  await test.step('Nora attaches a Google Drive link to an event', async () => {
    await page.goto(`/${gamma.slug}/events/${event.id}`);
    await expect(title(page, event.title)).toBeVisible();
    const card = linksCard(page);
    await card.scrollIntoViewIfNeeded();
    await pasteAndAttach(card, driveUrl, 'Google Drive', 'Google Drive', 'Event assets folder');
    const row = linkRow(card, 'Event assets folder');
    await row.scrollIntoViewIfNeeded();
    await expect(closeUp(row.getByTestId('link-row-summary'))).toContainText('Event assets folder');
    await expect(row.getByTestId('link-row-summary')).toContainText('Google Drive');
    await expect(row.locator('[data-link-kind="google_drive"]')).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: a link opens in a new tab and the app never asks for access to my Drive @phone', async ({
  page,
  context,
  workspace: { gamma, task },
}) => {
  const oauthHosts = [
    'accounts.google.com',
    'oauth2.googleapis.com',
    'www.googleapis.com',
    'apis.google.com',
    'drive.google.com',
  ];
  const requestedUrls: string[] = [];
  const recordRequest = (url: string) => {
    requestedUrls.push(url);
  };
  page.on('request', (request) => {
    recordRequest(request.url());
  });

  // Seed one attached Google Doc on the task through the API as Nora.
  await gamma.send('POST', `${gamma.at}/tasks/${task.id}/links`, {
    clientId: randomUUID(),
    url: docsUrl,
    title: 'Chapter brief',
  });

  await test.step('Nora opens the task and sees the attached link without any Drive permission prompt', async () => {
    await page.goto(`/${gamma.slug}/task/${task.id}`);
    await expect(title(page, task.title)).toBeVisible();
    const card = linksCard(page);
    await card.scrollIntoViewIfNeeded();
    const row = linkRow(card, 'Chapter brief');
    await row.scrollIntoViewIfNeeded();
    const anchor = row.getByRole('link', { name: /Chapter brief/ });
    await expect(closeUp(row.getByTestId('link-row-summary'))).toContainText('Chapter brief');
    await expect(anchor).toHaveAttribute('href', docsUrl);
    await expect(anchor).toHaveAttribute('target', '_blank');
    await expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');

    // No Drive OAuth / permission requests or prompts anywhere.
    for (const url of requestedUrls) {
      const host = new URL(url).hostname;
      expect(oauthHosts).not.toContain(host);
    }
    await expect(page.getByText(/access to (your|my) (google )?drive|connect google/i)).toHaveCount(
      0,
    );
  });

  await test.step('Clicking the link opens it in a new tab while keeping the app open', async () => {
    // Intercept the external destination so the test never leaves the local sandbox.
    await context.route('https://docs.google.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><title>Demo Google Doc</title><style>body{margin:220px 32px 32px;font:24px/1.3 sans-serif}h1{margin:0;width:fit-content}</style><h1>Demo Google Doc</h1>',
      });
    });

    const anchor = linkRow(linksCard(page), 'Chapter brief').getByRole('link', {
      name: /Chapter brief/,
    });
    const [popup] = await Promise.all([page.waitForEvent('popup'), anchor.click()]);
    await popup.waitForLoadState('domcontentloaded');
    expect(popup.url()).toBe(docsUrl);
    await expect(closeUp(popup.getByRole('heading', { name: 'Demo Google Doc' }))).toBeVisible();
    await hold(popup);
    // Original tab stays on the task page and never asks for Drive access.
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/task/${task.id}$`));
    await popup.close();
  });
});
