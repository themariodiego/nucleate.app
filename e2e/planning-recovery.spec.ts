import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { draftSchema, planningListSchema, reviewSchema } from '@nucleate/shared/event-planning';
import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { button, editorId, setBudget, submit } from './support/planning';

async function draft(page: Page) {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const list = gamma.at + '/event-drafts';
  const { memberId } = planningListSchema.parse(await (await gamma.send('GET', list)).json());
  const id = crypto.randomUUID();
  await gamma.send('POST', list, { id, expectedMember: memberId, title: 'New season' }, 204);
  const api = list + '/draft-' + id;
  const url = '/' + gamma.slug + '/events/drafts/draft-' + id;
  await page.goto(url);
  await expect(page.getByLabel('Location', { exact: true })).toBeVisible();
  return { gamma, api, url, memberId };
}

test('a save keeps the newer draft field and a crossing save shows both values for reconciliation @phone', async ({
  page,
}) => {
  const { gamma, api } = await draft(page);
  const location = page.getByLabel('Location', { exact: true });
  await location.fill('North hall');
  const reply = await holdMemberResponse(page, api, 'PUT');
  await button(page, 'Save draft').click();
  expect(await reply.held).toBe(204);
  await location.fill('West hall');
  reply.release();
  await expect(
    page.getByText('Earlier changes saved. Your newer edits are still unsaved.', { exact: true }),
  ).toBeVisible();
  await reply.remove();
  await expect(location).toHaveValue('West hall');
  await page.reload();
  await expect(location).toHaveValue('West hall');
  const crossed = await holdMemberResponse(page, api, 'PUT', { beforeCommit: true });
  await button(page, 'Save draft').click();
  await crossed.held;
  const { memberId, version, title, description, audience, startsAt, endsAt, capacity } =
    draftSchema.parse(await (await gamma.send('GET', api)).json());
  await gamma.send(
    'PUT',
    api,
    {
      expectedMember: memberId,
      base: version,
      publish: false,
      title,
      description,
      audience,
      startsAt,
      endsAt,
      capacity,
      location: 'East hall',
    },
    204,
  );
  crossed.release();
  await expect(location).toHaveValue('West hall');
  await expect(page.getByText('East hall', { exact: true })).toBeVisible();
  await crossed.remove();
  const comparison = page.getByRole('region', { name: 'Compare changes' });
  await expect(comparison.getByText('West hall', { exact: true })).toBeVisible();
  await expect(comparison.getByText('East hall', { exact: true })).toBeVisible();
  await button(page, 'Use my edits').press('Enter');
  await expect(button(page, 'Save draft')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: /save.*apply/i })).toBeInViewport();
  await button(page, 'Save draft').click();
  const saved = page.getByText('Draft saved.', { exact: true });
  await expect(saved).toBeFocused();
  await expect(saved).toBeInViewport();
  expect(draftSchema.parse(await (await gamma.send('GET', api)).json()).location).toBe('West hall');
});

test('review text, a direct draft title and editor values return only to their verified member and resource', async ({
  page,
}) => {
  const { gamma, url } = await draft(page);
  const loc = page.getByLabel('Location', { exact: true });
  await loc.fill('Private event edit');
  await page.reload();
  await expect(loc).toHaveValue('Private event edit');
  await gamma.signInAs('nora');
  await page.reload();
  await expect(loc).toHaveValue('');
  await gamma.signInAs('greta');
  await page.goto(url);
  await expect(loc).toHaveValue('Private event edit');
  const list = '/' + gamma.slug + '/events/drafts';
  await page.goto(list);
  const title = page.getByLabel('Draft title');
  await title.fill('First lead’s unpublished draft');
  await page.reload();
  await expect(title).toHaveValue('First lead’s unpublished draft');
  await gamma.signInAs('nora');
  await page.reload();
  await expect(title).toHaveValue('');
  await gamma.signInAs('greta');
  await page.reload();
  await expect(title).toHaveValue('First lead’s unpublished draft');
});

test('a lost question receipt reconciles once across reload, without consuming the next review message @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'lead' });
  const id = await submit(gamma, 'Volunteer forum');
  const url = '/' + gamma.slug + '/events/review/' + id;
  await page.goto(url);
  const message = page.getByLabel('Message to the proposer');
  await message.fill('Is the hall open?');
  const api = gamma.at + '/proposal-reviews/' + id;
  const reply = await holdMemberResponse(page, api, 'POST', { status: 503 });
  await button(page, 'Ask a question').click();
  expect(await reply.held).toBe(204);
  await message.fill('A separate follow-up.');
  reply.release();
  await expect(
    page.getByRole('list', { name: 'Lead comments' }).getByText('Is the hall open?'),
  ).toBeVisible();
  await reply.remove();
  await page.reload();
  await expect(message).toHaveValue('A separate follow-up.');
  await gamma.signInAs('nora');
  await page.reload();
  await expect(message).toHaveValue('');
  await gamma.signInAs('greta');
  await page.reload();
  await expect(message).toHaveValue('A separate follow-up.');
  await button(page, 'Ask a question').click();
  await expect(
    page.getByRole('list', { name: 'Lead comments' }).getByText('A separate follow-up.'),
  ).toBeVisible();
  const review = reviewSchema.parse(await (await gamma.send('GET', api)).json());
  expect(review.comments.map((c) => c.body)).toEqual([
    'Is the hall open?',
    'A separate follow-up.',
  ]);
});

test('a lead keeps their independent settings edits when the currency changes @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.goto('/' + gamma.slug + '/settings');
  const name = page.getByLabel('Chapter name', { exact: true });
  await name.fill('Gamma volunteers');
  const amount = page.getByLabel('Second approval above (DKK)');
  await amount.fill('1.234');
  await button(page, 'Save changes').click();
  await expect(amount).toHaveAccessibleDescription(/2 decimal places/);
  await amount.fill('125');
  await setBudget(gamma, { currency: 'JPY', budgetLimitMinor: 80 });
  await button(page, 'Save changes').click();
  await expect(page.getByLabel('Second approval above (JPY)')).toHaveValue('80');
  await expect(name).toHaveValue('Gamma volunteers');
  await button(page, 'Save changes').click();
  await page.reload();
  await expect(name).toHaveValue('Gamma volunteers');
});

test('a lead can return from an expired review and correct a missing decision message with the keyboard @phone', async ({
  page,
  as,
}) => {
  await as('alpha.lead');
  const url = '/alpha/events/review/alpha-lab';
  await page.goto(url);
  await button(page, 'Decline proposal').press('Enter');
  const field = page.getByLabel('Message to the proposer');
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(/question.*declin|declin.*question/i);
  await field.fill('My pending question');
  await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  await returnToMemberTab(page, {
    url: '**/proposal-reviews/alpha-lab',
    switchAccount: async () => {
      await page.context().clearCookies();
    },
    covered: async () => {
      await expect(field).toHaveCount(0);
    },
  });
  const sign = page.getByRole('link', { name: /sign in/i });
  await sign.click();
  await page.goto('/demo');
  await page.getByRole('button').filter({ hasText: 'Asta Example' }).click();
  await expect(page).toHaveURL(url);
  await expect(field).toHaveValue('My pending question');
});

test('a later direct draft survives the earlier creation receipt after leaving and returning to Events @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const url = '/' + gamma.slug + '/events/drafts';
  await page.goto(url);
  const field = page.getByLabel('Draft title');
  await field.fill('The first gathering');
  const reply = await holdMemberResponse(page, gamma.at + '/event-drafts', 'POST');
  await button(page, 'Create draft').click();
  expect(await reply.held).toBe(204);
  await field.fill('A separate meeting');
  await page.getByRole('link', { name: 'All events' }).click();
  await page.getByRole('link', { name: 'Event drafts' }).click();
  await expect(field).toHaveValue('A separate meeting');
  await expect(
    page.getByText('Your previous draft was created. Your new title is still here.', {
      exact: true,
    }),
  ).toBeVisible();
  await reply.remove();
  await expect(page.getByRole('link', { name: 'The first gathering' })).toHaveCount(1);
  await expect(field).toHaveValue('A separate meeting');
  await button(page, 'Create draft').click();
  await expect(page.getByRole('link', { name: 'A separate meeting' })).toHaveCount(1);
  await expect(field).toHaveValue('');
});

test('the waiting layout, pending action, question and second approval give a visible keyboard result with long names @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'lead' });
  const id = await submit(gamma, 'Volunteer forum', 1);
  await gamma.signInAs('carl');
  const name = 'Member'.repeat(10);
  await gamma.send('PUT', gamma.at + '/me', {
    name,
    line: '',
    work: '',
    skills: [],
    wants: [],
    timeZone: null,
    showEmail: false,
  });
  await gamma.signInAs('greta');
  const api = gamma.at + '/proposal-reviews/' + id;
  const read = await holdMemberResponse(page, api, 'GET');
  await page.goto('/' + gamma.slug + '/events/review/' + id);
  await read.held;
  const footer = page.getByRole('link', { name: 'All events' });
  const y = () => footer.evaluate((e) => e.getBoundingClientRect().top + scrollY);
  const waiting = await y();
  await expect(page.getByRole('button', { name: 'Approve proposal' })).toHaveCount(0);
  read.release();
  const approve = button(page, 'Approve proposal');
  await expect(approve).toBeVisible();
  await read.remove();
  expect(Math.abs((await y()) - waiting)).toBeLessThan(190);
  await expect(page.getByText('Proposed by ' + name)).toBeVisible();
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await noOverflow()).toBe(true);
  await expectNoAccessibilityViolations(page);
  const held = await holdMemberResponse(page, api, 'POST', { beforeCommit: true });
  await approve.press('Enter');
  await held.held;
  await expect(approve).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Recording approval…' })).toBeVisible();
  await expect(button(page, 'Decline proposal')).not.toHaveAttribute('aria-busy', 'true');
  // Let the real follow-up GET finish before removing Chromium’s route interceptor.
  held.release();
  const receipt = page.getByText('Approval recorded.', { exact: true });
  await expect(receipt).toBeFocused();
  await expect(receipt).toBeInViewport();
  await held.remove();
  await gamma.signInAs('nora');
  await page.reload();
  await approve.press('Enter');
  await expect(receipt).toBeFocused();
  await page.getByRole('link', { name: 'Open event draft' }).click();
  await expect(page.getByText('Owner: ' + name)).toBeVisible();
  expect(await noOverflow()).toBe(true);
  await expectNoAccessibilityViolations(page);
});

test('retry sends the original question after reload and a different lead cannot see its unsent successor', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'lead' });
  const id = await submit(gamma, 'Open house');
  const api = gamma.at + '/proposal-reviews/' + id;
  await page.goto('/' + gamma.slug + '/events/review/' + id);
  const message = page.getByLabel('Message to the proposer');
  await message.fill('Will there be refreshments?');
  const refusal = await holdMemberResponse(page, api, 'POST', { refuseBeforeCommit: 503 });
  await button(page, 'Ask a question').click();
  await refusal.held;
  await message.fill('My separate follow-up');
  refusal.release();
  const retry = button(page, 'Retry previous change');
  await expect(retry).toBeVisible();
  await refusal.remove();
  await gamma.signInAs('nora');
  await page.reload();
  await expect(message).toHaveValue('');
  await expect(retry).toHaveCount(0);
  await gamma.signInAs('greta');
  await page.reload();
  await expect(message).toHaveValue('My separate follow-up');
  await retry.click();
  await expect(
    page.getByRole('list', { name: 'Lead comments' }).getByText('Will there be refreshments?'),
  ).toBeVisible();
  await expect(message).toHaveValue('My separate follow-up');
  await expect(retry).toHaveCount(0);
  const review = reviewSchema.parse(await (await gamma.send('GET', api)).json());
  expect(review.comments.map((c) => c.body)).toEqual(['Will there be refreshments?']);
});

test('another lead publishes while the owner has unsent edits, which remain available to copy @phone', async ({
  page,
}) => {
  const { gamma, api } = await draft(page);
  const location = page.getByLabel('Location', { exact: true });
  await location.fill('The owner’s private alternative hall');
  await gamma.signInAs('nora');
  const d = draftSchema.parse(await (await gamma.send('GET', api)).json());
  await gamma.send(
    'PUT',
    api,
    {
      expectedMember: d.memberId,
      base: d.version,
      publish: true,
      title: d.title,
      description: 'Meet the volunteers',
      location: 'Published hall',
      audience: 'Volunteers',
      capacity: 7,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
    },
    204,
  );
  await gamma.signInAs('greta');
  await button(page, 'Save draft').press('Enter');
  const notice = page.getByRole('alert').filter({ hasText: /published.*copy/i });
  await expect(notice).toBeFocused();
  const mine = page.getByRole('textbox', { name: 'Your edit to Location' });
  await expect(mine).toHaveValue('The owner’s private alternative hall');
  await expect(mine).toHaveJSProperty('readOnly', true);
  await mine.press('ControlOrMeta+a');
  expect(
    await mine.evaluate(
      (el) =>
        el instanceof HTMLTextAreaElement && el.value.slice(el.selectionStart, el.selectionEnd),
    ),
  ).toBe('The owner’s private alternative hall');
  await expect(page.getByText('Published hall', { exact: true })).toBeVisible();
  await expect(button(page, 'Save draft')).toHaveCount(0);
  await page.reload();
  await expect(mine).toHaveValue('The owner’s private alternative hall');
  await gamma.signInAs('nora');
  await page.reload();
  await expect(page.getByRole('link', { name: 'View published event' })).toBeVisible();
  await expect(mine).toHaveCount(0);
  await gamma.signInAs('greta');
  await page.reload();
  await expect(mine).toHaveValue('The owner’s private alternative hall');
});

test('a newer explicit budget choice survives a name-only save reporting another lead’s currency @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const path = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const currency = page.getByLabel('Event budget currency');
  await expect(currency).toHaveValue('DKK');
  await gamma.signInAs('nora');
  await setBudget(gamma, { currency: 'JPY', budgetLimitMinor: 80 });
  await gamma.signInAs('greta');
  await page.getByLabel('Chapter name', { exact: true }).fill('Gamma volunteers');
  const save = button(page, 'Save changes');
  const reply = await holdMemberResponse(page, path, 'PATCH');
  const sent = page.waitForRequest(
    (r) => new URL(r.url()).pathname === path && r.method() === 'PATCH',
  );
  await save.click();
  expect(await reply.held).toBe(200);
  expect((await sent).postDataJSON()).toEqual({
    name: 'Gamma volunteers',
    expectedMember: await editorId(gamma),
  });
  await currency.selectOption('EUR');
  const euros = page.getByLabel('Second approval above (EUR)');
  await euros.fill('125');
  reply.release();
  await expect(save).not.toHaveAttribute('aria-busy', 'true');
  await expect(currency).toHaveValue('EUR');
  await expect(euros).toHaveValue('125');
  await reply.remove();
  const kept = async () =>
    chapterSettingsSchema.parse(await (await gamma.send('GET', path)).json()).settings;
  expect(await kept()).toMatchObject({
    name: 'Gamma volunteers',
    currency: 'JPY',
    budgetLimitMinor: 80,
  });
  await save.click();
  await expect.poll(kept).toMatchObject({ currency: 'EUR', budgetLimitMinor: 12500 });
  await page.reload();
  await expect(euros).toHaveValue('125');
});

test('a saved currency keeps its newer unsaved threshold in that currency @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.goto('/' + gamma.slug + '/settings');
  await page.getByLabel('Event budget currency').selectOption('JPY');
  const amount = page.getByLabel('Second approval above (JPY)');
  await amount.fill('100');
  const reply = await holdMemberResponse(page, gamma.at + '/settings', 'PATCH');
  await button(page, 'Save changes').click();
  expect(await reply.held).toBe(200);
  await amount.fill('125');
  reply.release();
  await expect(button(page, 'Save changes')).not.toHaveAttribute('aria-busy', 'true');
  await expect(amount).toHaveValue('125');
  await reply.remove();
  const kept = async () =>
    chapterSettingsSchema.parse(await (await gamma.send('GET', gamma.at + '/settings')).json())
      .settings;
  expect(await kept()).toMatchObject({ currency: 'JPY', budgetLimitMinor: 100 });
  await button(page, 'Save changes').click();
  await expect.poll(kept).toMatchObject({ currency: 'JPY', budgetLimitMinor: 125 });
  // The same digits can denote a different amount in a new currency chosen during a save.
  const currency = page.getByLabel('Event budget currency');
  await currency.selectOption('EUR');
  await page.getByLabel('Second approval above (EUR)').fill('10');
  const second = await holdMemberResponse(page, gamma.at + '/settings', 'PATCH');
  await button(page, 'Save changes').click();
  expect(await second.held).toBe(200);
  await currency.selectOption('DKK');
  const dkk = page.getByLabel('Second approval above (DKK)');
  await dkk.fill('10');
  second.release();
  await expect(button(page, 'Save changes')).not.toHaveAttribute('aria-busy', 'true');
  await expect(dkk).toHaveValue('10');
  await second.remove();
  expect(await kept()).toMatchObject({ currency: 'EUR', budgetLimitMinor: 1000 });
  await button(page, 'Save changes').click();
  await expect.poll(kept).toMatchObject({ currency: 'DKK', budgetLimitMinor: 1000 });
});

test('a reversed draft schedule identifies the end field and long editable titles wrap @phone', async ({
  page,
}) => {
  await draft(page);
  await page.getByLabel('Description', { exact: true }).fill('Forum for volunteers');
  await page.getByLabel('Location', { exact: true }).fill('Town hall');
  await page.getByLabel('Who is it for?').fill('All members');
  await page.getByLabel('Capacity', { exact: true }).fill('6');
  await page.getByLabel(/Starts at/).fill('2028-04-15T14:00');
  const end = page.getByLabel(/Ends at/);
  await end.fill('2028-04-15T13:00');
  await button(page, 'Save draft').press('Enter');
  await expect(end).toBeFocused();
  await expect(end).toHaveAttribute('aria-invalid', 'true');
  await expect(end).toHaveAccessibleDescription(/after the start/i);
  await end.fill('2028-04-15T15:00');
  await expect(end).not.toHaveAttribute('aria-invalid', 'true');
  const title = page.getByLabel('Title', { exact: true });
  await title.fill('Workshop'.repeat(20));
  expect(
    await title.evaluate(
      (el) =>
        el instanceof HTMLTextAreaElement &&
        el.scrollWidth <= el.clientWidth &&
        el.scrollHeight <= el.clientHeight + 2,
    ),
  ).toBe(true);
  await button(page, 'Save draft').press('Enter');
  await expect(page.getByText('Draft saved.', { exact: true })).toBeFocused();
});

test('using the saved values releases the local conflict without another write @phone', async ({
  page,
}) => {
  const { gamma, api } = await draft(page);
  const location = page.getByLabel('Location', { exact: true });
  await location.fill('Local hall');
  const d = draftSchema.parse(await (await gamma.send('GET', api)).json());
  await gamma.send(
    'PUT',
    api,
    {
      expectedMember: d.memberId,
      base: d.version,
      publish: false,
      title: d.title,
      description: d.description,
      location: 'Kept hall',
      audience: d.audience,
      capacity: d.capacity,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
    },
    204,
  );
  await button(page, 'Save draft').click();
  await button(page, 'Use saved values').press('Enter');
  await expect(location).toHaveValue('Kept hall');
  await expect(button(page, 'Save draft')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: /saved values/i })).toBeVisible();
  await page.reload();
  await expect(location).toHaveValue('Kept hall');
  expect(draftSchema.parse(await (await gamma.send('GET', api)).json()).version).toBe(
    d.version + 1,
  );
});

test('publication identifies every error, keeps unrelated errors and focuses the first @phone', async ({
  page,
}) => {
  await draft(page);
  const title = page.getByLabel('Title', { exact: true });
  const description = page.getByLabel('Description', { exact: true });
  const location = page.getByLabel('Location', { exact: true });
  const audience = page.getByLabel('Who is it for?');
  const capacity = page.getByLabel('Capacity', { exact: true });
  const publish = button(page, 'Publish event');
  const start = page.getByLabel(/^Starts at/);
  const end = page.getByLabel(/^Ends at/);
  const startValue = await start.inputValue();
  const endValue = await end.inputValue();
  await start.fill('');
  await end.fill('');
  await title.fill('  ');
  await capacity.fill('100001');
  await publish.press('Enter');
  await expect(title).toBeFocused();
  for (const [control, explanation] of [
    [title, /title/i],
    [description, /description/i],
    [location, /location/i],
    [audience, /who|audience/i],
    [start, /start date and time/i],
    [end, /end date and time/i],
    [capacity, /whole.*1.*100,000/],
  ] as const) {
    await expect(control).toHaveAttribute('aria-invalid', 'true');
    await expect(control).toHaveAccessibleDescription(explanation);
  }
  await expectNoAccessibilityViolations(page);
  await start.fill(startValue);
  await end.fill(startValue);
  await expect(end).toHaveAccessibleDescription(/after the start/i);
  await end.fill(endValue);
  await expect(start).not.toHaveAttribute('aria-invalid', 'true');
  await expect(end).not.toHaveAttribute('aria-invalid', 'true');
  await title.fill('Volunteer night');
  await description.fill('An evening for new volunteers');
  await audience.fill('Volunteers');
  await capacity.fill('2.5');
  await expect(capacity).toHaveAccessibleDescription(/whole.*1.*100,000/);
  await capacity.fill('5');
  await publish.press('Enter');
  await expect(location).toBeFocused();
  await expect(location).toBeInViewport();
  await expect(location).toHaveAccessibleDescription(/location/i);
  await location.fill('Library hall');
  await capacity.fill('100001');
  await publish.press('Enter');
  await expect(capacity).toBeFocused();
  await expect(capacity).toHaveAccessibleDescription(/whole.*1.*100,000/);
  await capacity.fill('0');
  await expect(capacity).toHaveAttribute('aria-invalid', 'true');
  await button(page, 'Save draft').press('Enter');
  await expect(page.getByText('Draft saved.', { exact: true })).toBeFocused();
  await expect(location).toHaveValue('Library hall');
  await capacity.fill('100000');
  await publish.press('Enter');
  await expect(page.getByRole('link', { name: 'View published event' })).toBeVisible();
});

test('a returning settings form restores the same lead’s focused edit and covers it from a successor @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const url = '/' + gamma.slug + '/settings';
  const api = gamma.at + '/settings';
  await page.goto(url);
  const name = page.getByLabel('Chapter name', { exact: true });
  const currency = page.getByLabel('Event budget currency');
  const amount = page.getByLabel('Second approval above (EUR)');
  const save = button(page, 'Save changes');
  await name.fill('Private meeting plans');
  await currency.selectOption('EUR');
  await amount.fill('125');
  const covered = async () => {
    await expect(name).toHaveCount(0);
    await expect(amount).toHaveCount(0);
    await expect(save).toHaveCount(0);
  };
  await returnToMemberTab(page, {
    url: api,
    covered,
    afterRelease: async () => {
      await expect(amount).toBeFocused();
      await expect(amount).toHaveValue('125');
      await expect(name).toHaveValue('Private meeting plans');
    },
  });
  await returnToMemberTab(page, {
    url: api,
    covered,
    switchAccount: async () => {
      await gamma.signInAs('nora');
    },
  });
  await expect(page.getByText(/sign-in.*changed/i)).toBeVisible();
  await covered();
  await page.reload();
  await expect(name).toHaveValue('Gamma');
  await expect(currency).toHaveValue('DKK');
});

test('a crossed settings receipt stays with its original lead @phone', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const path = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const name = page.getByLabel('Chapter name', { exact: true });
  await expect(page.getByText(/How Gamma works/)).toBeVisible();
  await name.fill('Saved by Greta');
  await page.getByRole('radio', { name: 'Purple', exact: true }).check();
  const reply = await holdMemberResponse(page, path, 'PATCH');
  await button(page, 'Save changes').click();
  expect(await reply.held).toBe(200);
  await name.fill('Later local name');
  await returnToMemberTab(page, {
    url: path,
    covered: async () => {
      await expect(name).toHaveCount(0);
    },
    switchAccount: async () => {
      await gamma.signInAs('nora');
      await gamma.send('PATCH', path, { name: 'Successor chapter name', accent: 'blue' });
    },
    whileHeld: async () => {
      reply.release();
      await reply.delivered;
    },
  });
  await expect(page.getByText(/sign-in.*changed/i)).toBeVisible();
  await expect(page.getByText('Settings saved.', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/How (Gamma|Successor chapter name) works/)).toHaveCount(0);
  await expect(page.locator('[data-accent]').first()).toHaveAttribute('data-accent', 'green');
  await reply.remove();
  await page.reload();
  await expect(name).toHaveValue('Successor chapter name');
  await expect(page.getByText(/How Successor chapter name works/)).toBeVisible();
  await expect(page.locator('[data-accent]').first()).toHaveAttribute('data-accent', 'blue');
});

test('settings access lost by the same lead discards the form on return @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const greta = await editorId(gamma);
  await page.goto('/' + gamma.slug + '/settings');
  const name = page.getByLabel('Chapter name', { exact: true });
  await name.fill('Private local name');
  await returnToMemberTab(page, {
    url: gamma.at + '/settings',
    switchAccount: async () => {
      await gamma.signInAs('nora');
      await gamma.send('PATCH', gamma.at + '/people/' + greta, { role: 'member' });
      await gamma.signInAs('greta');
    },
    covered: async () => {
      await expect(name).toHaveCount(0);
      await expect(button(page, 'Save changes')).toHaveCount(0);
    },
  });
  await expect(page.getByRole('heading', { name: 'This page is for leads' })).toBeVisible();
  await expect(name).toHaveCount(0);
  await gamma.signInAs('nora');
  expect(
    chapterSettingsSchema.parse(await (await gamma.send('GET', gamma.at + '/settings')).json())
      .settings.name,
  ).toBe('Gamma');
});

test('an unavailable settings return keeps the original lead’s newer input until verification @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const api = gamma.at + '/settings';
  await page.goto('/' + gamma.slug + '/settings');
  const amount = page.getByLabel('Second approval above (DKK)');
  await amount.fill('40');
  const reply = await holdMemberResponse(page, api, 'PATCH', { refuseBeforeCommit: 503 });
  await button(page, 'Save changes').press('Enter');
  await reply.held;
  await amount.fill('66');
  try {
    await returnToMemberTab(page, {
      url: api,
      verificationStatus: 503,
      covered: async () => {
        await expect(amount).toHaveCount(0);
      },
      whileHeld: async () => {
        reply.release();
        await reply.delivered;
      },
    });
    await expect(page.getByText('The settings could not be loaded.')).toBeVisible();
    await expect(amount).toHaveCount(0);
    await button(page, 'Try again').press('Enter');
    await expect(amount).toHaveValue('66');
    await expect(amount).toBeFocused();
    await button(page, 'Save changes').press('Enter');
    await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible();
    expect(
      chapterSettingsSchema.parse(await (await gamma.send('GET', api)).json()).settings
        .budgetLimitMinor,
    ).toBe(6600);
  } finally {
    await reply.remove();
  }
});
