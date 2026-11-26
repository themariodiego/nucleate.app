import { randomBytes } from 'node:crypto';
import {
  dateIn,
  dayOfDate,
  outboxSchema,
  taskSchema,
  tasksSchema,
  timeZoneLabel,
  type NewTask,
  type Role,
} from '@nucleate/shared';
import { expect, type Cookie, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

// Each test writes tasks in a chapter of its own, started as `pnpm chapter:create` starts one: a
// reset of the demo data, which another spec asks for while this one runs, takes Alpha's tasks
// back to the three every chapter starts with. Its people join by their own invitation, read from
// the local app's outbox, and say their name as their first screen would.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
const ownPage = () => ({ Origin: test.info().project.use.baseURL ?? '' });
const names = { greta: 'Greta Example', carl: 'Carl Example', nora: 'Nora Example' };
type Who = keyof typeof names;
const noProfile = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };
const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const copenhagen = 'Europe/Copenhagen';
/** A day some weeks from now, as a date is kept, and as a person reads it on Copenhagen's clock. */
const due = dateIn(new Date(Date.now() + 30 * 86_400_000), copenhagen);
const dueWords = `Due ${dayOfDate(due, copenhagen)}`;
const welcomePlaybook = 'Welcome to your chapter workspace';
const startingTasks = [
  'Write a welcome post for new members',
  'Plan the first chapter meetup',
  'List three partners to contact',
];

/** A task as a test writes it without the page: what is not said is left empty. */
const written = (task: Partial<NewTask> & Pick<NewTask, 'title' | 'state'>): NewTask => ({
  why: '',
  done: '',
  teamId: null,
  size: 'medium',
  due: null,
  playbookId: null,
  ...task,
});

/**
 * Starts Gamma, on Copenhagen's clock, with Greta, its lead, and whoever else is named, each in
 * their role, and a team, Events. The page is signed in as Greta; `signInAs` puts it in the shoes
 * of any of them.
 */
async function gammaWith(page: Page, others: Partial<Record<Who, Role>> = {}) {
  const mark = randomBytes(3).toString('hex');
  const slug = `gamma-${mark}`;
  const at = `/api/c/${slug}`;
  const email = (who: string) => `${who}.${mark}@nucleate.test`;
  const send = async (method: string, path: string, data?: unknown, status = 200) => {
    const sent = await page.request.fetch(path, { method, headers: ownPage(), data });
    expect(sent.status(), `${method} ${path}`).toBe(status);
    return sent;
  };
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: 'Gamma', slug, lead: email('greta') },
  });
  expect(started.status()).toBe(201);
  const signedIn = new Map<string, Cookie[]>();
  const join = async (who: Who) => {
    await page.context().clearCookies();
    const outbox = await page.request.get(`/api/demo/outbox?to=${email(who)}`, {
      headers: bearer(SEED_TOKEN),
    });
    const token = outboxSchema.parse(await outbox.json())[0]?.link.split('#')[1];
    await send('POST', '/api/invitation', { token });
    await send('PUT', `${at}/me`, { ...noProfile, name: names[who] });
    signedIn.set(who, await page.context().cookies());
  };
  const signInAs = async (who: Who) => {
    await page.context().clearCookies();
    await page.context().addCookies(signedIn.get(who) ?? []);
  };
  await join('greta');
  const people = Object.entries(others).map(([who, role]) => ({ email: email(who), role }));
  if (people.length > 0) await send('POST', `${at}/invitations`, { people }, 201);
  for (const who of Object.keys(others) as Who[]) await join(who);
  await signInAs('greta');
  await send('PATCH', `${at}/settings`, { timeZone: copenhagen });
  await send('POST', `${at}/teams`, { name: 'Events', purpose: 'Plans the chapter’s meetups.' });
  const kept = async () => tasksSchema.parse(await (await send('GET', `${at}/tasks`)).json());
  return {
    slug,
    at,
    signInAs,
    send,
    /** The chapter's tasks, as whoever is signed in is told them. */
    kept,
    /** Writes a task as whoever is signed in, as their page would, and answers it. */
    task: async (task: Parameters<typeof written>[0]) =>
      taskSchema.parse(await (await send('POST', `${at}/tasks`, written(task), 201)).json()),
  };
}

const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
const openCount = (page: Page) => page.getByRole('heading', { level: 2, name: /^Open/ });
const openTasks = (page: Page) => page.getByRole('list', { name: 'Open tasks' });
const offBoard = (page: Page, name = 'Drafts and suggestions') => page.getByRole('list', { name });
const rowOf = (list: ReturnType<typeof openTasks>, task: string) =>
  list.getByRole('listitem').filter({ has: list.page().getByRole('link', { name: task }) });
const publish = (page: Page) => page.getByRole('button', { name: 'Publish task' });
const saveDraft = (page: Page) => page.getByRole('button', { name: 'Save draft' });
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const chosenIn = (select: ReturnType<typeof field>) => select.locator('option:checked');

/** Brings a row into the window, as a person scrolling to it would, and names it for the film. */
async function seen(row: Locator) {
  await row.scrollIntoViewIfNeeded();
  return closeUp(row);
}

/** Opens Gamma's Board and waits until it has the chapter's tasks. */
async function openBoard(page: Page, slug: string) {
  await page.goto(`/${slug}/board`);
  await expect(openTasks(page)).toBeVisible();
}

/** Opens the form for a new task and waits until it can be written in. */
async function openNewTask(page: Page, slug: string) {
  await page.goto(`/${slug}/task/new`);
  await expect(field(page, 'Title')).toBeVisible();
}

test('AC1: I create a task with a title, why it matters, what done looks like, a team, a size and a due date', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const task = 'Book a room for the spring meetup';
  const why = 'Without a room there is no meetup, and good rooms go early.';
  const done =
    'A room for 40 people is booked for 12 March, and its confirmation is in the folder.';
  const row = () => rowOf(openTasks(page), task);

  await test.step('Greta, a lead of Gamma, opens Board', async () => {
    await openBoard(page, gamma.slug);
    await expect(title(page, 'Board')).toBeVisible();
    await expect(openTasks(page).getByRole('link')).toHaveText(startingTasks);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('New task: a form for what a clear task says', async () => {
    await page.getByRole('button', { name: 'New task' }).click();
    await expect(page).toHaveURL(`/${gamma.slug}/task/new`);
    await expect(title(page, 'New task')).toBeVisible();
    await expect(field(page, 'Title')).toBeEditable();
    // A hint says what its label does not: a menu whose label says it all has none.
    for (const menu of ['Team', 'Playbook']) {
      await expect(field(page, menu)).toHaveAccessibleDescription('');
    }
    // A task is a part of Board: the rail still says where she is.
    await expect(
      page.getByRole('navigation', { name: 'Places' }).getByRole('link', { name: 'Board' }),
    ).toHaveAttribute('aria-current', 'true');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('A title', async () => {
    await field(page, 'Title').fill(task);
    await expect(closeUp(field(page, 'Title'))).toHaveValue(task);
  });
  await test.step('Why it matters', async () => {
    await field(page, 'Why it matters').fill(why);
    await expect(closeUp(field(page, 'Why it matters'))).toHaveValue(why);
  });
  await test.step('What done looks like', async () => {
    await field(page, 'What done looks like').fill(done);
    await expect(closeUp(field(page, 'What done looks like'))).toHaveValue(done);
  });
  await test.step('A team, and a size, each size with its XP', async () => {
    await field(page, 'Team').selectOption({ label: 'Events' });
    await expect(field(page, 'Size').getByRole('option')).toHaveText([
      'Small · 10 XP',
      'Medium · 25 XP',
      'Large · 50 XP',
    ]);
    await field(page, 'Size').selectOption({ label: 'Large · 50 XP' });
    await expect(chosenIn(closeUp(field(page, 'Team')))).toHaveText('Events');
    await expect(chosenIn(closeUp(field(page, 'Size')))).toHaveText('Large · 50 XP');
  });
  await test.step('A due date, a day on the chapter’s clock', async () => {
    await field(page, 'Due date').fill(due);
    await expect(closeUp(field(page, 'Due date'))).toHaveValue(due);
    await expect(
      closeUp(page.getByText(`By the chapter’s clock: ${timeZoneLabel(copenhagen)}.`)),
    ).toBeVisible();
  });
  await test.step('Publish task: it is on the Board', async () => {
    await publish(page).click();
    await expect(page).toHaveURL(`/${gamma.slug}/board`);
    await expect(page.getByText('Task published.')).toBeVisible();
    await expect(await seen(row())).toContainText('Events');
    await expect(row()).toContainText('Large');
    await expect(row()).toContainText(dueWords);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Its own page says why it matters', async () => {
    await row().getByRole('link', { name: task }).click();
    await expect(title(page, task)).toBeVisible();
    await expect(closeUp(page.getByRole('region', { name: 'Why it matters' }))).toContainText(why);
  });
  await test.step('And what done looks like, set apart', async () => {
    await expect(closeUp(page.getByRole('region', { name: 'What done looks like' }))).toContainText(
      done,
    );
  });
  await test.step('With its team, its size and XP, and its due date', async () => {
    const facts = page.getByRole('group', { name: 'About this task' });
    await expect(closeUp(facts)).toContainText('Events');
    await expect(facts).toContainText('Large · 50 XP');
    await expect(facts).toContainText(dueWords);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Nora, a member, finds it and reads the same', async () => {
    await gamma.signInAs('nora');
    await openBoard(page, gamma.slug);
    await row().getByRole('link', { name: task }).click();
    await expect(closeUp(page.getByRole('region', { name: 'What done looks like' }))).toContainText(
      done,
    );
  });
});

test('AC2: I cannot publish a task that has no description of what done looks like', async ({
  page,
}) => {
  // Since answer A32 the same holds of why it matters: a published task says both.
  const gamma = await gammaWith(page);
  const task = 'Thank the speakers of the autumn talks';
  const [why, done] = [field(page, 'Why it matters'), field(page, 'What done looks like')];
  const noWhy = page.getByText('Say why it matters before you publish.');
  const noDone = page.getByText('Say what done looks like before you publish.');
  const titlesKept = async () => (await gamma.kept()).tasks.map((one) => one.title);
  const stateKept = async () => (await gamma.kept()).tasks.find((one) => one.title === task)?.state;

  await test.step('Greta writes a title, and no more. The form says what publishing needs', async () => {
    await openNewTask(page, gamma.slug);
    await field(page, 'Title').fill(task);
    for (const needed of [why, done]) {
      await expect(needed).toHaveAttribute('aria-required', 'true');
      await expect(needed).toHaveAccessibleDescription(/^Needed to publish/);
    }
    await expect(closeUp(page.getByText(/^Needed to publish/).first())).toBeVisible();
  });
  await test.step('Publish task: it lacks why it matters', async () => {
    await publish(page).click();
    await expect(closeUp(noWhy)).toBeVisible();
    // The keyboard is on the first field that lacks something.
    await expect(why).toBeFocused();
    await expect(page).toHaveURL(`/${gamma.slug}/task/new`);
    expect(await titlesKept()).toEqual(startingTasks);
  });
  await test.step('And it lacks what done looks like', async () => {
    await expect(closeUp(noDone)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('With why it matters alone, it is still not published', async () => {
    await why.fill('Speakers who are thanked come back.');
    // What was said of a field leaves when the field is changed.
    await expect(noWhy).toHaveCount(0);
    await publish(page).click();
    await expect(closeUp(noDone)).toBeVisible();
    await expect(done).toBeFocused();
    expect(await titlesKept()).toEqual(startingTasks);
  });
  await test.step('With what done looks like alone, neither', async () => {
    await why.fill('   ');
    await done.fill('Each speaker has a note from us, by name.');
    await expect(noDone).toHaveCount(0);
    await publish(page).click();
    // Spaces alone say nothing.
    await expect(closeUp(noWhy)).toBeVisible();
    expect(await titlesKept()).toEqual(startingTasks);
  });
  await test.step('Asked without the page, the server refuses the same', async () => {
    for (const lacking of [{ why: 'Speakers come back.' }, { done: 'Each has a note.' }]) {
      const asked = await page.request.post(`${gamma.at}/tasks`, {
        headers: ownPage(),
        data: written({ title: task, ...lacking, state: 'open' }),
      });
      expect(asked.status(), JSON.stringify(lacking)).toBe(400);
    }
    expect(await titlesKept()).toEqual(startingTasks);
    await caption(page, 'Asked without the page: the server answers 400 and keeps nothing');
  });
  await test.step('She saves it as a draft, which may still lack both', async () => {
    await why.fill('');
    await done.fill('');
    await saveDraft(page).click();
    await expect(await seen(rowOf(offBoard(page), task))).toContainText('Draft');
  });
  await test.step('The draft cannot be published without them either', async () => {
    await rowOf(offBoard(page), task).getByRole('link').click();
    await expect(field(page, 'Title')).toHaveValue(task);
    await publish(page).click();
    await expect(closeUp(noWhy)).toBeVisible();
    await expect(noDone).toBeVisible();
    expect(await stateKept()).toBe('draft');
  });
  await test.step('Once it says why it matters and what done looks like, it is published', async () => {
    await why.fill('Speakers who are thanked come back.');
    await done.fill('Each speaker has a note from us, by name.');
    await publish(page).click();
    await expect(await seen(rowOf(openTasks(page), task))).toBeVisible();
    expect(await stateKept()).toBe('open');
  });
});

test('AC3: I save a draft and publish it later; only published tasks are on the board', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const task = 'Order name badges for the meetup';
  const later = 'Order 60 name badges for the meetup';
  const drafts = page.getByRole('heading', { level: 2, name: 'Drafts and suggestions' });
  let address = '';

  await test.step('Greta writes a task and presses Save draft', async () => {
    await openNewTask(page, gamma.slug);
    await field(page, 'Title').fill(task);
    await field(page, 'Why it matters').fill('A name on a badge starts a conversation.');
    await field(page, 'What done looks like').fill('The badges are in the box for the day.');
    await saveDraft(page).click();
    await expect(page).toHaveURL(`/${gamma.slug}/board`);
    await expect(page.getByText('Draft saved.')).toBeVisible();
  });
  await test.step('It is kept under Drafts and suggestions, as a draft', async () => {
    await expect(await seen(rowOf(offBoard(page), task))).toContainText('Draft');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('It is not on the board: Open still counts three', async () => {
    await expect(await seen(openCount(page))).toHaveText('Open 3');
    await expect(openTasks(page).getByRole('link', { name: task })).toHaveCount(0);
  });
  await test.step('Nora, a member, sees three open tasks, and no drafts', async () => {
    address = (await rowOf(offBoard(page), task).getByRole('link').getAttribute('href')) ?? '';
    await gamma.signInAs('nora');
    await openBoard(page, gamma.slug);
    await expect(await seen(openCount(page))).toHaveText('Open 3');
    await expect(drafts).toHaveCount(0);
    await expect(page.getByText(task)).toHaveCount(0);
    expect((await gamma.kept()).tasks.map((one) => one.title)).toEqual(startingTasks);
  });
  await test.step('At the draft’s own address she finds no task', async () => {
    await page.goto(address);
    await expect(closeUp(title(page, 'There is no task here'))).toBeVisible();
    await expect(page.getByText(task)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Later, Greta opens her draft: it is as she left it', async () => {
    await gamma.signInAs('greta');
    await openBoard(page, gamma.slug);
    await rowOf(offBoard(page), task).getByRole('link').click();
    await expect(title(page, 'Draft')).toBeVisible();
    await expect(closeUp(field(page, 'Title'))).toHaveValue(task);
    await expect(field(page, 'What done looks like')).toHaveValue(
      'The badges are in the box for the day.',
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She changes its title and presses Publish task', async () => {
    await field(page, 'Title').fill(later);
    await publish(page).click();
    await expect(page.getByText('Task published.')).toBeVisible();
    await expect(await seen(rowOf(openTasks(page), later))).toBeVisible();
  });
  await test.step('Open counts four, and no draft is left', async () => {
    await expect(await seen(openCount(page))).toHaveText('Open 4');
    await expect(drafts).toHaveCount(0);
  });
  await test.step('Now Nora finds it on the Board', async () => {
    await gamma.signInAs('nora');
    await openBoard(page, gamma.slug);
    await expect(await seen(rowOf(openTasks(page), later))).toBeVisible();
  });
});

test('AC4: I link a playbook to the task', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const task = 'Welcome the new members of the spring intake';
  const playbook = () => page.getByRole('region', { name: 'Playbook' });

  await test.step('A new task offers the chapter’s playbooks', async () => {
    await openNewTask(page, gamma.slug);
    await field(page, 'Playbook').scrollIntoViewIfNeeded();
    await expect(field(page, 'Playbook').getByRole('option')).toHaveText([
      'No playbook',
      welcomePlaybook,
    ]);
    await expect(chosenIn(closeUp(field(page, 'Playbook')))).toHaveText('No playbook');
  });
  await test.step('Greta links the welcome playbook', async () => {
    await field(page, 'Playbook').selectOption({ label: welcomePlaybook });
    await expect(chosenIn(closeUp(field(page, 'Playbook')))).toHaveText(welcomePlaybook);
  });
  await test.step('She publishes the task', async () => {
    await field(page, 'Title').fill(task);
    await field(page, 'Why it matters').fill('A first week decides whether somebody stays.');
    await field(page, 'What done looks like').fill('Every new member has had a welcome note.');
    await publish(page).click();
    await expect(await seen(rowOf(openTasks(page), task))).toBeVisible();
  });
  await test.step('The task’s page names its playbook', async () => {
    await rowOf(openTasks(page), task).getByRole('link').click();
    await expect(title(page, task)).toBeVisible();
    await expect(closeUp(playbook())).toContainText(welcomePlaybook);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Nora, a member, is told the same playbook', async () => {
    await gamma.signInAs('nora');
    await page.reload();
    await expect(title(page, task)).toBeVisible();
    await expect(closeUp(playbook())).toContainText(welcomePlaybook);
  });
  await test.step('A task with no playbook names none', async () => {
    await openBoard(page, gamma.slug);
    await openTasks(page).getByRole('link', { name: 'Plan the first chapter meetup' }).click();
    await expect(closeUp(page.getByRole('region', { name: 'What done looks like' }))).toBeVisible();
    await expect(playbook()).toHaveCount(0);
  });
});

test('AC5: as a member, I suggest a task, and a lead or coordinator decides whether to publish it', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const quiz = 'Run a quiz night for new members';
  const stickers = 'Print chapter stickers';
  const hers = () => offBoard(page, 'Your suggestions');

  await test.step('Nora, a member, is offered Suggest a task', async () => {
    await gamma.signInAs('nora');
    await openBoard(page, gamma.slug);
    await expect(closeUp(page.getByRole('button', { name: 'Suggest a task' }))).toBeVisible();
    await expect(page.getByRole('button', { name: 'New task' })).toHaveCount(0);
  });
  await test.step('A lead or coordinator decides, the form says', async () => {
    await page.getByRole('button', { name: 'Suggest a task' }).click();
    await expect(title(page, 'Suggest a task')).toBeVisible();
    await expect(
      closeUp(page.getByText('A lead or coordinator decides whether to publish it.')),
    ).toBeVisible();
    await field(page, 'Title').fill(quiz);
    await field(page, 'Why it matters').fill('New members meet the others over a game.');
    await field(page, 'What done looks like').fill(
      'Twenty people came, and five of them were new.',
    );
    await expect(publish(page)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Suggest a task: it waits under Your suggestions', async () => {
    await page.getByRole('button', { name: 'Suggest a task', exact: true }).click();
    await expect(page.getByText('Suggestion sent.')).toBeVisible();
    await expect(await seen(rowOf(hers(), quiz))).toContainText(
      'A lead or coordinator will decide.',
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('It is not on the board: Open still counts three', async () => {
    await expect(await seen(openCount(page))).toHaveText('Open 3');
    await expect(openTasks(page).getByRole('link', { name: quiz })).toHaveCount(0);
  });
  await test.step('She cannot publish it herself', async () => {
    await gamma.task({ title: stickers, state: 'suggested' });
    const asked = await page.request.post(`${gamma.at}/tasks`, {
      headers: ownPage(),
      data: written({ title: quiz, why: 'Why.', done: 'Done.', state: 'open' }),
    });
    expect(asked.status()).toBe(403);
    await caption(page, 'Asked to publish as a member: the server answers 403');
  });
  await test.step('Carl, a coordinator, finds it among the suggestions', async () => {
    await gamma.signInAs('carl');
    await openBoard(page, gamma.slug);
    await expect(await seen(rowOf(offBoard(page), quiz))).toContainText(
      'Suggested by Nora Example',
    );
  });
  await test.step('He opens it: her words, his to change and decide on', async () => {
    await rowOf(offBoard(page), quiz).getByRole('link').click();
    await expect(title(page, 'Suggested task')).toBeVisible();
    await expect(closeUp(field(page, 'Title'))).toHaveValue(quiz);
    await expect(publish(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Don’t publish' })).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('He publishes it: it is on the Board', async () => {
    await publish(page).click();
    await expect(page.getByText('Task published.')).toBeVisible();
    await expect(await seen(rowOf(openTasks(page), quiz))).toBeVisible();
  });
  await test.step('Greta, a lead, opens Nora’s other suggestion', async () => {
    await gamma.signInAs('greta');
    await openBoard(page, gamma.slug);
    await rowOf(offBoard(page), stickers).getByRole('link').click();
    await expect(title(page, 'Suggested task')).toBeVisible();
    await expect(await seen(page.getByRole('button', { name: 'Don’t publish' }))).toBeVisible();
  });
  await test.step('Don’t publish: it stays off the board, marked so', async () => {
    await page.getByRole('button', { name: 'Don’t publish' }).click();
    await expect(page.getByText('Suggestion not published.')).toBeVisible();
    await expect(await seen(rowOf(offBoard(page), stickers))).toContainText('Not published');
  });
  await test.step('Open counts the three and the quiz night', async () => {
    await expect(await seen(openCount(page))).toHaveText('Open 4');
    await expect(openTasks(page).getByRole('link', { name: stickers })).toHaveCount(0);
  });
  await test.step('Nora finds her quiz night on the Board', async () => {
    await gamma.signInAs('nora');
    await openBoard(page, gamma.slug);
    await expect(await seen(rowOf(openTasks(page), quiz))).toBeVisible();
  });
  await test.step('Under Your suggestions she is told that it was published', async () => {
    await expect(await seen(rowOf(hers(), quiz))).toContainText('Published. It is on the board.');
  });
  await test.step('And that the stickers were not, with what she can do next', async () => {
    await expect(await seen(rowOf(hers(), stickers))).toContainText(
      'Not published. Ask a lead or coordinator why.',
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The suggestion’s own page says the same', async () => {
    await rowOf(hers(), stickers).getByRole('link').click();
    await expect(title(page, stickers)).toBeVisible();
    await expect(
      closeUp(page.getByText('Not published. Ask a lead or coordinator why.')),
    ).toBeVisible();
  });
});

test('The board and a task say when they could not be loaded, and Try again loads them', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  for (const [address, says] of [
    ['board', page.getByText('The tasks could not be loaded.')],
    ['task/new', title(page, 'This screen could not be loaded')],
  ] as const) {
    await page.route(`**${gamma.at}/tasks`, (route) => route.abort());
    await page.goto(`/${gamma.slug}/${address}`);
    await expect(says, address).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.unroute(`**${gamma.at}/tasks`);
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(says).toHaveCount(0);
    // The keyboard is on the screen's main content, never on nothing.
    await expect(page.getByRole('main')).toBeFocused();
  }
  await expect(field(page, 'Title')).toBeEditable();
});

test('A task with no title is not saved; what is typed stays when the server does not answer', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await openNewTask(page, gamma.slug);
  await field(page, 'Why it matters').fill('We ask for the same rooms every term.');
  await field(page, 'What done looks like').fill('The folder holds the list.');

  await saveDraft(page).click();
  await expect(page.getByText('Enter a title.')).toBeVisible();
  await expect(field(page, 'Title')).toBeFocused();
  await field(page, 'Title').fill('List the rooms we may use');
  await expect(page.getByText('Enter a title.')).toHaveCount(0);

  // No answer: nothing typed is lost, and the form can be sent again.
  await page.route(`**${gamma.at}/tasks`, (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  );
  await publish(page).click();
  await expect(page.getByText('No answer. Check the board.')).toBeVisible();
  await expect(field(page, 'Title')).toHaveValue('List the rooms we may use');
  await page.unroute(`**${gamma.at}/tasks`);

  // Two quick presses publish one task.
  await publish(page).dblclick();
  await expect(page).toHaveURL(`/${gamma.slug}/board`);
  await expect(openCount(page)).toHaveText('Open 4');
  // After the press the keyboard is on the Board, never on nothing.
  await expect(page.getByRole('main')).toBeFocused();
});

test('A draft that somebody else published meanwhile is not written over', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'coordinator' });
  const draft = await gamma.task({
    ...{ title: 'Count the chairs', why: 'Nobody stands.', done: 'A number.' },
    state: 'draft',
  });
  await page.goto(`/${gamma.slug}/task/${draft.id}`);
  await field(page, 'Title').fill('Count the chairs again');
  // Carl publishes it while Greta's form is open.
  await gamma.signInAs('carl');
  await gamma.send('PUT', `${gamma.at}/tasks/${draft.id}`, written({ ...draft, state: 'open' }));
  await gamma.signInAs('greta');

  await saveDraft(page).click();
  await expect(page.getByText('It changed meanwhile. Check it.')).toBeVisible();
  // Her page now shows the task as it is: published, under the title it was published with.
  await expect(title(page, 'Count the chairs')).toBeVisible();
  await expect(field(page, 'Title')).toHaveCount(0);
});

test('A team or a playbook that is gone meanwhile is said so, and what was typed stays', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await openNewTask(page, gamma.slug);
  await field(page, 'Title').fill('Print the programme');
  await field(page, 'Why it matters').fill('People plan their evening by it.');
  await field(page, 'What done looks like').fill('Fifty copies lie at the door.');
  await field(page, 'Team').selectOption({ label: 'Events' });
  await field(page, 'Playbook').selectOption({ label: welcomePlaybook });
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith(`${gamma.at}/tasks`)) asked.push(request.method());
  });

  // Nothing deletes a team or a playbook yet, so the server's refusal is stood in for.
  for (const [refused, says, choice, none] of [
    ['noTeam', 'That team is gone. Check it.', 'Team', 'No team'],
    ['noPlaybook', 'That playbook is gone. Check it.', 'Playbook', 'No playbook'],
  ] as const) {
    await page.route(`**${gamma.at}/tasks`, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 409, json: { refused } })
        : route.continue(),
    );
    await publish(page).click();
    await expect(page.getByText(says)).toBeVisible();
    // The choice that is gone is taken out, and the choices are asked for anew; the rest stays.
    await expect(chosenIn(field(page, choice))).toHaveText(none);
    await expect(field(page, 'Title')).toHaveValue('Print the programme');
    await expect(field(page, 'What done looks like')).toHaveValue('Fifty copies lie at the door.');
    await expect.poll(() => asked.splice(0)).toEqual(['POST', 'GET']);
    await page.unroute(`**${gamma.at}/tasks`);
  }
  await publish(page).click();
  await expect(rowOf(openTasks(page), 'Print the programme')).toBeVisible();
});

test('The form for a new task waits in its own shape: nothing moves when it arrives', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const main = page.getByRole('main');
  for (const [who, width, height] of [
    ['greta', 1280, 720],
    ['greta', onPhone.width, onPhone.height],
    ['greta', 320, 568],
    ['nora', onPhone.width, onPhone.height],
  ] as const) {
    await gamma.signInAs(who);
    await page.setViewportSize({ width, height });
    const held: (() => Promise<void>)[] = [];
    await page.route(`**${gamma.at}/tasks`, (route) => void held.push(() => route.continue()));
    await page.goto(`/${gamma.slug}/task/new`);
    const waiting = main.locator('[aria-busy="true"]');
    await expect(waiting).toBeVisible();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    // Its title is there already, in grey, and nothing of it is read out or reached.
    await expect(field(page, 'Title')).toHaveCount(0);
    const before = { card: await waiting.boundingBox(), page: await main.boundingBox() };
    await expectNoAccessibilityViolations(page);

    for (const release of held.splice(0)) await release();
    await page.unroute(`**${gamma.at}/tasks`);
    await expect(field(page, 'Title')).toBeVisible();
    const form = main.locator('form').locator('xpath=..');
    const after = { card: await form.boundingBox(), page: await main.boundingBox() };
    expect(after, `${who} at ${width}`).toEqual(before);
  }
});

test('A title of any length is shown whole in its field on the narrowest phone, and Enter in it sends the form', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const long = 'Coordinate the interdisciplinary biotechnology entrepreneurship workshop series';
  const draft = await gamma.task({ title: long, state: 'draft' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`/${gamma.slug}/task/${draft.id}`);
  const title = field(page, 'Title');
  await expect(title).toHaveValue(long);
  // Nothing of it is cut or scrolled out of its field: the field takes the lines it needs.
  const whole = () =>
    title.evaluate((typed) => ({
      wide: typed.scrollWidth <= typed.clientWidth,
      high: typed.scrollHeight <= typed.clientHeight,
    }));
  expect(await whole()).toEqual({ wide: true, high: true });
  expect(await misfits(page)).toEqual([]);

  // A title is one line of words: Enter breaks no line, and presses the primary button.
  await title.press('End');
  await title.press('Enter');
  await expect(title).toHaveValue(long);
  await expect(page.getByText('Say why it matters before you publish.')).toBeVisible();
  // A short title takes one line, as high as any field.
  await title.fill('Short');
  expect((await title.boundingBox())?.height).toBe(52);
  await expectNoAccessibilityViolations(page);
});

test('On a phone, the board, a task and its form stand inside the window, down to 320 pixels', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const long = 'Coordinate the interdisciplinary biotechnology entrepreneurship workshop series';
  const made = await gamma.task({
    title: long,
    why: 'So that everybody knows who does what.',
    done: 'A plan with a name beside every session.',
    teamId: (await gamma.kept()).teams[0]?.id ?? null,
    due,
    playbookId: (await gamma.kept()).playbooks[0]?.id ?? null,
    state: 'open',
  });
  await gamma.task({ title: long.replace('Coordinate', 'Evaluate'), state: 'draft' });
  for (const width of [onPhone.width, 320]) {
    await page.setViewportSize({ width, height: onPhone.height });
    for (const address of ['board', `task/${made.id}`, 'task/new']) {
      await page.goto(`/${gamma.slug}/${address}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      expect(await misfits(page), `${address} at ${width}`).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
  }
});

test('What done looks like stays set apart where a contrast theme takes its tint away', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/task/demo-task-1');
  const done = page.getByRole('region', { name: 'What done looks like' });
  await expect(done).toBeVisible();
  const edge = () =>
    done.evaluate((part) => {
      const { outlineStyle, outlineWidth, outlineColor, backgroundColor } = getComputedStyle(part);
      const drawn = outlineStyle === 'solid' && outlineWidth === '1px';
      return { drawn, asTheFill: outlineColor === backgroundColor };
    });
  // At rest the edge is the tint's own colour, and is not seen.
  expect(await edge()).toEqual({ drawn: true, asTheFill: true });
  const before = await done.boundingBox();
  await page.emulateMedia({ forcedColors: 'active' });
  // The theme takes the tint and draws the edge in a colour of its own: still a box of its own.
  expect(await edge()).toEqual({ drawn: true, asTheFill: false });
  expect(await done.boundingBox()).toEqual(before);
  await expectNoAccessibilityViolations(page);
});

test('The components page shows the field of several lines, at rest, with an error and for one long line, and the line height of long text', async ({
  page,
}) => {
  await page.goto('/components');
  const inputs = page.getByRole('region', { name: 'Inputs', exact: true });
  const lineHeightOf = (text: ReturnType<typeof field>) =>
    text.evaluate((drawn) => {
      const { lineHeight, fontSize } = getComputedStyle(drawn);
      return parseFloat(lineHeight) / parseFloat(fontSize);
    });

  const several = inputs.getByLabel('What done looks like');
  await several.scrollIntoViewIfNeeded();
  await expect(several).toHaveJSProperty('tagName', 'TEXTAREA');
  await expect(several).toBeEditable();
  await expect(several).toHaveAccessibleDescription(
    'Needed to publish: so exact that nobody has to ask.',
  );
  expect(await lineHeightOf(several)).toBe(1.5);
  // Three lines high at rest, and it grows with what is typed.
  const atRest = (await several.boundingBox())?.height ?? 0;
  expect(atRest).toBeGreaterThanOrEqual(96);
  await several.fill('One.\nTwo.\nThree.\nFour.\nFive.');
  expect((await several.boundingBox())?.height).toBeGreaterThan(atRest);

  const wrong = inputs.getByLabel('Why it matters');
  await expect(wrong).toHaveAttribute('aria-invalid', 'true');
  await expect(wrong).toHaveAccessibleDescription('Say why it matters before you publish.');
  // One long line of words, shown whole on the lines it needs.
  const title = inputs.getByLabel('A long title');
  await expect(title).toHaveJSProperty('tagName', 'TEXTAREA');
  expect(await title.evaluate((typed) => typed.scrollHeight <= typed.clientHeight)).toBe(true);
  expect((await title.boundingBox())?.height).toBeGreaterThan(52);

  const type = page.getByRole('region', { name: 'Type', exact: true });
  const reading = type.getByText(/^Long text is read at one and a half/);
  await reading.scrollIntoViewIfNeeded();
  expect(await lineHeightOf(reading)).toBe(1.5);
  await expect(type.getByText('Reading, 1.5')).toBeVisible();
  expect(await misfits(page)).toEqual([]);
  await expectNoAccessibilityViolations(page);
});

test('A tag keeps its edge where a contrast theme takes its fill away, and its place whatever way its label is written', async ({
  page,
}) => {
  await page.goto('/components');
  const tags = page.getByRole('region', { name: 'Tags', exact: true });
  const tag = tags.getByText('Design', { exact: true });
  await tag.scrollIntoViewIfNeeded();
  const edge = () =>
    tag.evaluate((label) => {
      const { outlineStyle, outlineWidth, outlineColor, backgroundColor } = getComputedStyle(label);
      return {
        drawn: outlineStyle === 'solid' && outlineWidth === '1px',
        asTheFill: outlineColor === backgroundColor,
        height: label.getBoundingClientRect().height,
      };
    });
  // At rest the edge is the fill's own colour: the tag looks as it did, and is as high.
  expect(await edge()).toEqual({ drawn: true, asTheFill: true, height: 26 });
  await page.emulateMedia({ forcedColors: 'active' });
  // The theme takes the fill and gives the edge a colour of its own: the tag is still a box.
  expect(await edge()).toEqual({ drawn: true, asTheFill: false, height: 26 });
  await page.emulateMedia({ forcedColors: null });

  // The page shows no label written from right to left: its own tests hold that one typeface
  // draws all its text, and the brand's has no such letters. So one is written into a tag here,
  // "Events team" in Hebrew: it is read from the right, and the tag starts where it started.
  const before = await tag.boundingBox();
  const written = await tag.evaluate((label) => {
    label.textContent = 'צוות אירועים';
    return {
      direction: getComputedStyle(label).direction,
      left: label.getBoundingClientRect().left,
    };
  });
  expect(written).toEqual({ direction: 'rtl', left: before?.x });
});
