import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { expect, type Page } from '@playwright/test';
import { closeUp, test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

import { submit, open, button } from './support/planning';
const visible = async (page: Page, name: string) => {
  const part = page.getByText(name, { exact: true }).last();
  await part.scrollIntoViewIfNeeded();
  await expect(closeUp(part)).toBeVisible();
};

test('AC1: review waiting proposals, ask a question, decline with a reason or approve @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'lead' });
  const title = 'Volunteer skills exchange';
  const id = await submit(gamma, title, 1);
  await submit(gamma, 'Meet the volunteers');
  await test.step('Choose a waiting proposal', async () => {
    await page.goto('/' + gamma.slug + '/events');
    await page.getByRole('link', { name: 'Review proposals' }).click();
    await expect(closeUp(page.getByRole('link', { name: title, exact: true }))).toBeVisible();
  });
  await test.step('Record the first approval', async () => {
    await page.getByRole('link', { name: title }).click();
    await button(page, 'Approve proposal').click();
    await visible(page, 'Awaiting a second lead');
  });
  await test.step('Ask for clarification as the second lead', async () => {
    await gamma.signInAs('nora');
    await open(page, gamma, title);
    await page.getByLabel('Message to the proposer').fill('Can we use the library?');
    await button(page, 'Ask a question').click();
    const sent = page.getByText('Question sent.', { exact: true });
    await expect(sent).toBeFocused();
    await expect(sent).toBeInViewport();
    const recorded = page
      .getByRole('list', { name: 'Lead comments' })
      .getByText('Can we use the library?', { exact: true });
    await recorded.scrollIntoViewIfNeeded();
    await expect(closeUp(recorded)).toBeVisible();
  });
  await test.step('Decline the proposal with a reason', async () => {
    await page.getByLabel('Message to the proposer').fill('The room is fully booked.');
    await button(page, 'Decline proposal').click();
    const declined = page.getByText('Proposal declined.', { exact: true });
    await expect(declined).toBeFocused();
    await expect(declined).toBeInViewport();
    await visible(page, 'Declined');
  });
  await test.step('Read the decision as the proposer', async () => {
    await gamma.signInAs('carl');
    await page.goto('/' + gamma.slug + '/events/proposals/' + id);
    await visible(page, 'The room is fully booked.');
  });
  await test.step('Approve another waiting proposal', async () => {
    await gamma.signInAs('greta');
    await open(page, gamma, 'Meet the volunteers');
    await button(page, 'Approve proposal').click();
    await visible(page, 'Approved');
  });
});

test('AC2: approval creates a private draft owned by the proposer @phone', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const title = 'Volunteer welcome';
  await submit(gamma, title);
  await test.step('Approve the volunteer’s proposal', async () => {
    await open(page, gamma, title);
    await button(page, 'Approve proposal').click();
    await visible(page, 'Approved');
  });
  await test.step('Find the unpublished event as its proposer', async () => {
    await gamma.signInAs('carl');
    await open(page, gamma, title, 'Event drafts');
    await visible(page, 'Owner: Carl Example');
  });
  await test.step('Read the goal in the editable draft', async () => {
    const field = page.getByLabel('Description', { exact: true });
    await field.scrollIntoViewIfNeeded();
    await expect(closeUp(field)).toHaveValue('Share volunteer skills');
  });
});

test('AC3: a budget above the chapter limit needs two different leads @phone', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'lead' });
  const title = 'Volunteer workshop';
  await submit(gamma, title, 10001);
  await test.step('Set the chapter’s approval limit', async () => {
    await page.goto('/' + gamma.slug + '/settings');
    const limit = page.getByLabel('Second approval above (DKK)');
    await limit.fill('100');
    await button(page, 'Save changes').click();
    await expect
      .poll(
        async () =>
          chapterSettingsSchema.parse(
            await (await gamma.send('GET', gamma.at + '/settings')).json(),
          ).settings.budgetLimitMinor,
      )
      .toBe(10000);
    await limit.scrollIntoViewIfNeeded();
    await expect(closeUp(limit)).toHaveValue('100');
  });
  await test.step('Read the estimate above that limit', async () => {
    await open(page, gamma, title);
    await visible(page, 'DKK 100.01');
  });
  await test.step('Record the first lead’s approval', async () => {
    await button(page, 'Approve proposal').click();
    await visible(page, 'Awaiting a second lead');
    await expect(button(page, 'Approve proposal')).toBeDisabled();
  });
  await test.step('Check the proposer’s drafts before the second approval', async () => {
    await gamma.signInAs('carl');
    await page.goto('/' + gamma.slug + '/events/drafts');
    await visible(page, 'There are no event drafts here yet.');
    await expect(page.getByRole('link', { name: title })).toHaveCount(0);
  });
  await test.step('Approve as a different chapter lead', async () => {
    await gamma.signInAs('nora');
    await open(page, gamma, title);
    await button(page, 'Approve proposal').click();
    await visible(page, 'Approved');
  });
  await test.step('Open the approved draft as its proposer', async () => {
    await gamma.signInAs('carl');
    await open(page, gamma, title, 'Event drafts');
    await visible(page, 'Owner: Carl Example');
  });
});

test('a lead starts, edits and publishes a draft into Events', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const title = 'An evening of introductions';
  await page.goto('/' + gamma.slug + '/events');
  await page.getByRole('link', { name: 'Event drafts' }).click();
  await page.getByLabel('Draft title').fill(title);
  await button(page, 'Create draft').click();
  await page.getByRole('link', { name: title }).click();
  await page.getByLabel('Description', { exact: true }).fill('Meet the team.');
  await page.getByLabel('Location', { exact: true }).fill('Main hall');
  await page.getByLabel('Who is it for?').fill('All volunteers');
  await page.getByLabel('Starts at (UTC)').fill('2028-05-01T10:00');
  await page.getByLabel('Ends at (UTC)').fill('2028-05-01T12:00');
  await page.getByLabel('Capacity').fill('15');
  await button(page, 'Save draft').click();
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Capacity')).toHaveValue('15');
  await button(page, 'Publish event').click();
  await expect(page.getByText('Event published.', { exact: true })).toBeVisible();
  await gamma.signInAs('carl');
  await page.goto('/' + gamma.slug + '/events');
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByText('Main hall', { exact: true })).toBeVisible();
});

test('a review in a returning tab covers its private content during an account switch', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const title = 'Private welcome plan';
  const id = await submit(gamma, title);
  await open(page, gamma, title);
  await returnToMemberTab(page, {
    url: '**/proposal-reviews/' + id,
    switchAccount: async () => gamma.signInAs('carl'),
    covered: async () => {
      await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    },
  });
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  await expect(button(page, 'Approve proposal')).toHaveCount(0);
});

test('a decision from another lead wins over a stale open review', async ({ page, browser }) => {
  const gamma = await gammaWith(page, { nora: 'lead', carl: 'member' });
  const title = 'Orientation afternoon';
  const id = await submit(gamma, title);
  await gamma.signInAs('nora');
  const second = await browser.newContext({
    baseURL: test.info().project.use.baseURL ?? '',
    storageState: await page.context().storageState(),
  });
  await gamma.signInAs('greta');
  await open(page, gamma, title);
  const held = await holdMemberResponse(page, '**/proposal-reviews/' + id, 'POST', {
    beforeCommit: true,
  });
  try {
    await page.getByLabel('Message to the proposer').fill('An earlier decision.');
    await button(page, 'Decline proposal').click();
    await held.held;
    const other = await second.newPage();
    await open(other, gamma, title);
    await button(other, 'Approve proposal').click();
    await expect(other.getByText('Approved', { exact: true })).toBeVisible();
    held.release();
    await expect(page.getByText('Approved', { exact: true })).toBeVisible();
    await expect(page.getByText('An earlier decision.', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Open event draft' })).toBeVisible();
  } finally {
    await held.remove();
    await second.close();
  }
});
