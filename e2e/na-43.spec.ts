import { meSchema, teamsSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { atTheClient, connectorClient } from './support/connector-client';
import { closeUp, test } from './support/evidence';
import { gammaWith, startingTasks, welcomePlaybook } from './support/gamma';
import { misfits } from './support/measure';

const steps = ['Complete your profile', 'Read the welcome playbook', 'Join a team', 'Claim a first task', 'Connect Claude'];
const checklist = (page: Page) => page.getByRole('region', { name: 'Your first steps' });
const row = (page: Page, title: string) => checklist(page).getByRole('listitem').filter({ hasText: title });
const home = (page: Page) => page.getByRole('link', { name: 'Home', exact: true }).click();

test('AC1: Home offers all five first steps on a phone', async ({ page }) => {
  const { slug, signInAs } = await gammaWith(page, { nora: 'member' });
  await signInAs('nora');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/${slug}/home`);
  await test.step('Find your five first steps', async () => {
    await expect(closeUp(checklist(page).getByRole('heading'))).toHaveText('Your first steps');
    await expect(checklist(page).getByRole('listitem')).toHaveCount(5);
    for (const step of steps) await expect(row(page, step)).toBeVisible();
    await expect(row(page, 'Complete your profile')).toContainText('Complete');
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Find the address to add in Claude', async () => {
    await checklist(page).getByText('Connect Claude', { exact: true }).click();
    await expect(closeUp(checklist(page).getByText(new URL('/mcp', page.url()).href))).toBeVisible();
  });
});

test('AC2: taking a step checks it off and shows what remains', async ({ page }) => {
  const { slug, signInAs } = await gammaWith(page, { carl: 'coordinator' });
  await signInAs('carl');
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
    await page.getByRole('link', { name: startingTasks[0]! }).click();
    await page.getByRole('button', { name: 'Claim task' }).click();
    await expect(closeUp(page.getByText('You hold this task.', { exact: true }))).toBeVisible();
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

test('AC3: completing the checklist earns one award and one feed line', async ({ page }) => {
  const { slug, at, signInAs, send, kept } = await gammaWith(page, { nora: 'member' });
  const team = teamsSchema.parse(await (await send('GET', at + '/teams')).json()).teams[0]!;
  await signInAs('nora');
  const { member } = meSchema.parse(await (await send('GET', at + '/me')).json());
  await send('POST', `${at}/teams/${team.id}/requests`);
  const task = (await kept()).tasks[0]!;
  await send('POST', `${at}/tasks/${task.id}/claim`);
  await page.goto(`/${slug}/playbooks`);
  await page.getByRole('link', { name: welcomePlaybook }).click();
  await home(page);
  await test.step('A pending team request still leaves two steps', async () => {
    await expect(closeUp(checklist(page).getByText('3 of 5 complete'))).toBeVisible();
  });
  await signInAs('greta');
  await send('POST', `${at}/teams/${team.id}/requests/${member.id}`, { accept: true });
  await signInAs('nora');
  await page.reload();
  await test.step('The approved team membership counts', async () => {
    await expect(closeUp(checklist(page).getByText('4 of 5 complete'))).toBeVisible();
  });
  const client = connectorClient('Chapter test client');
  const request = await client.askToConnect();
  await page.goto(request.href);
  await test.step('Approve the connector for this chapter', async () => {
    await expect(closeUp(page.getByText(/You are signed in as Nora Example/))).toBeVisible();
    await client.takeAnswer(await atTheClient(page, () => page.getByRole('button', { name: 'Allow access' }).click()));
    await (await client.connect()).close();
  });
  await page.goto(`/${slug}/home`);
  await test.step('See all five completed and the XP earned', async () => {
    await expect(closeUp(checklist(page).getByText('5 of 5 complete'))).toBeVisible();
    await expect(page.getByRole('list', { name: 'Your XP' }).getByRole('listitem')).toHaveText(['30 XP for finishing onboarding.']);
  });
  await test.step('Read the guide again and find the same single award', async () => {
    await page.goto(`/${slug}/playbooks`);
    await page.getByRole('link', { name: welcomePlaybook }).click();
    await home(page);
    await page.reload();
    const line = page.getByRole('list', { name: 'Feed' }).getByText('Nora Example finished onboarding.');
    await line.scrollIntoViewIfNeeded();
    await expect(closeUp(line)).toBeVisible();
    await expect(line).toHaveCount(1);
    await expect(page.getByText('You have 30 XP.', { exact: true })).toBeVisible();
  });
});
