import { tasksSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, ownPage, welcomePlaybook } from './support/gamma';
import { misfits } from './support/measure';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1280, height: 720 };

const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const chosenIn = (select: Locator) => select.locator('option:checked');
const openTasks = (page: Page) => page.getByRole('list', { name: 'Open tasks' });
const rowOf = (list: Locator, task: string) =>
  list.getByRole('listitem').filter({ has: list.page().getByRole('link', { name: task }) });
/** The menu on the form for a new task that fills it with a template's words. */
const templates = (page: Page) => field(page, 'Start from a template');
const saveAsTemplate = (page: Page) => page.getByRole('button', { name: 'Save as template' });
const publish = (page: Page) => page.getByRole('button', { name: 'Publish task' });

/**
 * The templates every chapter starts with (story 3.8), by title, as the form offers them: the
 * common jobs of a chapter, each written as a clear task.
 */
const startingTemplates = [
  'Book a venue for an event',
  'Write the post for an event',
  'Thank a speaker',
];

/** Brings a thing into the window, as a person scrolling to it would, and names it for the film. */
async function seen(thing: Locator) {
  await thing.scrollIntoViewIfNeeded();
  return closeUp(thing);
}

/** Opens the form for a new task and waits until it can be written in. */
async function openNewTask(page: Page, slug: string) {
  await page.goto(`/${slug}/task/new`);
  await expect(field(page, 'Title')).toBeEditable();
}

test('AC1: I save a task as a template and create a task from a template', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const words = {
    title: 'Book the hall for the spring talk',
    why: 'Without a hall there is no talk, and the good halls go weeks ahead.',
    done: 'The hall is booked for the date, confirmed in writing, and the confirmation is in the shared folder.',
  };
  const { teams, playbooks } = await gamma.kept();
  const task = await gamma.task({
    ...words,
    size: 'large',
    teamId: teams[0]?.id ?? null,
    playbookId: playbooks[0]?.id ?? null,
    state: 'open',
  });
  const catering = {
    title: 'Order catering for an event',
    why: 'People stay and talk when there is something to eat.',
    done: 'Food and drink for the expected number are ordered and confirmed for the day.',
  };
  const kept = async () => (await gamma.kept()).templates.map(({ title: of }) => of);

  await test.step('Greta, a lead, opens a published task: she can keep its words as a template', async () => {
    await page.goto(`/${gamma.slug}/task/${task.id}`);
    await expect(title(page, words.title)).toBeVisible();
    const group = page.getByRole('group', { name: 'Keep as a template' });
    await group.scrollIntoViewIfNeeded();
    await expect(group).toContainText(
      'Keeps its title, why it matters, what done looks like, size, team and playbook',
    );
    // The group's sentence is wider than a close-up at 1280: its heading and its button are named.
    await expect(closeUp(group.getByRole('heading', { name: 'Keep as a template' }))).toBeVisible();
    await expect(closeUp(saveAsTemplate(page))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  // The toast leaves after four seconds: the page's clock stops for each step that shows one. It
  // is installed once: a second install in one test re-bases the clock, and the next pause can
  // then lie in its past.
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Save as template: the template is kept, with the task’s words and no more', async () => {
    await saveAsTemplate(page).click();
    await expect(closeUp(page.getByText('Saved as a template.'))).toBeVisible();
    // The button stays, with the keyboard on it: nothing on the page moved.
    await expect(saveAsTemplate(page)).toBeFocused();
    const [template] = (await gamma.kept()).templates.filter(({ title: of }) => of === words.title);
    expect(template).toMatchObject({ ...words, size: 'large', teamId: teams[0]?.id });
    expect(template).not.toHaveProperty('state');
    expect(template).not.toHaveProperty('due');
    expect(template).not.toHaveProperty('holder');
    await caption(
      page,
      'The template holds the words, size, team and playbook, and nothing of the task’s state',
    );
  });
  await page.clock.resume();
  await test.step('A new task offers it under Start from a template', async () => {
    await openNewTask(page, gamma.slug);
    await expect(templates(page).getByRole('option')).toHaveText([
      'No template',
      ...startingTemplates,
      words.title,
    ]);
    await expect(chosenIn(closeUp(templates(page)))).toHaveText('No template');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She chooses it: the title is filled in', async () => {
    await templates(page).selectOption({ label: words.title });
    await expect(closeUp(field(page, 'Title'))).toHaveValue(words.title);
  });
  await test.step('And why it matters', async () => {
    await expect(closeUp(field(page, 'Why it matters'))).toHaveValue(words.why);
  });
  await test.step('And what done looks like', async () => {
    await expect(closeUp(field(page, 'What done looks like'))).toHaveValue(words.done);
  });
  await test.step('With the team, the size and the playbook', async () => {
    await field(page, 'Team').scrollIntoViewIfNeeded();
    await expect(chosenIn(closeUp(field(page, 'Team')))).toHaveText('Events');
    await expect(chosenIn(closeUp(field(page, 'Size')))).toHaveText('Large · 50 XP');
    await expect(chosenIn(field(page, 'Playbook'))).toHaveText(welcomePlaybook);
    // The due date is the task's own, never the template's.
    await expect(field(page, 'Due date')).toHaveValue('');
  });
  await test.step('She names the new task and publishes it as any task: it is on the Board', async () => {
    await field(page, 'Title').fill('Book the hall for the summer talk');
    await publish(page).click();
    await expect(page).toHaveURL(`/${gamma.slug}/board`);
    await expect(
      await seen(rowOf(openTasks(page), 'Book the hall for the summer talk')),
    ).toContainText('Events');
  });
  await test.step('From the form too: what she types is kept as a template, and stays in the form', async () => {
    await openNewTask(page, gamma.slug);
    await field(page, 'Title').fill(catering.title);
    await field(page, 'Why it matters').fill(catering.why);
    await field(page, 'What done looks like').fill(catering.done);
    await saveAsTemplate(page).scrollIntoViewIfNeeded();
    await saveAsTemplate(page).click();
    await expect(page.getByText('Saved as a template.')).toBeVisible();
    await expect(page).toHaveURL(`/${gamma.slug}/task/new`);
    await expect(field(page, 'Title')).toHaveValue(catering.title);
    await templates(page).scrollIntoViewIfNeeded();
    await expect(templates(page).getByRole('option')).toHaveText([
      'No template',
      ...startingTemplates,
      words.title,
      catering.title,
    ]);
    await expect(chosenIn(closeUp(templates(page)))).toHaveText('No template');
    expect(await kept()).toContain(catering.title);
  });
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('A second template of the same name is refused', async () => {
    await saveAsTemplate(page).scrollIntoViewIfNeeded();
    await saveAsTemplate(page).click();
    await expect(closeUp(page.getByText('This template exists already.'))).toBeVisible();
    expect((await kept()).filter((of) => of === catering.title)).toHaveLength(1);
  });
  await page.clock.resume();
  await test.step('A template she chose can be deleted: the form asks first', async () => {
    await templates(page).scrollIntoViewIfNeeded();
    await templates(page).selectOption({ label: catering.title });
    await page.getByRole('button', { name: 'Delete this template' }).click();
    const sheet = page.getByRole('dialog', { name: 'Delete this template?' });
    await expect(
      closeUp(sheet.getByRole('heading', { name: 'Delete this template?' })),
    ).toBeVisible();
    await expect(closeUp(sheet.getByText('What it put in the form stays.'))).toBeVisible();
    // Cancel stands last and has the keyboard: a second tap on a phone changes nothing.
    await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Delete: the page says so', async () => {
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(closeUp(page.getByText('Template deleted.'))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('It is gone from the menu, and what it put in the form stays', async () => {
    await expect(templates(page).getByRole('option')).toHaveText([
      'No template',
      ...startingTemplates,
      words.title,
    ]);
    // The button that was pressed is gone with the choice: the keyboard is on the menu.
    await expect(templates(page)).toBeFocused();
    await expect(closeUp(field(page, 'Title'))).toHaveValue(catering.title);
    expect(await kept()).not.toContain(catering.title);
  });
  await test.step('Nora, a member, is offered neither: a template is for whoever may publish', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/task/${task.id}`);
    await expect(title(page, words.title)).toBeVisible();
    await expect(saveAsTemplate(page)).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Keep as a template' })).toHaveCount(0);
    await openNewTask(page, gamma.slug);
    await expect(title(page, 'Suggest a task')).toBeVisible();
    await expect(templates(page)).toHaveCount(0);
    await expect(saveAsTemplate(page)).toHaveCount(0);
    await expect(closeUp(title(page, 'Suggest a task'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Asked without the page, the server refuses her the same: 403, and nothing changes', async () => {
    expect((await gamma.kept()).templates).toEqual([]);
    const saved = await page.request.post(`${gamma.at}/templates`, {
      headers: ownPage(),
      data: { ...words, size: 'small', teamId: null, playbookId: null },
    });
    expect(saved.status()).toBe(403);
    const [one] = tasksSchema.parse(
      await (await page.request.get(`${gamma.at}/tasks`)).json(),
    ).templates;
    expect(one).toBeUndefined();
    await gamma.signInAs('greta');
    const [first] = (await gamma.kept()).templates;
    await gamma.signInAs('nora');
    const deleted = await page.request.delete(`${gamma.at}/templates/${first?.id ?? ''}`, {
      headers: ownPage(),
    });
    expect(deleted.status()).toBe(403);
    await gamma.signInAs('greta');
    expect(await kept()).toEqual([...startingTemplates, words.title]);
    await caption(page, 'Asked as a member: the server answers 403, and keeps every template');
  });
  await test.step('On a computer and the narrowest phone the form reads the same, and nothing sticks out', async () => {
    for (const size of [desktop, onPhone, narrowest]) {
      await page.setViewportSize(size);
      await openNewTask(page, gamma.slug);
      await templates(page).selectOption({ label: words.title });
      await expect(field(page, 'Title')).toHaveValue(words.title);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280, 390 and 320 wide the form reads the same', 'bottom');
  });
});

test('AC2: a new chapter starts with templates for common jobs: booking a venue, writing an event post and thanking a speaker', async ({
  page,
  as,
}) => {
  const gamma = await gammaWith(page);
  const thanks = {
    why: 'A speaker who is thanked comes back, and tells others to come.',
    done: 'The speaker has had a note of thanks by name within three days, saying what the chapter took from the talk.',
  };

  /**
   * A closed menu draws none of its entries, and the browser's own menu cannot be filmed open: so
   * each starting template is chosen in turn, and the step shows its title filled into the form,
   * with the chapter named in the caption. The menu's three entries are asserted in the page too.
   */
  const offersTheThree = async (chapter: string, slug: string) => {
    await openNewTask(page, slug);
    await expect(templates(page).getByRole('option')).toHaveText([
      'No template',
      ...startingTemplates,
    ]);
    for (const template of startingTemplates.slice(0, 2)) {
      await test.step(`In ${chapter}, ${template} fills the title`, async () => {
        await templates(page).selectOption({ label: template });
        await expect(closeUp(field(page, 'Title'))).toHaveValue(template);
      });
    }
  };

  await test.step('Gamma is new: its form for a new task offers three templates', async () => {
    await offersTheThree('Gamma', gamma.slug);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Each is written as a clear task: why it matters, what done looks like, a size', async () => {
    const { templates: kept } = await gamma.kept();
    expect(kept.map(({ title: of }) => of)).toEqual(startingTemplates);
    for (const template of kept) {
      expect(template.why.length, template.title).toBeGreaterThan(20);
      expect(template.done.length, template.title).toBeGreaterThan(20);
      expect(['small', 'medium', 'large']).toContain(template.size);
    }
    await caption(page, 'Each template says why it matters and what done looks like, with a size');
  });
  await test.step('In Gamma, Thank a speaker fills the title', async () => {
    await templates(page).selectOption({ label: 'Thank a speaker' });
    await expect(closeUp(field(page, 'Title'))).toHaveValue('Thank a speaker');
  });
  await test.step('Why it matters', async () => {
    await expect(closeUp(field(page, 'Why it matters'))).toHaveValue(thanks.why);
  });
  await test.step('What done looks like', async () => {
    await expect(closeUp(field(page, 'What done looks like'))).toHaveValue(thanks.done);
  });
  await test.step('And a size', async () => {
    await field(page, 'Size').scrollIntoViewIfNeeded();
    await expect(chosenIn(closeUp(field(page, 'Size')))).toHaveText('Small · 10 XP');
  });
  await test.step('She publishes it as any task: it is on the Board, with the template’s words', async () => {
    // On a phone-sized window, where the task's reading column fits a close-up whole.
    await page.setViewportSize(onPhone);
    await publish(page).click();
    await expect(page).toHaveURL(`/${gamma.slug}/board`);
    await rowOf(openTasks(page), 'Thank a speaker').getByRole('link').click();
    await expect(title(page, 'Thank a speaker')).toBeVisible();
    await expect(closeUp(page.getByRole('region', { name: 'What done looks like' }))).toContainText(
      thanks.done,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The demo chapter Alpha has the same three, as every chapter does', async () => {
    await as('alpha.lead');
    await offersTheThree('Alpha', 'alpha');
  });
  await test.step('In Alpha, Thank a speaker fills the title', async () => {
    await templates(page).selectOption({ label: 'Thank a speaker' });
    await expect(closeUp(field(page, 'Title'))).toHaveValue('Thank a speaker');
  });
  await test.step('On a computer and the narrowest phone the templates read the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openNewTask(page, 'alpha');
      await templates(page).selectOption({ label: 'Book a venue for an event' });
      await expect(field(page, 'Title')).toHaveValue('Book a venue for an event');
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the templates read the same', 'bottom');
  });
});

test('A deletion the server refuses by role shows the page for a role, as a save does', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await openNewTask(page, gamma.slug);
  await templates(page).selectOption({ label: 'Thank a speaker' });
  // Her role changed meanwhile, the server says: 403 on the delete.
  await page.route(`**${gamma.at}/templates/*`, (route) => route.fulfill({ status: 403 }));
  await page.getByRole('button', { name: 'Delete this template' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

  await expect(page.getByRole('heading', { level: 1, name: /^This page is for/ })).toBeVisible();
  await expect(page.getByText('That did not work. Try again.')).toHaveCount(0);
  await expectNoAccessibilityViolations(page);
});

test('The components page shows the sheet that asks before something goes: the answer, then Cancel with the keyboard', async ({
  page,
}) => {
  await page.goto('/components');
  await page.getByRole('button', { name: 'Open the ask sheet' }).click();
  const sheet = page.getByRole('dialog', { name: 'Delete this thing?' });

  await expect(sheet.getByRole('heading', { name: 'Delete this thing?' })).toBeVisible();
  await expect(sheet.getByText('It cannot be brought back.')).toBeVisible();
  await expect(sheet.getByRole('button')).toHaveText(['Delete', 'Cancel']);
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expectNoAccessibilityViolations(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});
