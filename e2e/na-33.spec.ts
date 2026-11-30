import { activitySchema, dayOf, timeOfDay } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, names, ownPage, startingTasks } from './support/gamma';
import { misfits } from './support/measure';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1280, height: 720 };
const [, meetup = ''] = startingTasks;
const links = ['https://example.com/meetup-plan'];
const changes = 'Add the photos from the evening, and say how many came.';
const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
/** The activity under a task: its comments and what happened to it, oldest first. */
const activity = (page: Page) => page.getByRole('list', { name: 'Activity' });
const rows = (page: Page) => activity(page).getByRole('listitem');
/** The row of the activity that holds these words. */
const rowWith = (page: Page, words: string) => rows(page).filter({ hasText: words });
const commentField = (page: Page) => page.getByLabel('Add a comment', { exact: true });
const addComment = (page: Page) => page.getByRole('button', { name: 'Add comment' });
/** The people the chooser offers for a mention, each a button. */
const chooser = (page: Page) => page.getByRole('group', { name: 'Mention' });
/** The rows of what the member was told, on Home. */
const notifications = (page: Page) =>
  page.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
/** The time under a row of the activity, as the reader's own clock has it. */
const timeOf = (row: Locator) => row.locator('time');
/** A moment as the activity writes it under a row, in one time zone: "Tue 1 Dec, 09:00". */
const when = (at: string, zone: string) =>
  `${dayOf(new Date(at), zone)}, ${timeOfDay(new Date(at), zone)}`;

type Gamma = Awaited<ReturnType<typeof gammaWith>>;

/** The id of one of Gamma's tasks, by its title, as whoever is signed in is told it. */
async function idOf(gamma: Gamma, named: string) {
  const task = (await gamma.kept()).tasks.find(({ title: one }) => one === named);
  if (!task) throw new Error(`Gamma has no task “${named}”.`);
  return task.id;
}

/** Opens one task's page and waits until it is read. */
async function openTask(page: Page, slug: string, id: string, named: string) {
  await page.goto(`/${slug}/task/${id}`);
  await expect(title(page, named)).toBeVisible();
}

/** Opens Home in a phone-sized window and waits until the member's cards are there. */
async function openHome(page: Page, slug: string) {
  await page.setViewportSize(onPhone);
  await page.goto(`/${slug}/home`);
  await expect(page.getByRole('heading', { level: 2, name: 'Feed' })).toBeVisible();
}

/** Comments on a task without the page, as whoever is signed in; answers the comment as kept. */
async function commented(gamma: Gamma, id: string, body: string) {
  const sent = await gamma.send('POST', `${gamma.at}/tasks/${id}/comments`, { body }, 201);
  return activitySchema.shape.activity.element.parse(await sent.json());
}

/** The activity of a task, as whoever is signed in is told it. */
const activityOf = async (gamma: Gamma, id: string) =>
  activitySchema.parse(await (await gamma.send('GET', `${gamma.at}/tasks/${id}/activity`)).json())
    .activity;

/** The comments among a task's activity, in the order told. */
const commentsOf = async (gamma: Gamma, id: string) =>
  (await activityOf(gamma, id)).flatMap((entry) => (entry.kind === 'comment' ? [entry] : []));

/** The id of one of Gamma's people, by name, as whoever is signed in is told them. */
async function memberIdOf(gamma: Gamma, name: string) {
  const people = (await (await gamma.send('GET', `${gamma.at}/people`)).json()) as {
    people: { id: string; name: string }[];
  };
  const found = people.people.find((one) => one.name === name);
  if (!found) throw new Error(`Gamma has nobody named “${name}”.`);
  return found.id;
}

/** Brings a thing into the window, as a person scrolling to it would, and names it for the film. */
async function seen(thing: Locator) {
  await thing.scrollIntoViewIfNeeded();
  return closeUp(thing);
}

test('AC1: I can comment on a task and mention someone with @; they are notified', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const plan = await idOf(gamma, meetup);
  const greta = await memberIdOf(gamma, names.greta);
  await gamma.signInAs('nora');
  const said = `Thanks @${names.greta} can you book the hall?`;

  await test.step('Nora opens the task: under its activity, a field for a comment', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, plan, meetup);
    await expect(await seen(commentField(page))).toBeEditable();
    await expect(addComment(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She types @ and the first letters of a name: the chapter’s people who match are offered', async () => {
    await commentField(page).fill('Thanks @Gre');
    await expect(await seen(chooser(page))).toContainText(names.greta);
    await expect(chooser(page).getByRole('button')).toHaveText([`Mention ${names.greta}`]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She chooses Greta: the mention stands in her words as the name', async () => {
    await chooser(page)
      .getByRole('button', { name: `Mention ${names.greta}` })
      .click();
    await expect(closeUp(commentField(page))).toHaveValue(`Thanks @${names.greta} `);
    await expect(commentField(page)).toBeFocused();
    await expect(chooser(page)).toHaveCount(0);
  });
  // The toast leaves after four seconds: the page's clock stops for the step that shows it.
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('She finishes the sentence and adds the comment: the page says so', async () => {
    await commentField(page).fill(said);
    await addComment(page).click();
    await expect(closeUp(page.getByText('Comment added.'))).toBeVisible();
    await expect(commentField(page)).toHaveValue('');
  });
  await page.clock.resume();
  await test.step('Her comment stands in the activity, under her name, with the mention shown as Greta’s name', async () => {
    const row = rowWith(page, said);
    await expect(await seen(row)).toContainText(names.nora);
    await expect(row.getByRole('paragraph').filter({ hasText: said })).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The chapter’s store keeps the mention as Greta’s id, never as her name alone', async () => {
    const [comment] = await commentsOf(gamma, plan);
    expect(comment?.body).toBe(`Thanks @[${greta}] can you book the hall?`);
    expect(comment?.mentions).toEqual([{ id: greta, name: names.greta }]);
    await caption(
      page,
      'Kept in the chapter’s store: the mention as Greta’s id, shown as her name',
    );
  });
  await test.step('Greta is told on Home that Nora mentioned her', async () => {
    await gamma.signInAs('greta');
    await openHome(page, gamma.slug);
    const told = notifications(page).filter({ hasText: 'mentioned' });
    await expect(await seen(told)).toContainText(
      `${names.nora} mentioned you in a comment on “${meetup}”.`,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Nora, who wrote it, and Carl, who was not mentioned, are told nothing', async () => {
    for (const who of ['nora', 'carl'] as const) {
      await gamma.signInAs(who);
      const told = (await (await gamma.send('GET', `${gamma.at}/notifications`)).json()) as {
        notifications: { kind: string }[];
      };
      expect(
        told.notifications.filter(({ kind }) => kind === 'mentioned'),
        who,
      ).toEqual([]);
    }
    await caption(
      page,
      'Asked without the page: Nora and Carl have no mention among what they were told',
    );
  });
  await test.step('On a computer and the narrowest phone the comment reads the same, and nothing sticks out', async () => {
    await gamma.signInAs('nora');
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, plan, meetup);
      await expect(rowWith(page, said)).toContainText(names.nora);
      await expect(commentField(page)).toBeEditable();
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the comment reads the same', 'bottom');
  });
});

test('AC2: I can edit or delete my own comment, and an edited comment is marked', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const plan = await idOf(gamma, meetup);
  const first = 'I can book the hall on Thursday.';
  const corrected = 'I can book the hall on Friday.';
  const gretas = 'Thursday is fine, the earlier the better.';
  const oneMore = 'One more thought: ask the caretaker about the keys.';
  await gamma.signInAs('nora');
  const noras = await commented(gamma, plan, first);
  await gamma.signInAs('greta');
  const hers = await commented(gamma, plan, gretas);
  await gamma.signInAs('nora');
  const edit = (row: Locator) => row.getByRole('button', { name: 'Edit' });
  const remove = (row: Locator) => row.getByRole('button', { name: 'Delete' });
  const edited = (row: Locator) => timeOf(row).locator('..');

  await test.step('Nora opens the task: her own comment has Edit and Delete, Greta’s has neither', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, plan, meetup);
    await expect(await seen(rowWith(page, first))).toContainText(names.nora);
    await expect(edit(rowWith(page, first))).toBeVisible();
    await expect(remove(rowWith(page, first))).toBeVisible();
    await expect(edit(rowWith(page, gretas))).toHaveCount(0);
    await expect(remove(rowWith(page, gretas))).toHaveCount(0);
    await expect(edited(rowWith(page, first))).not.toContainText('Edited');
    await expectNoAccessibilityViolations(page);
  });
  const editField = (page: Page) => page.getByLabel('Edit your comment', { exact: true });
  await test.step('Edit: her words are in a field, to change', async () => {
    await edit(rowWith(page, first)).click();
    await expect(await seen(editField(page))).toHaveValue(first);
    await expect(editField(page)).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Emptied and saved, the edit’s own field says so, and not the field for a new comment', async () => {
    await editField(page).fill('');
    await page.getByRole('button', { name: 'Save' }).click();
    const row = rowWith(page, 'Write a comment.');
    await expect(await seen(row.getByRole('alert'))).toHaveText('Write a comment.');
    await expect(editField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(commentField(page)).not.toHaveAttribute('aria-invalid');
  });
  await test.step('What she types into the edit survives a reload', async () => {
    await editField(page).fill(corrected);
    await page.reload();
    await expect(title(page, meetup)).toBeVisible();
    await expect(await seen(editField(page))).toHaveValue(corrected);
  });
  await test.step('Cancel: the words stand as they were, and the keyboard is on Edit', async () => {
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(await seen(rowWith(page, first))).toContainText(first);
    await expect(editField(page)).toHaveCount(0);
    await expect(edit(rowWith(page, first))).toBeFocused();
  });
  await test.step('Edit again, and correct the day', async () => {
    await edit(rowWith(page, first)).click();
    await editField(page).fill(corrected);
    await expect(closeUp(editField(page))).toHaveValue(corrected);
  });
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Save: the page says so', async () => {
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(closeUp(page.getByText('Comment saved.'))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('The comment reads as corrected, and is marked as edited', async () => {
    const row = rowWith(page, corrected);
    await expect(await seen(row)).toContainText(corrected);
    await expect(edited(row)).toContainText('Edited');
    await expect(rowWith(page, first)).toHaveCount(0);
    // The keyboard is on the row's Edit, where Save stood.
    await expect(edit(row)).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Asked without the page, the server refuses Nora and Carl Greta’s comment, and Greta, a lead, editing Nora’s', async () => {
    const at = (comment: string) => `${gamma.at}/tasks/${plan}/comments/${comment}`;
    await gamma.send('PUT', at(hers.id), { body: 'Changed by somebody else.' }, 403);
    await gamma.send('DELETE', at(hers.id), undefined, 403);
    await gamma.signInAs('carl');
    await gamma.send('PUT', at(hers.id), { body: 'Changed by a coordinator.' }, 403);
    await gamma.send('DELETE', at(hers.id), undefined, 403);
    await gamma.signInAs('greta');
    await gamma.send('PUT', at(noras.id), { body: 'Changed by a lead.' }, 403);
    await gamma.signInAs('nora');
    expect((await commentsOf(gamma, plan)).map(({ body }) => body)).toEqual([corrected, gretas]);
    await caption(page, 'Asked without the page: the server answers 403 to anybody but the author');
  });
  await test.step('Delete: the page asks first', async () => {
    await remove(rowWith(page, corrected)).click();
    const sheet = page.getByRole('dialog', { name: 'Delete this comment?' });
    await expect(closeUp(sheet.getByRole('heading'))).toHaveText('Delete this comment?');
    await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  });
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Delete, for good: the page says so', async () => {
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(closeUp(page.getByText('Comment deleted.'))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('Her comment is gone and Greta’s stays', async () => {
    await expect(rowWith(page, corrected)).toHaveCount(0);
    await expect(await seen(rowWith(page, gretas))).toContainText(names.greta);
    expect((await commentsOf(gamma, plan)).map(({ body }) => body)).toEqual([gretas]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Greta, a lead, opens the task on a computer: Nora’s new comment has Delete and no Edit, her own both', async () => {
    await commented(gamma, plan, oneMore);
    await gamma.signInAs('greta');
    await page.setViewportSize(desktop);
    await openTask(page, gamma.slug, plan, meetup);
    await expect(rowWith(page, oneMore)).toContainText(names.nora);
    // The row is as wide as the reading column at 1280: the button is what the film moves in on.
    await expect(await seen(remove(rowWith(page, oneMore)))).toBeVisible();
    await expect(edit(rowWith(page, oneMore))).toHaveCount(0);
    await expect(edit(rowWith(page, gretas))).toBeVisible();
    await expect(remove(rowWith(page, gretas))).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She deletes it: the page asks first, where nothing of the page lies under the sheet', async () => {
    // On a phone the bar lies under a sheet that rises from the bottom, which keeps axe from
    // working out the contrast of its last button (carried since Epic 2); so the sheet is checked here.
    await remove(rowWith(page, oneMore)).click();
    const sheet = page.getByRole('dialog', { name: 'Delete this comment?' });
    await expect(closeUp(sheet.getByRole('heading'))).toHaveText('Delete this comment?');
    await expectNoAccessibilityViolations(page);
  });
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Deleted by a lead: the page says so, and Nora’s comment is gone', async () => {
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(closeUp(page.getByText('Comment deleted.'))).toBeVisible();
    await expect(rowWith(page, oneMore)).toHaveCount(0);
    expect((await commentsOf(gamma, plan)).map(({ body }) => body)).toEqual([gretas]);
  });
  await page.clock.resume();
  await test.step('The chapter’s history lists it, with whose comment it was and on which task', async () => {
    await page.goto(`/${gamma.slug}/settings`);
    const entries = page.getByRole('list', { name: 'History' }).getByRole('listitem');
    await expect(await seen(entries.first())).toContainText(
      `${names.greta} deleted a comment by ${names.nora} on “${meetup}”.`,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On the narrowest phone the activity reads the same, and nothing sticks out', async () => {
    await page.setViewportSize(narrowest);
    await openTask(page, gamma.slug, plan, meetup);
    await expect(edit(rowWith(page, gretas))).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
    await caption(page, 'At 320 wide the activity reads the same', 'bottom');
  });
});

test('AC3: comments are in order with times shown in my time zone', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const plan = await idOf(gamma, meetup);
  const [honolulu, tokyo] = ['Pacific/Honolulu', 'Asia/Tokyo'];
  const profile = (name: string, timeZone: string) => ({
    ...{ name, line: '', work: '', skills: [], wants: [], showEmail: false },
    timeZone,
  });
  // Nora reads her times on Honolulu's clock, Greta on Tokyo's: nineteen hours apart.
  await gamma.signInAs('nora');
  await gamma.send('PUT', `${gamma.at}/me`, profile(names.nora, honolulu));
  await gamma.send('POST', `${gamma.at}/tasks/${plan}/claim`);
  await gamma.send('POST', `${gamma.at}/tasks/${plan}/submit`, { note: 'Booked.', links });
  await gamma.signInAs('greta');
  await gamma.send('PUT', `${gamma.at}/me`, profile(names.greta, tokyo));
  await gamma.send('POST', `${gamma.at}/tasks/${plan}/send-back`, { comment: changes });
  const said = ['Which photos do you mean?', 'The ones from the hall.', 'Found them, adding now.'];
  await gamma.signInAs('nora');
  await commented(gamma, plan, said[0] ?? '');
  const noras = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL ?? '',
    storageState: { cookies: await page.context().cookies(), origins: [] },
    extraHTTPHeaders: ownPage(),
  });
  await gamma.signInAs('greta');
  await commented(gamma, plan, said[1] ?? '');
  await gamma.signInAs('nora');
  const third = await commented(gamma, plan, said[2] ?? '');
  // What happened, then what was said: a claim, a hand-in, the send-back with its comment, the comments.
  const inOrder = [
    `${names.nora} claimed this task.`,
    `${names.nora} sent it for review.`,
    `${names.greta} asked for changes.`,
    ...said,
  ];
  const later = 'Done: the photos are in.';

  await test.step('Nora opens the task: the activity in the order it happened, the send-back with its comment before the comments', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, plan, meetup);
    await expect(rows(page)).toHaveCount(inOrder.length);
    for (const [at, words] of inOrder.entries()) {
      await expect(rows(page).nth(at)).toContainText(words);
    }
    await expect(await seen(rowWith(page, changes))).toContainText(
      `${names.greta} asked for changes.`,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The three comments, oldest first', async () => {
    await expect(await seen(rowWith(page, said[0] ?? ''))).toContainText(names.nora);
    await expect(rowWith(page, said[1] ?? '')).toContainText(names.greta);
    await expect(rowWith(page, said[2] ?? '')).toContainText(names.nora);
  });
  await test.step('The time under each is on Nora’s own clock, Honolulu’s', async () => {
    const row = rowWith(page, said[2] ?? '');
    await expect(await seen(timeOf(row))).toHaveText(when(third.at, honolulu));
    await caption(page, `Nora, on Honolulu’s clock: ${when(third.at, honolulu)}`, 'bottom');
  });
  await test.step('Greta opens the same task: the same order, the times on Tokyo’s clock', async () => {
    await gamma.signInAs('greta');
    await openTask(page, gamma.slug, plan, meetup);
    for (const [at, words] of inOrder.entries()) {
      await expect(rows(page).nth(at)).toContainText(words);
    }
    const row = rowWith(page, said[2] ?? '');
    await expect(await seen(timeOf(row))).toHaveText(when(third.at, tokyo));
    expect(when(third.at, tokyo)).not.toBe(when(third.at, honolulu));
    await expectNoAccessibilityViolations(page);
    await caption(page, `Greta, on Tokyo’s clock: ${when(third.at, tokyo)}`, 'bottom');
  });
  await test.step('Nora comments from her own computer: Greta’s page shows it at the end, with nothing reloaded', async () => {
    const sent = await noras.post(`${gamma.at}/tasks/${plan}/comments`, { data: { body: later } });
    expect(sent.status()).toBe(201);
    await expect(rows(page)).toHaveCount(inOrder.length + 1);
    await expect(await seen(rows(page).last())).toContainText(later);
    await expect(rows(page).last()).toContainText(names.nora);
  });
  await test.step('On a computer and the narrowest phone the order reads the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, plan, meetup);
      for (const [at, words] of [...inOrder, later].entries()) {
        await expect(rows(page).nth(at)).toContainText(words);
      }
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the order reads the same', 'bottom');
  });
});
