import { readFile } from 'node:fs/promises';
import { meSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import ICAL from 'ical.js';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, openEvidencePage, show, test } from './support/evidence';

const welcome = 'Winter welcome evening';
const next = 'Poster exchange';
const past = 'Team coffee morning';
const detail = '/alpha/events/alpha-welcome';

test('AC1: upcoming events in date order and a past event to open', async ({ page, as }) => {
  await as('alpha.member1');
  await page.goto('/alpha/events');
  const upcoming = page.getByRole('list', { name: 'Upcoming events' });
  await test.step('The first date is the welcome evening', async () => {
    await expect(upcoming.getByRole('link')).toHaveText([welcome, next]);
    await expect(closeUp(upcoming.getByRole('listitem').first().locator('time'))).toBeVisible();
    await expect(closeUp(upcoming.getByText(welcome))).toBeVisible();
    const dates = await upcoming
      .locator('time')
      .evaluateAll((times) => times.map((time) => Date.parse(time.getAttribute('datetime') ?? '')));
    expect(dates).toHaveLength(2);
    expect(dates[0]).toBeLessThan(dates[1] ?? 0);
  });
  await test.step('The poster exchange comes next', async () => {
    await expect(closeUp(upcoming.getByRole('listitem').nth(1).locator('time'))).toBeVisible();
    await expect(closeUp(upcoming.getByText(next))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Open a past coffee morning', async () => {
    const link = page.getByRole('list', { name: 'Past events' }).getByRole('link', { name: past });
    await link.press('Enter');
    await expect(page).toHaveURL('/alpha/events/alpha-social');
    await expect(closeUp(page.getByRole('heading', { name: past }))).toBeFocused();
  });
});

test('AC2: the event in my time zone with its audience, venue and available places', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  // The chosen profile zone is across midnight from the UTC event, and differs from this device.
  await page.route('**/api/c/alpha/me', async (route) => {
    const response = await route.fetch();
    const me = meSchema.parse(await response.json());
    me.member.timeZone = 'Asia/Tokyo';
    await route.fulfill({ response, json: me });
  });
  await page.goto(detail);
  await test.step('Read what the evening is for', async () => {
    await expect(page.getByRole('heading', { name: welcome })).toBeVisible();
    await expect(
      closeUp(page.getByText('Meet the team and find a first task together.')),
    ).toBeVisible();
  });
  await test.step('See the next morning on the Tokyo clock', async () => {
    const start = page.getByRole('main').locator('time').first();
    const instant = new Date((await start.getAttribute('datetime')) ?? '');
    expect(instant.getUTCHours()).toBe(18);
    const tokyo = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tokyo',
      day: 'numeric',
      month: 'short',
    }).format(instant);
    await expect(closeUp(start)).toContainText(tokyo);
    await expect(start).toContainText('03:00');
    await expect(page.getByText(/Tokyo/)).toBeVisible();
  });
  await test.step('Find the room and who can come', async () => {
    await expect(closeUp(page.getByText('Commons, room 2'))).toBeVisible();
    await expect(closeUp(page.getByText('New and returning members'))).toBeVisible();
  });
  await test.step('Three places are still available', async () => {
    await expect(closeUp(page.getByText('3 places left'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: download an importable calendar file for the event', async ({ page, as }) => {
  await as('alpha.member1');
  await page.goto(detail);
  const event = await test.step('Download the calendar file', async () => {
    const button = page.getByRole('button', { name: 'Add to calendar' });
    await expect(closeUp(button)).toBeVisible();
    const downloading = page.waitForEvent('download');
    await button.click();
    const file = await downloading;
    expect(file.suggestedFilename()).toMatch(/\.ics$/i);
    const component = ICAL.Component.fromString(await readFile(await file.path(), 'utf8'));
    expect(component.name).toBe('vcalendar');
    expect(component.getFirstPropertyValue('version')).toBe('2.0');
    expect(component.getAllSubcomponents('vevent')).toHaveLength(1);
    const entry = component.getFirstSubcomponent('vevent');
    if (!entry) throw new Error('The calendar file contains no event');
    const event = new ICAL.Event(entry);
    const times = await page
      .getByRole('main')
      .locator('time')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime')));
    expect([
      event.startDate.toJSDate().toISOString(),
      event.endDate.toJSDate().toISOString(),
    ]).toEqual(times);
    expect(event.uid).toBeTruthy();
    expect(event.summary).toBe(welcome);
    expect(event.location).toBe('Commons, room 2');
    expect(event.description).toContain('Meet the team and find a first task together.');
    return event;
  });
  await test.step('Read the event imported from the file', async () => {
    await openEvidencePage(page, 'Calendar file');
    await page.addStyleTag({ content: 'h2, pre { width: fit-content; font-size: 24px; }' });
    const start = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(event.startDate.toJSDate());
    await show(page, event.summary, `${start} UTC\n${event.location}`);
    await expect(closeUp(page.getByRole('heading', { name: event.summary }))).toBeVisible();
    await expect(closeUp(page.locator('pre'))).toContainText(event.location);
  });
});
