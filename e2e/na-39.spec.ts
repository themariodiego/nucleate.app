import { addDays, dateIn, dayOfDate, momentOf } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, names, ownPage } from './support/gamma';

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const title = 'Book the demo hall';
const open = 'Write the hall checklist';
// Both are fixed-offset zones, different from the chapter. Keep the real alarm from crossing
// the test's boundary during setup when the suite runs just before 09:00 on a Monday.
const nextMonday = (now: Date, utcTime: string) => {
  const due = new Date(dateIn(now, 'UTC') + 'T' + utcTime + ':00Z');
  due.setUTCDate(due.getUTCDate() + ((8 - due.getUTCDay()) % 7));
  if (due <= now) due.setUTCDate(due.getUTCDate() + 7);
  return due;
};
const kinds = ['Mentions', 'Review results', 'Weekly digest'];
const links = ['https://example.com/receipt'];

async function setup(page: Page) {
  const now = new Date();
  const kathmandu = nextMonday(now, '03:15');
  const [zone, morning] =
    kathmandu.getTime() - now.getTime() > 5 * 60_000
      ? (['Asia/Kathmandu', kathmandu] as const)
      : (['Asia/Tokyo', nextMonday(now, '00:00')] as const);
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
  const message = (kind: string, email = me.member.email) =>
    page
      .getByRole('listitem')
      .filter({ has: page.getByText(email, { exact: true }) })
      .filter({ has: page.getByText(kind, { exact: true }) });
  return {
    gamma,
    base,
    mention,
    submit,
    message,
    email: me.member.email,
    task,
    savedZone,
    morning,
  };
}
// An alarm can commit after the inbox's first read. Ask through its visible refresh control
// until the particular demo recipient's known email is rendered.
async function waitForMail(page: Page, email: Locator) {
  await expect(async () => {
    if (!(await email.isVisible())) await page.getByRole('button', { name: 'Check again' }).click();
    await expect(email).toBeVisible({ timeout: 750 });
  }).toPass({ timeout: 12_000 });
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
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeFocused();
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
  const { gamma, base, mention, submit, message, email: recipient, task } = await setup(page);
  await mention();
  await gamma.signInAs('nora');
  await gamma.send('POST', base + '/claim');
  await submit();
  await gamma.send('POST', base + '/send-back', { comment: 'Add the booking time.' });
  await submit();
  await gamma.send('POST', base + '/approve');
  await gamma.signInAs('nora');
  await page.goto('/demo/inbox');
  await waitForMail(page, message('Review results').filter({ hasText: 'approved' }));
  for (const [kind, words, stop] of [
    ['Mentions', 'mentioned you', 'Stop mention emails'],
    ['Review results', 'asked for changes', 'Stop review emails'],
    ['Review results', 'approved', 'Stop review emails'],
  ] as const) {
    await test.step('Email from Greta: ' + words, async () => {
      const email = message(kind).filter({ hasText: words });
      const summary = email.getByText(new RegExp(names.greta + ' ' + words));
      await expect(await seen(summary)).toContainText(title);
      await expect(email.getByRole('link', { name: 'Open task' })).toHaveAttribute(
        'href',
        '/' + gamma.slug + '/task/' + task.id,
      );
      await expect(
        email.getByRole('link', {
          name: `${stop} to ${recipient}`,
          exact: true,
        }),
      ).toHaveAttribute('href', /^\/settings\/unsubscribe#[0-9a-f]{64}$/);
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
  const { gamma, base, submit, message, email: recipient, savedZone, morning } = await setup(page);
  await gamma.send('POST', base + '/claim');
  await submit();
  await gamma.send('POST', base + '/approve');
  const day = dateIn(morning, savedZone);
  await gamma.task({
    title: open,
    why: 'Prepare the hall.',
    done: 'A checklist is ready.',
    state: 'open',
    due: day,
  });
  await gamma.task({ title: 'Private draft', state: 'draft' });
  await wake(page, gamma, new Date(morning.getTime() - 1));
  await gamma.signInAs('nora');
  await page.goto('/demo/inbox');
  const digest = message('Weekly digest');
  await test.step('Just before nine, only the review email has arrived', async () => {
    const review = message('Review results').filter({ hasText: 'approved' });
    await expect(await seen(review.getByText(/approved/))).toContainText(title);
    await expect(digest).toHaveCount(0);
  });
  await wake(page, gamma, morning);
  await wake(page, gamma, morning);
  await page.reload();
  const shownDay = dayOfDate(day, savedZone, morning);
  const current = digest.filter({ hasText: shownDay });
  await test.step('Monday at nine on my clock: one digest', async () => {
    await expect(current).toHaveCount(1);
    await expect(
      await seen(current.getByText(`Week of ${shownDay} · 09:00 ${savedZone}`, { exact: true })),
    ).toBeVisible();
    await expect(
      current.getByRole('link', {
        name: `Stop weekly digests to ${recipient}`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(current).not.toContainText('Private draft');
  });
  for (const [section, proof] of [
    ['Done', title + ' — ' + names.nora],
    ['Open', open],
    ['Due', shownDay + ' — ' + open],
  ] as const) {
    await test.step(section + ' on the board', async () => {
      const sectionOfMail = current.getByRole('group', { name: section, exact: true });
      await expect(await seen(sectionOfMail.getByText(proof, { exact: true }))).toBeVisible();
    });
  }
});

test('AC4: I can switch each email kind off and stop one kind from its email', async ({ page }) => {
  const { gamma, base, submit, mention, message, morning, savedZone } = await setup(page);
  await gamma.send('POST', base + '/claim');
  await submit();
  await gamma.send('POST', base + '/send-back', { comment: 'Add the booking time.' });
  await mention();
  await wake(page, gamma, morning);
  await gamma.signInAs('nora');
  await page.goto('/demo/inbox');
  await expect(message('Review results').filter({ hasText: 'asked for changes' })).toBeVisible();
  await expect(
    message('Weekly digest').filter({
      hasText: dayOfDate(dateIn(morning, savedZone), savedZone, morning),
    }),
  ).toBeVisible();
  const stop = message('Mentions').getByRole('link', { name: /Stop mention emails/ });
  await test.step('One press on the email stops mentions, even signed out', async () => {
    const posts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/unsubscribe') {
        posts.push(request.url());
      }
    });
    await page.context().clearCookies();
    await stop.click();
    await expect(page.getByRole('heading', { name: 'Turn off these emails' })).toBeVisible();
    expect(posts).toEqual([]);
    await page.getByRole('button', { name: 'Turn off emails', exact: true }).click();
    await expect(await seen(page.getByText('These emails are turned off'))).toBeVisible();
    await expect(page).toHaveURL('/settings/unsubscribe');
    expect(posts).toHaveLength(1);
    await expect(page.getByRole('link', { name: 'Email preferences' })).toHaveAttribute(
      'href',
      '/' + gamma.slug + '/notifications',
    );
  });
  await gamma.signInAs('nora');
  await page.getByRole('link', { name: 'Email preferences' }).click();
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
  await submit();
  await gamma.send('POST', base + '/approve');
  const greta = (await (await gamma.send('GET', gamma.at + '/me')).json()) as {
    member: { email: string };
  };
  const nextWeek = addDays(dateIn(morning, savedZone), 7);
  await wake(page, gamma, momentOf(nextWeek, 12, 'Europe/Copenhagen'));
  await gamma.signInAs('nora');
  await page.goto('/demo/inbox');
  await test.step('The next digest reaches a subscribed chapter member', async () => {
    const control = message('Weekly digest', greta.member.email).getByText(
      new RegExp(
        'Week of ' +
          dayOfDate(nextWeek, 'Europe/Copenhagen', momentOf(nextWeek, 12, 'Europe/Copenhagen')),
      ),
    );
    await expect(await seen(control)).toBeVisible();
  });
  for (const [kind, original] of [
    ['Mentions', /mentioned you/],
    ['Review results', /asked for changes/],
    [
      'Weekly digest',
      new RegExp('Week of ' + dayOfDate(dateIn(morning, savedZone), savedZone, morning)),
    ],
  ] as const) {
    await test.step(kind + ': only my original email remains', async () => {
      await expect(message(kind)).toHaveCount(1);
      await expect(await seen(message(kind).getByText(original))).toBeVisible();
    });
  }
});
