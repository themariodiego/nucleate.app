import { addDays, dateIn, momentOf } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, names, ownPage } from './support/gamma';

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const title = 'Book the demo hall';
const open = 'Write the hall checklist';
const zone = 'Asia/Kathmandu';
const kinds = ['Mentions', 'Review results', 'Weekly digest'];
const links = ['https://example.com/receipt'];

async function setup(page: Page) {
  const gamma = await gammaWith(page, { nora: 'member' });
  const task = await gamma.task({
    title,
    why: 'Bring the team together.',
    done: 'The hall is booked.',
    state: 'open',
  });
  await gamma.signInAs('nora');
  const me = (await (await gamma.send('GET', gamma.at + '/me')).json()) as {
    member: { id: string; email: string };
  };
  const saved = await gamma.send('PUT', gamma.at + '/me', {
    name: names.nora,
    line: '',
    work: '',
    skills: [],
    wants: [],
    timeZone: zone,
    showEmail: false,
  });
  const { timeZone: savedZone } = (await saved.json()) as { timeZone: string };
  const base = gamma.at + '/tasks/' + task.id;
  const mention = async () => {
    await gamma.signInAs('greta');
    await gamma.send('POST', base + '/comments', { body: 'Thanks @[' + me.member.id + ']!' }, 201);
  };
  const submit = async () => {
    await gamma.signInAs('nora');
    await gamma.send('POST', base + '/submit', { note: 'The hall is booked.', links });
    await gamma.signInAs('greta');
  };
  const message = (kind: string) =>
    page
      .getByRole('listitem')
      .filter({ has: page.getByText(me.member.email, { exact: true }) })
      .filter({ has: page.getByText(kind, { exact: true }) });
  return { gamma, base, mention, submit, message, task, savedZone };
}
async function seen(locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  return closeUp(locator);
}
const bell = (page: Page, count: number) =>
  page.getByRole('link', { name: `Notifications, ${count} unread`, exact: true });
test('AC1: the bell opens my unread notification and remembers that I read it', async ({
  page,
}) => {
  const { gamma, task, mention } = await setup(page);
  await mention();
  await gamma.signInAs('nora');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/' + gamma.slug + '/board');
  await test.step('One unread notification on the bell', async () => {
    await expect(await seen(bell(page, 1))).toBeVisible();
    await caption(page, 'One unread notification on the bell', 'bottom');
  });
  await test.step('The bell lists the mention', async () => {
    await bell(page, 1).click();
    await expect(
      await seen(page.getByRole('listitem').filter({ hasText: 'mentioned you' })),
    ).toContainText(title);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The mention opens the task', async () => {
    await page.getByRole('link', { name: title }).click();
    await expect(await seen(page.getByRole('heading', { name: title }))).toBeVisible();
    await expect(page).toHaveURL('/' + gamma.slug + '/task/' + task.id);
  });
  await test.step('Read status survives a reload', async () => {
    await page.reload();
    await bell(page, 0).click();
    await expect(await seen(page.getByText('You’re all caught up.'))).toBeVisible();
  });
});

test('AC2: mentions and both review results arrive straight away', async ({ page }) => {
  const { gamma, base, mention, submit, message, task } = await setup(page);
  await mention();
  await gamma.signInAs('nora');
  await gamma.send('POST', base + '/claim');
  await submit();
  await gamma.send('POST', base + '/send-back', { comment: 'Add the booking time.' });
  await submit();
  await gamma.send('POST', base + '/approve');
  await page.goto('/demo/inbox');
  for (const [kind, words] of [
    ['Mentions', 'mentioned you'],
    ['Review results', 'asked for changes'],
    ['Review results', 'approved'],
  ] as const) {
    await test.step('Email from Greta: ' + words, async () => {
      const email = message(kind).filter({ hasText: words });
      await expect(await seen(email.getByText(new RegExp(words)))).toContainText(title);
      await expect(email.getByRole('link', { name: 'Open task' })).toHaveAttribute(
        'href',
        '/' + gamma.slug + '/task/' + task.id,
      );
      await expect(email.getByRole('link', { name: 'Stop these emails' })).toBeVisible();
    });
  }
});

async function wake(page: Page, gamma: Gamma, at: Date) {
  const result = await page.request.post('/api/demo/c/' + gamma.slug + '/mail-at', {
    headers: { ...ownPage(), Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
    data: { at: at.toISOString() },
  });
  expect(result.status()).toBe(204);
}
test('AC3: my Monday morning digest reports finished work, people, open and due tasks', async ({
  page,
}) => {
  const { gamma, base, submit, message, savedZone } = await setup(page);
  await gamma.send('POST', base + '/claim');
  await submit();
  await gamma.send('POST', base + '/approve');
  const now = new Date();
  let day = dateIn(now, zone);
  while (new Date(day + 'T12:00:00Z').getUTCDay() !== 1 || momentOf(day, 9, zone) <= now)
    day = addDays(day, 1);
  const morning = momentOf(day, 9, zone);
  await gamma.task({
    title: open,
    why: 'Prepare the hall.',
    done: 'A checklist is ready.',
    state: 'open',
    due: day,
  });
  await gamma.task({ title: 'Private draft', state: 'draft' });
  await wake(page, gamma, new Date(morning.getTime() - 1));
  await page.goto('/demo/inbox');
  const digest = message('Weekly digest');
  await expect(digest.filter({ hasText: day })).toHaveCount(0);
  await wake(page, gamma, morning);
  await wake(page, gamma, morning);
  await page.reload();
  const current = digest.filter({ hasText: day });
  await test.step('Monday at nine in Kathmandu: one digest', async () => {
    await expect(current).toHaveCount(1);
    await expect(
      await seen(current.getByText(`Week of ${day} · 09:00 ${savedZone}`, { exact: true })),
    ).toBeVisible();
    await expect(current.getByRole('link', { name: 'Stop these emails' })).toBeVisible();
    await expect(current).not.toContainText('Private draft');
  });
  for (const [section, proof] of [
    ['Done', title + ' — ' + names.nora],
    ['Open', open],
    ['Due', day + ' — ' + open],
  ] as const) {
    await test.step(section + ' on the board', async () => {
      const sectionOfMail = current.getByRole('group', { name: section, exact: true });
      await expect(await seen(sectionOfMail.getByText(proof, { exact: true }))).toBeVisible();
    });
  }
});

test('AC4: I can switch each email kind off and stop one kind from its email', async ({ page }) => {
  const { gamma, mention, message } = await setup(page);
  await mention();
  await page.goto('/demo/inbox');
  const stop = message('Mentions').getByRole('link', { name: 'Stop these emails' });
  await test.step('One press on the email stops mentions, even signed out', async () => {
    await page.context().clearCookies();
    await stop.click();
    await expect(await seen(page.getByText('These emails are turned off.'))).toBeVisible();
  });
  await gamma.signInAs('nora');
  const preferences = '/' + gamma.slug + '/notifications';
  await page.goto(preferences);
  await test.step('Only mention emails are off', async () => {
    await expect(await seen(page.getByRole('group', { name: 'Email preferences' }))).toBeVisible();
    await expect(page.getByLabel('Mentions', { exact: true })).not.toBeChecked();
    for (const kind of kinds.slice(1))
      await expect(page.getByLabel(kind, { exact: true })).toBeChecked();
  });
  for (const kind of kinds) {
    await test.step('Change ' + kind.toLowerCase() + ' and reopen preferences', async () => {
      const setting = page.getByLabel(kind, { exact: true });
      if (kind === 'Mentions') {
        await setting.check();
        await expect(setting).toBeEnabled();
      }
      await setting.uncheck();
      await expect(setting).toBeEnabled();
      await page.reload();
      await expect(await seen(setting.locator('..'))).toContainText(kind);
      await expect(setting).not.toBeChecked();
    });
  }
  await mention();
  await page.goto('/demo/inbox');
  await test.step('A second mention leaves only the first email', async () => {
    await expect(message('Mentions')).toHaveCount(1);
    await expect(await seen(message('Mentions').getByText(/mentioned you/))).toContainText(title);
  });
});
