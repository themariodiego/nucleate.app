import { expect } from '@playwright/test';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, welcomePlaybook } from './support/gamma';

const title = 'Welcome desk';
const body =
  '## Set up\n- Name tags\n- [Map](https://example.com/map)\n\n- [x] Open the doors\n- [ ] Count seats';

test('AC1: write, preview and publish a formatted guide', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  const { slug, signInAs } = await gammaWith(page, { carl: 'coordinator' });
  await signInAs('carl');
  await page.goto('/' + slug + '/playbooks');
  await test.step('Write the welcome desk guide', async () => {
    await page.getByRole('button', { name: 'Write a playbook' }).click();
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.getByLabel('Category', { exact: true }).fill('Events');
    await page.getByLabel('Purpose', { exact: true }).fill('Help guests find a seat.');
    await page.getByLabel('Guide text').fill(body);
    const titleField = page.getByLabel('Title', { exact: true });
    await titleField.scrollIntoViewIfNeeded();
    await expect(closeUp(titleField)).toHaveValue(title);
  });
  const reader = page.getByRole('main');
  await test.step('Preview the heading, list and map link', async () => {
    await page.getByRole('button', { name: 'Preview' }).click();
    await expect(closeUp(reader.getByRole('heading', { name: 'Set up' }))).toBeVisible();
    await expect(
      closeUp(reader.getByRole('listitem').filter({ hasText: 'Name tags' })),
    ).toBeVisible();
    await expect(closeUp(reader.getByRole('link', { name: 'Map' }))).toHaveAttribute(
      'href',
      'https://example.com/map',
    );
  });
  await test.step('Check both states of the checklist', async () => {
    await expect(closeUp(reader.getByText('Open the doors', { exact: true }))).toBeVisible();
    await expect(reader.getByRole('checkbox', { name: 'Open the doors' })).toBeChecked();
    await expect(reader.getByRole('checkbox', { name: 'Count seats' })).not.toBeChecked();
  });
  await test.step('Publish and reopen the same guide', async () => {
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('/' + slug + '/playbooks/[a-f0-9-]{36}$'));
    await page.reload();
    await expect(closeUp(reader.getByRole('heading', { name: title }))).toBeVisible();
    await caption(page, 'Publish and reopen the same guide', 'bottom');
    await expect(reader.getByRole('checkbox', { name: 'Open the doors' })).toBeChecked();
    await expect(reader.getByRole('link', { name: 'Map' })).toHaveAttribute(
      'href',
      'https://example.com/map',
    );
  });
});

test('AC2: compare versions and restore a previous publication', async ({ page }) => {
  const { slug } = await gammaWith(page);
  await page.goto('/' + slug + '/playbooks');
  await page.getByRole('link', { name: welcomePlaybook }).click();
  await test.step('Revise the original chapter guide', async () => {
    await page.getByRole('button', { name: 'Edit playbook' }).click();
    await page.getByLabel('Guide text').fill('## Meet at reception\nPick up a name tag.');
    await page.getByRole('button', { name: 'Preview' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(closeUp(page.getByRole('heading', { name: 'Meet at reception' }))).toBeVisible();
  });
  await test.step('Publish a third version with a different meeting place', async () => {
    await page.getByRole('button', { name: 'Edit playbook' }).click();
    await page.getByLabel('Guide text').fill('## Meet in the atrium');
    await page.getByRole('button', { name: 'Preview' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(closeUp(page.getByRole('heading', { name: 'Meet in the atrium' }))).toBeVisible();
  });
  const earlier = page.getByRole('region', { name: 'Earlier version' });
  const laterColumn = page.getByRole('region', { name: 'Later version' });
  await test.step('Compare the original with version two', async () => {
    await page.getByRole('button', { name: 'Version history' }).click();
    await page.getByRole('combobox', { name: 'Earlier version' }).selectOption('1');
    await page.getByRole('combobox', { name: 'Later version' }).selectOption('2');
    const original = earlier.getByRole('heading', { name: 'Meet your team' });
    await original.scrollIntoViewIfNeeded();
    await expect(closeUp(original)).toBeVisible();
  });
  await test.step('Version two has the new reception heading', async () => {
    const revised = laterColumn.getByRole('heading', { name: 'Meet at reception' });
    await revised.scrollIntoViewIfNeeded();
    await expect(closeUp(revised)).toBeVisible();
  });
  await test.step('Restore the original text', async () => {
    await page.getByRole('button', { name: 'Restore version 1' }).click();
    await expect(closeUp(page.getByRole('heading', { name: 'Meet your team' }))).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Meet at reception' })).toHaveCount(0);
  });
  await test.step('Find all four publications in history', async () => {
    await page.getByRole('button', { name: 'Version history' }).click();
    const later = page.getByRole('combobox', { name: 'Later version' });
    await expect(closeUp(later)).toHaveValue('4');
    await expect(later.getByRole('option')).toHaveCount(4);
  });
});

test('AC3: suggest a change and notify the guide owner', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  await gamma.signInAs('carl');
  const id = crypto.randomUUID();
  await gamma.send('POST', gamma.at + '/playbooks', {
    id,
    content: {
      title: 'Prepare a meetup room',
      category: 'Events',
      purpose: 'Open the room.',
      body: '## Before the meetup\nCheck the aisles.',
    },
  });
  await gamma.signInAs('nora');
  const guidePath = '/' + gamma.slug + '/playbooks/' + id;
  await page.goto(guidePath);
  const suggestion = 'Add a quiet seating area.';
  await test.step('Send a suggestion from the guide', async () => {
    await page.getByRole('button', { name: 'Suggest a change' }).click();
    await page.getByLabel('Your suggestion').fill(suggestion);
    await page.getByRole('button', { name: 'Send suggestion' }).click();
    await expect(closeUp(page.getByText('Suggestion sent.'))).toBeVisible();
  });
  await gamma.signInAs('carl');
  await page.goto('/' + gamma.slug + '/notifications');
  const notice = page
    .getByRole('link', { name: /Nora Example suggested a change to.*Prepare a meetup room/ })
    .first();
  await test.step('The owner sees the suggestion in Notifications', async () => {
    await expect(closeUp(notice.locator('p').first())).toBeVisible();
  });
  await test.step('Open the guide and read the suggestion', async () => {
    await notice.click();
    await expect(page).toHaveURL(guidePath);
    const received = page.getByText(suggestion, { exact: true });
    await received.scrollIntoViewIfNeeded();
    await expect(closeUp(received)).toBeVisible();
  });
});

test('AC4: flag the guide to its owner at six months', async ({ page, as }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  const path = '/alpha/playbooks/demo-alpha-meetup';
  await as('alpha.coordinator');
  await page.clock.setFixedTime(new Date('2027-04-12T11:59:59Z'));
  await page.goto(path);
  const flag = page.getByText('Review due', { exact: true });
  await test.step('One second before six months', async () => {
    await expect(closeUp(page.getByText(/^Last reviewed:/))).toContainText('12 Oct');
    await expect(flag).toHaveCount(0);
  });
  await test.step('At six months the owner sees the flag', async () => {
    await page.clock.setFixedTime(new Date('2027-04-12T12:00:00Z'));
    await page.reload();
    await expect(closeUp(flag)).toBeVisible();
  });
  await test.step('The owner finds the flagged guide in the library', async () => {
    await page.goto('/alpha/playbooks');
    const row = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: 'Prepare a meetup room' }) });
    await expect(closeUp(row.getByText('Review due'))).toBeVisible();
  });
  await test.step('Another member sees the ordinary review date', async () => {
    await as('alpha.member1');
    await page.goto(path);
    await expect(closeUp(page.getByText(/^Last reviewed:/))).toContainText('12 Oct');
    await expect(flag).toHaveCount(0);
  });
});
