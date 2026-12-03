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

test('Two tabs for the same author keep distinct new guides through reload and publication @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const library = '/' + gamma.slug + '/playbooks';
  const other = await page.context().newPage();
  const guides = [
    { tab: page, title: 'Welcome desk', body: 'Set out the badges.' },
    { tab: other, title: 'Room setup', body: 'Arrange the seats.' },
  ];
  for (const { tab, title, body } of guides) {
    await tab.goto(library);
    await tab.getByRole('button', { name: 'Write a playbook' }).click();
    await expect(tab.getByLabel('Title', { exact: true })).toHaveValue('');
    await tab.getByLabel('Title', { exact: true }).fill(title);
    await tab.getByLabel('Category', { exact: true }).fill('Events');
    await tab.getByLabel('Purpose', { exact: true }).fill('Welcome the team.');
    await tab.getByLabel('Guide text').fill(body);
  }
  for (const { tab, title, body } of guides) {
    await tab.reload();
    await expect(tab.getByLabel('Title', { exact: true })).toHaveValue(title);
    await expect(tab.getByLabel('Guide text')).toHaveValue(body);
    await tab.getByRole('button', { name: 'Preview' }).click();
    await tab.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(tab.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
  }
  const published = playbooksSchema.parse(
    await (await gamma.send('GET', gamma.at + '/playbooks')).json(),
  );
  const ids = guides.map(
    ({ title, body }) => published.find((g) => g.title === title && g.body === body)?.id,
  );
  expect(ids.every(Boolean)).toBe(true);
  expect(new Set(ids).size).toBe(2);
});

test('A new guide can be resumed from the library after leaving the editor and closing its tab', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const library = '/' + gamma.slug + '/playbooks';
  const writer = await page.context().newPage();
  await writer.goto(library + '/new');
  await writer.getByLabel('Title', { exact: true }).fill('Welcome desk');
  await writer.getByLabel('Guide text').fill('Set out the badges.');
  await writer.goto(library);
  await writer.close();
  await page.goto(library);
  await page.getByRole('link', { name: /Resume.*Welcome desk/ }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Welcome desk');
  await expect(page.getByLabel('Guide text')).toHaveValue('Set out the badges.');
});

test('A creation saved by an earlier editor keeps its words and original publication ID', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const { member } = (await (await gamma.send('GET', gamma.at + '/me')).json()) as {
    member: { id: string };
  };
  const id = crypto.randomUUID();
  await page.goto('/' + gamma.slug + '/playbooks');
  await page.evaluate(
    ({ key, draft }) => {
      localStorage.setItem(key, JSON.stringify(draft));
    },
    {
      key: 'guide:' + gamma.slug + ':' + member.id + ':new',
      draft: { id, submissionId: crypto.randomUUID(), base: null, content },
    },
  );
  await page.goto('/' + gamma.slug + '/playbooks/new');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(content.title);
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page).toHaveURL('/' + gamma.slug + '/playbooks/' + id);
  await page.goto('/' + gamma.slug + '/playbooks/new');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
});

test('An open More menu keeps its keyboard position when a publication finishes @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const id = crypto.randomUUID();
  const path = '/' + gamma.slug + '/playbooks/' + id;
  await gamma.send('POST', gamma.at + '/playbooks', { id, content });
  await page.goto(path + '/edit');
  await page.getByLabel('Guide text').fill('Prepare the seats.');
  await page.getByRole('button', { name: 'Preview' }).click();
  const held = await holdAnswers(page, '**' + gamma.at + '/playbooks/' + id);
  await page.getByRole('button', { name: 'Publish', exact: true }).press('Enter');
  await held.requested;
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'More' });
  const selected = dialog.getByRole('link', { name: 'Teams', exact: true });
  await selected.focus();
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/playbooks/' + id) && r.request().method() === 'PUT' && r.ok(),
  );
  held.answer(true);
  await saved;
  // Wait for the UI to acknowledge the completed publication underneath the sheet.
  await expect(page.getByText('Playbook published.', { exact: true })).toBeAttached();
  await expect(dialog).toBeVisible();
  await expect(selected).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(more).toBeFocused();
  await page.getByRole('button', { name: 'Open guide' }).click();
  await expect(page).toHaveURL(path);
  await expect(page.getByText('Prepare the seats.', { exact: true })).toBeVisible();
});

test('Two resume links merge different fields and keep both conflicting values through reload @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const library = '/' + gamma.slug + '/playbooks';
  await page.goto(library + '/new');
  await page.getByLabel('Title', { exact: true }).fill('Welcome desk');
  await page.getByLabel('Category', { exact: true }).fill('Events');
  await page.getByLabel('Purpose', { exact: true }).fill('Welcome the chapter.');
  await page.getByLabel('Guide text').fill('Set out the badges.');
  await page.goto(library);
  const other = await page.context().newPage();
  await other.goto(library);
  for (const tab of [page, other]) {
    await tab.getByRole('link', { name: /Resume draft.*Welcome desk/ }).click();
    await expect(tab.getByLabel('Title', { exact: true })).toHaveValue('Welcome desk');
  }
  await page.getByLabel('Title', { exact: true }).fill('Reception desk');
  await other.getByLabel('Guide text').fill('Prepare the badges.');
  await page.reload();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Reception desk');
  await expect(page.getByLabel('Guide text')).toHaveValue('Prepare the badges.');
  await other.reload();
  await expect(other.getByLabel('Guide text')).toHaveValue('Prepare the badges.');
  await page.getByLabel('Guide text').fill('Sort by name.');
  await other.getByLabel('Guide text').fill('Sort by team.');
  await expect(
    other
      .getByRole('group', { name: /Guide text.*two tabs/ })
      .getByRole('button')
      .first(),
  ).toBeFocused();
  await other.reload();
  const conflict = other.getByRole('group', { name: /Guide text.*two tabs/ });
  await expect(conflict).toContainText('Sort by name.');
  await expect(conflict).toContainText('Sort by team.');
  await conflict
    .getByRole('listitem')
    .filter({ hasText: 'Sort by team.' })
    .getByRole('button', { name: 'Keep this text' })
    .click();
  await expect(other.getByLabel('Guide text')).toBeFocused();
  await page.reload();
  await expect(page.getByLabel('Guide text')).toHaveValue('Sort by team.');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Reception desk');
  await expect(page.getByRole('group', { name: /Guide text.*two tabs/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Preview' }).click();
  await other.getByLabel('Guide text').fill('Use the updated team list.');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed in another tab');
  await expect(page.getByLabel('Guide text')).toHaveValue('Use the updated team list.');
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Use the updated team list.', { exact: true })).toBeVisible();
});

test('Removing a focused resume link hands the keyboard to Write a playbook @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const library = '/' + gamma.slug + '/playbooks';
  const writer = await page.context().newPage();
  await writer.goto(library + '/new');
  await writer.getByLabel('Title', { exact: true }).fill('Welcome desk');
  await page.goto(library);
  const resume = page.getByRole('link', { name: /Resume draft.*Welcome desk/ });
  await resume.focus();
  await writer.getByRole('button', { name: 'Cancel' }).click();
  await expect(resume).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Write a playbook' })).toBeFocused();
});

test('A removed preview link hands its keyboard to the published guide action @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const id = crypto.randomUUID();
  await gamma.send('POST', gamma.at + '/playbooks', { id, content });
  await page.goto('/' + gamma.slug + '/playbooks/' + id + '/edit');
  await page.getByLabel('Guide text').fill('[Room map](https://example.com/room)');
  await page.getByRole('button', { name: 'Preview' }).click();
  const held = await holdAnswers(page, '**' + gamma.at + '/playbooks/' + id);
  await page.getByRole('button', { name: 'Publish', exact: true }).press('Enter');
  await held.requested;
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('link', { name: 'Room map' })).toBeFocused();
  held.answer(true);
  await expect(page.getByRole('button', { name: 'Open guide' })).toBeFocused();
});

test('The editor keeps a shell control chosen while its code loads @phone', async ({
  page,
  as,
}) => {
  await as('alpha.coordinator');
  const code = await holdAnswers(page, '**/src/playbooks/guide-editor.tsx*');
  await page.goto('/alpha/playbooks/new', { waitUntil: 'commit' });
  await code.requested;
  const home = page.getByRole('link', { name: 'Home', exact: true }).first();
  const board = page.getByRole('link', { name: 'Board', exact: true }).first();
  await home.press('Tab');
  await expect(board).toBeFocused();
  code.answer(true);
  await expect(page.getByRole('heading', { name: 'Write a playbook' })).toBeVisible();
  await expect(board).toBeFocused();
});

test('Version history keeps a shell control chosen while the guide loads @phone', async ({
  page,
  as,
}) => {
  await as('alpha.coordinator');
  await page.goto('/alpha/playbooks/demo-alpha-meetup');
  const trigger = page.getByRole('button', { name: 'Version history' });
  await expect(trigger).toBeVisible();
  const guide = await holdAnswers(page, '**/api/c/alpha/playbooks');
  await trigger.press('Enter');
  await guide.requested;
  const home = page.getByRole('link', { name: 'Home', exact: true }).first();
  const board = page.getByRole('link', { name: 'Board', exact: true }).first();
  await home.press('Tab');
  await expect(board).toBeFocused();
  guide.answer(true);
  await expect(page.getByRole('heading', { name: 'Version history' })).toBeVisible();
  await expect(board).toBeFocused();
});
