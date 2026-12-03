import { meSchema, teamsSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { atTheClient, connectorClient } from './support/connector-client';
import { closeUp, isRecorded, test } from './support/evidence';
import { gammaWith, ownPage, startingTasks, welcomePlaybook } from './support/gamma';
import { misfits } from './support/measure';

const steps = [
  'Complete your profile',
  'Read the welcome playbook',
  'Join a team',
  'Claim a first task',
  'Connect Claude',
];
const checklist = (page: Page) => page.getByRole('region', { name: 'Your first steps' });
const row = (page: Page, title: string) =>
  checklist(page).getByRole('listitem').filter({ hasText: title });
const home = (page: Page) => page.getByRole('link', { name: 'Home', exact: true }).click();

test('AC1: Home offers all five first steps on a phone', async ({ page }) => {
  const { slug, signInAs } = await gammaWith(page, { nora: 'member' });
  await signInAs('nora');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/${slug}/home`);
  await test.step('Find your five first steps', async () => {
    await expect(closeUp(checklist(page).getByRole('heading'))).toHaveText('Your first steps');
    await expect(checklist(page).getByRole('listitem')).toHaveCount(5);
    for (const step of steps.slice(0, 2)) await expect(closeUp(row(page, step))).toBeVisible();
    await expect(
      row(page, 'Complete your profile').getByText('Complete', { exact: true }),
    ).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Join a team, claim a task and connect Claude', async () => {
    await row(page, 'Claim a first task').scrollIntoViewIfNeeded();
    for (const step of steps.slice(2)) await expect(closeUp(row(page, step))).toBeVisible();
  });
  await test.step('Find the address to add in Claude', async () => {
    await checklist(page).getByText('Connect Claude', { exact: true }).click();
    const address = checklist(page).getByText(new URL('/mcp', page.url()).href);
    if (isRecorded(test.info())) {
      await address.evaluate((element) => {
        element.scrollIntoView({ block: 'center' });
      });
    }
    await expect(closeUp(address)).toBeVisible();
  });
});

test('AC2: taking a step checks it off and shows what remains', async ({ page }) => {
  const { slug, signInAs } = await gammaWith(page, { carl: 'coordinator' });
  await signInAs('carl');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/${slug}/home`);
  await test.step('The saved profile counts on first arrival', async () => {
    await expect(closeUp(checklist(page).getByText('1 of 5 complete'))).toBeVisible();
  });
  await test.step('Open the welcome guide', async () => {
    await checklist(page).getByRole('link', { name: 'Read the welcome playbook' }).click();
    await expect(closeUp(page.getByRole('heading', { name: welcomePlaybook }))).toBeVisible();
  });
  await test.step('Reading counts when you come home', async () => {
    await home(page);
    await expect(closeUp(row(page, 'Read the welcome playbook'))).toContainText('Complete');
    await expect(checklist(page)).toContainText('2 of 5 complete');
  });
  await test.step('Claim the first task from the board', async () => {
    await checklist(page).getByRole('link', { name: 'Claim a first task' }).click();
    await page.getByRole('link', { name: startingTasks[0] ?? '' }).click();
    await page.getByRole('button', { name: 'Claim task' }).click();
    const holder = page.getByText('You hold this task.', { exact: true });
    await holder.scrollIntoViewIfNeeded();
    await expect(closeUp(holder)).toBeVisible();
  });
  await test.step('See the remaining steps after a reload', async () => {
    await home(page);
    await page.reload();
    await expect(closeUp(checklist(page).getByText('3 of 5 complete'))).toBeVisible();
    await expect(row(page, 'Claim a first task')).toContainText('Complete');
    await expect(row(page, 'Join a team')).not.toContainText('Complete');
    await expect(row(page, 'Connect Claude')).not.toContainText('Complete');
  });
});

test('AC3: completing the checklist earns one award and one feed line', async ({
  page,
  playwright,
  browser,
}) => {
  const { slug, at, signInAs, send, kept } = await gammaWith(page, { nora: 'member' });
  const lead = await playwright.request.newContext({
    baseURL: ownPage().Origin,
    storageState: await page.context().storageState(),
  });
  const team = teamsSchema.parse(await (await send('GET', at + '/teams')).json()).teams[0];
  if (!team) throw new Error('Gamma needs its starting team');
  await signInAs('nora');
  const { member } = meSchema.parse(await (await send('GET', at + '/me')).json());
  await send('POST', `${at}/teams/${team.id}/requests`);
  const task = (await kept()).tasks[0];
  if (!task) throw new Error('Gamma needs its first task');
  await send('POST', `${at}/tasks/${task.id}/claim`);
  await page.goto(`/${slug}/playbooks`);
  await page.getByRole('link', { name: welcomePlaybook }).click();
  await expect(page.getByRole('heading', { name: welcomePlaybook })).toBeVisible();
  await home(page);
  await test.step('A pending team request still leaves two steps', async () => {
    await expect(closeUp(checklist(page).getByText('3 of 5 complete'))).toBeVisible();
  });
  const award = page
    .getByRole('list', { name: 'Your XP' })
    .getByText('30 XP for finishing onboarding.');
  const line = page
    .getByRole('list', { name: 'Feed' })
    .getByText('Nora Example finished onboarding.');
  const beforeCompletion = async () => {
    await expect(checklist(page)).toContainText('4 of 5 complete');
    const total = page.getByText('You have 0 XP.', { exact: true }).filter({ visible: true });
    await total.scrollIntoViewIfNeeded();
    await expect(closeUp(total)).toBeVisible();
    await expect(award).toHaveCount(0);
    await expect(line).toHaveCount(0);
  };
  const accepted = await lead.post(`${at}/teams/${team.id}/requests/${member.id}`, {
    headers: ownPage(),
    data: { accept: true },
  });
  expect(accepted.status()).toBe(200);
  await lead.dispose();
  await test.step('The approved team membership counts', async () => {
    await expect(closeUp(checklist(page).getByText('4 of 5 complete'))).toBeVisible();
  });
  await test.step('Four steps have earned no onboarding XP', beforeCompletion);
  const allow = (page: Page) =>
    atTheClient(page, () => page.getByRole('button', { name: 'Allow access' }).click());
  const abandoned = connectorClient('Unused chapter client');
  await page.goto((await abandoned.askToConnect()).href);
  await test.step('Check which chapter the connector will open', async () => {
    await expect(closeUp(page.getByText(/You are signed in as Nora Example/))).toBeVisible();
  });
  await allow(page);
  await page.goto(`/${slug}/home`);
  await test.step('An unused approval still earns no XP', beforeCompletion);

  const clientBrowser = await browser.newContext({
    baseURL: ownPage().Origin,
    storageState: await page.context().storageState(),
  });
  const otherTab = await clientBrowser.newPage();
  const connect = async () => {
    const client = connectorClient('Chapter test client');
    await otherTab.goto((await client.askToConnect()).href);
    await client.takeAnswer(await allow(otherTab));
    await (await client.connect()).close();
  };
  await checklist(page).getByText('Connect Claude', { exact: true }).focus();
  await connect();
  await test.step('A connection completes the fifth step', async () => {
    const complete = checklist(page).getByText('5 of 5 complete');
    await complete.scrollIntoViewIfNeeded();
    await expect(closeUp(complete)).toBeVisible();
    await expect(row(page, 'Connect Claude').getByText('Connect Claude')).toBeFocused();
  });
  await test.step('The ledger shows one onboarding award', async () => {
    await award.scrollIntoViewIfNeeded();
    await expect(closeUp(award)).toHaveCount(1);
    await expect(page.getByText('You have 30 XP.', { exact: true })).toBeVisible();
    await expect(line).toHaveCount(1);
  });
  await connect();
  await clientBrowser.close();
  await test.step('Connecting again leaves one award and one feed line', async () => {
    await page.reload();
    await line.scrollIntoViewIfNeeded();
    await expect(closeUp(line)).toBeVisible();
    await expect(line).toHaveCount(1);
    await expect(award).toHaveCount(1);
    await expect(page.getByText('You have 30 XP.', { exact: true })).toBeVisible();
  });
});
