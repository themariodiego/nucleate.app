import { playbooksSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdAnswers } from './support/keyboard';

const content = {
  title: 'Desk setup',
  category: 'Events',
  purpose: 'Open the room.',
  body: 'Open the door.',
};

test('A new guide keeps its creation ID and words through a lost answer, reload and retry', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator' });
  await page.goto('/' + gamma.slug + '/playbooks/new');
  for (const [label, value] of Object.entries({
    Title: content.title,
    Category: content.category,
    Purpose: content.purpose,
    'Guide text': content.body,
  }))
    await page.getByLabel(label, { exact: true }).fill(value);
  let created: string | undefined;
  await page.route('**' + gamma.at + '/playbooks', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    created = (route.request().postDataJSON() as { id: string }).id;
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort();
  });
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('could not be saved');
  await page.unroute('**' + gamma.at + '/playbooks');
  await gamma.signInAs('carl');
  await page.reload();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
  await gamma.signInAs('greta');
  await page.reload();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(content.title);
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  if (!created) throw new Error('The publication request did not carry a creation ID');
  await expect(page).toHaveURL('/' + gamma.slug + '/playbooks/' + created);
  const guides = playbooksSchema.parse(
    await (await gamma.send('GET', gamma.at + '/playbooks')).json(),
  );
  expect(guides.filter((g) => g.title === content.title)).toHaveLength(1);
});

test('An edited draft keeps its original base and can be reconciled after reading the newer guide', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const id = crypto.randomUUID();
  await gamma.send('POST', gamma.at + '/playbooks', { id, content });
  const path = '/' + gamma.slug + '/playbooks/' + id;
  await page.goto(path + '/edit');
  await page.getByLabel('Guide text').fill('My edited instructions.');
  await gamma.send('PUT', gamma.at + '/playbooks/' + id, {
    base: 1,
    content: { ...content, body: 'The other publication.' },
  });
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('A new version');
  await page.getByRole('button', { name: 'Open guide' }).click();
  await expect(page.getByText('The other publication.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit playbook' }).click();
  await expect(page.getByLabel('Guide text')).toHaveValue('My edited instructions.');
  await page.reload();
  await expect(page.getByLabel('Guide text')).toHaveValue('My edited instructions.');
  await page.getByRole('button', { name: 'Continue from version 2' }).click();
  await page.getByLabel('Guide text').fill('The other publication. My edited instructions.');
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(
    page.getByText('The other publication. My edited instructions.', { exact: true }),
  ).toBeVisible();
});

test('Whitespace errors identify each invalid field and focus the first', async ({ page, as }) => {
  await as('alpha.lead');
  await page.goto('/alpha/playbooks/new');
  for (const label of ['Title', 'Category', 'Purpose', 'Guide text'])
    await page
      .getByLabel(label, { exact: true })
      .fill(label === 'Title' || label === 'Category' ? 'Events' : '   ');
  await page.getByRole('button', { name: 'Preview' }).click();
  const purpose = page.getByLabel('Purpose', { exact: true });
  await expect(purpose).toBeFocused();
  await expect(purpose).toHaveAccessibleDescription(/purpose/i);
  await expect(page.getByLabel('Guide text')).toHaveAccessibleDescription(/enter.*guide text/i);
});

test('Unsent suggestions stay with their guide, member and chapter', async ({ page, as }) => {
  const toggle = page.getByRole('button', { name: 'Suggest a change' });
  const field = page.getByLabel('Your suggestion');
  const open = async (path: string) => {
    await page.goto(path);
    await toggle.click();
  };
  const alpha = '/alpha/playbooks/demo-playbook-1';
  await as('alpha.member1');
  await open(alpha);
  await field.fill('Save this for later.');
  await open('/alpha/playbooks/demo-alpha-meetup');
  await expect(field).toHaveValue('');
  await as('beta.member1');
  await open('/beta/playbooks/demo-playbook-1');
  await expect(field).toHaveValue('');
  await as('alpha.member2');
  await open(alpha);
  await expect(field).toHaveValue('');
  await as('alpha.member1');
  await open(alpha);
  await expect(field).toHaveValue('Save this for later.');
});

test('A delayed successful suggestion preserves later edits and intentional focus', async ({
  page,
  as,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await as('alpha.member1');
  await page.goto('/alpha/playbooks/demo-alpha-meetup');
  const toggle = page.getByRole('button', { name: 'Suggest a change' });
  await toggle.click();
  const field = page.getByLabel('Your suggestion');
  await field.fill('First suggestion.');
  const held = await holdAnswers(page, '**/playbooks/*/suggestions');
  await page.getByRole('button', { name: 'Send suggestion' }).click();
  await held.requested;
  await field.fill('More words written while waiting.');
  const link = page.getByRole('link', { name: 'Home', exact: true }).first();
  await link.focus();
  held.answer(true);
  await expect(page.getByText('Suggestion sent.')).toBeVisible();
  await expect(link).toBeFocused();
  await expect(field).toHaveValue('More words written while waiting.');
  await page.reload();
  await toggle.click();
  await expect(field).toHaveValue('More words written while waiting.');
});

test('A failed restore explains the error beside the chosen version on a phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const id = crypto.randomUUID();
  const guide = gamma.at + '/playbooks/' + id;
  await gamma.send('POST', gamma.at + '/playbooks', { id, content });
  await gamma.send('PUT', guide, { base: 1, content: { ...content, body: 'New instructions.' } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/' + gamma.slug + '/playbooks/' + id + '/history');
  const column = page.getByRole('region', { name: 'Earlier version' });
  await page.route('**' + guide, (route) => route.fulfill({ status: 503 }));
  await column.getByRole('button', { name: 'Restore version 1' }).click();
  await expect(column.getByRole('alert')).toBeInViewport();
  await expect(column.getByRole('alert')).toContainText('could not');
});

test('An unconfirmed suggestion retries the same ID while keeping the next suggestion', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const id = crypto.randomUUID();
  await gamma.send('POST', gamma.at + '/playbooks', { id, content });
  await page.goto('/' + gamma.slug + '/playbooks/' + id);
  const toggle = page.getByRole('button', { name: 'Suggest a change' });
  const field = page.getByLabel('Your suggestion');
  await toggle.click();
  await field.fill('First suggestion.');
  const path = '**/playbooks/' + id + '/suggestions';
  await page.route(path, async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort();
  });
  await page.getByRole('button', { name: 'Send suggestion' }).click();
  await expect(page.getByRole('alert')).toContainText('could not be sent');
  await field.fill('Second suggestion.');
  await page.unroute(path);
  await page.reload();
  await toggle.click();
  await expect(field).toHaveValue('Second suggestion.');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(field).toHaveValue('Second suggestion.');
  await page.getByRole('button', { name: 'Send suggestion' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const results = await gamma.send('GET', gamma.at + '/playbooks/' + id + '/suggestions');
  expect(await results.json()).toMatchObject([
    { body: 'Second suggestion.' },
    { body: 'First suggestion.' },
  ]);
});

test('An open editor cannot publish another member’s private draft after the browser account changes', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator' });
  const id = crypto.randomUUID();
  await gamma.send('POST', gamma.at + '/playbooks', { id, content });
  await page.goto('/' + gamma.slug + '/playbooks/' + id + '/edit');
  await page.getByLabel('Guide text').fill('Private draft for the first author.');
  await page.getByRole('button', { name: 'Preview' }).click();
  await gamma.signInAs('carl');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('sign-in changed');
  await page.reload();
  await expect(page.getByLabel('Guide text')).toHaveValue(content.body);
  await gamma.signInAs('greta');
  await page.reload();
  await expect(page.getByLabel('Guide text')).toHaveValue('Private draft for the first author.');
});
