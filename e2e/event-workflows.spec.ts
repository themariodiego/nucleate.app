import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { names } from './support/gamma';
import { title, workshop } from './support/workshop';

test('Events opens proposals, registration and crew with the same event owner @phone', async ({
  page,
}) => {
  const { slug, signInAs } = await workshop(page);
  const events = `/${slug}/events`;
  const openEvent = async () => {
    await page.goto(events);
    await page.getByRole('link', { name: title }).press('Enter');
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  };
  const holder = page
    .getByRole('list', { name: 'Crew roles' })
    .getByText(names.nora, { exact: true });
  const openCrew = () => page.getByRole('link', { name: 'Event crew' }).press('Enter');

  await page.goto(events);
  await page.getByRole('link', { name: 'Propose an event' }).press('Enter');
  await page.getByLabel('Title', { exact: true }).fill('Morning workshop');
  await page.goto(events);
  await page.getByRole('link', { name: 'Your proposals' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Your proposals' })).toBeVisible();

  await openEvent();
  await expect(page.getByRole('heading', { name: 'Who’s coming' })).toBeVisible();
  await openCrew();
  await expect(page.getByText('No approved estimate is recorded for this event.')).toBeVisible();
  await page.getByLabel('Role name').fill('Welcome desk');
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await expect(page.getByText('Welcome desk', { exact: true })).toBeVisible();

  await signInAs('nora');
  await openEvent();
  await expect(page.getByRole('heading', { name: 'Who’s coming' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
  await expect(page.getByText('You’re going.', { exact: true })).toBeVisible();
  await openCrew();
  await expect(page.getByLabel('Budget item')).toHaveCount(0);
  await page.getByRole('button', { name: 'Take role' }).press('Enter');
  await expect(holder).toBeVisible();

  await signInAs('carl');
  await openEvent();
  await expect(page.getByRole('list', { name: 'Who’s coming' })).toContainText(names.nora);
  await openCrew();
  await expect(holder).toBeVisible();
});
