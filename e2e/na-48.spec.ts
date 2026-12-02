import { expect, type Page } from '@playwright/test';
import { momentOf, addDays, dateIn, meSchema } from '@nucleate/shared';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { closeUp, test } from './support/evidence';
import { gammaWith, copenhagen, names } from './support/gamma';

const seed = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
const title = 'Chapter workshop';
const deviceZone = 'America/Los_Angeles';
test.use({ timezoneId: deviceZone });
async function workshop(page: Page) {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'member' });
  await gamma.signInAs('carl');
  const fixture = await page.request.post(`/api/demo/c/${gamma.slug}/sample-event`, {
    headers: seed,
  });
  expect(fixture.status()).toBe(201);
  const path = `/${gamma.slug}/events/sample-workshop`;
  async function visit(who: keyof typeof names) {
    await gamma.signInAs(who);
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  }
  return { ...gamma, visit, path };
}

const myStatus = (page: Page, words: string) => closeUp(page.getByText(words, { exact: true }));
const press = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).press('Enter');

test('AC1: sign up, wait for a full event and take a cancelled place @phone', async ({ page }) => {
  const { visit } = await workshop(page);
  await visit('greta');
  await test.step('Greta takes the last place', async () => {
    await press(page, 'Sign up');
    await expect(myStatus(page, 'You’re going.')).toBeVisible();
    await expect(page.getByText('0 places left')).toBeVisible();
  });
  await visit('nora');
  await test.step('Nora joins the waiting list', async () => {
    await press(page, 'Join waiting list');
    await expect(myStatus(page, 'You’re on the waiting list.')).toBeVisible();
  });
  await visit('greta');
  await test.step('Greta cancels her place', async () => {
    await press(page, 'Cancel signup');
    await expect(myStatus(page, 'Your signup was cancelled.')).toBeVisible();
  });
  await test.step('The open place goes to Nora', async () => {
    await visit('nora');
    await expect(myStatus(page, 'You’re going.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel signup' })).toBeVisible();
  });
});

test('AC2: receive a reminder the day before the event @phone', async ({ page }) => {
  const { visit, slug, path } = await workshop(page);
  await visit('nora');
  await test.step('Nora signs up for the workshop', async () => {
    await press(page, 'Sign up');
    await expect(myStatus(page, 'You’re going.')).toBeVisible();
  });
  const startsAt = await test.step('Read the workshop date', async () => {
    const time = page.locator('main time').first();
    await expect(closeUp(time)).toBeVisible();
    return new Date((await time.getAttribute('datetime')) ?? '');
  });
  const me = meSchema.parse(await (await page.request.get(`/api/c/${slug}/me`)).json());
  expect(me.member.timeZone).toBeNull();
  expect(dateIn(startsAt, deviceZone)).toBe(addDays(dateIn(startsAt, copenhagen), -1));
  await expect(page.getByText(/Los Angeles/)).toBeVisible();
  const due = momentOf(addDays(dateIn(startsAt, deviceZone), -1), 9, deviceZone);
  const advance = async (at: Date) => {
    const ran = await page.request.post(`/api/demo/c/${slug}/mail-at`, {
      headers: seed,
      data: { at: at.toISOString() },
    });
    expect(ran.status()).toBe(204);
  };
  await advance(new Date(due.getTime() - 1));
  await page.goto(`/${slug}/notifications`);
  const notice = page.getByRole('link', { name: /Event tomorrow.*Chapter workshop/ });
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await expect(page.getByText('You’re all caught up.')).toBeVisible();
  await expect(notice).toHaveCount(0);
  await test.step('The day before, Nora receives her reminder', async () => {
    await advance(due);
    await expect(
      closeUp(notice.getByText('Event tomorrow:', { exact: false }).first()),
    ).toBeVisible();
    await expect(closeUp(notice.locator('time'))).toHaveAttribute('datetime', due.toISOString());
  });
  await test.step('The reminder opens Nora’s workshop', async () => {
    await notice.press('Enter');
    await expect(page).toHaveURL(path);
    await expect(closeUp(page.getByRole('heading', { name: title }))).toBeVisible();
  });
});

test('AC3: the event owner sees the confirmed attendees @phone', async ({ page }) => {
  const { visit } = await workshop(page);
  await visit('greta');
  await test.step('Greta signs up for Carl’s event', async () => {
    await press(page, 'Sign up');
    await expect(myStatus(page, 'You’re going.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Who’s coming' })).toHaveCount(0);
  });
  await visit('nora');
  await press(page, 'Join waiting list');
  await expect(page.getByText('You’re on the waiting list.')).toBeVisible();
  await test.step('Carl sees Greta on the attendee list', async () => {
    await visit('carl');
    const list = page.getByRole('list', { name: 'Who’s coming' });
    await list.scrollIntoViewIfNeeded();
    await expect(closeUp(page.getByRole('heading', { name: 'Who’s coming' }))).toBeVisible();
    await expect(closeUp(list.getByRole('listitem'))).toHaveText(names.greta);
  });
});
