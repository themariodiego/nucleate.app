import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { holdMemberResponse } from './support/member-tab';
import { proposalListSchema } from '@nucleate/shared';

test('a cold crew visit loads its code during the chapter check and then opens the checklist @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const chapter = await holdMemberResponse(page, '**/api/c/alpha/me', 'GET');
  let codeRequested = false;
  let crewRequested = false;
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/events/crew-screen.tsx')) codeRequested = true;
    if (path === '/api/c/alpha/events/alpha-poster/crew') crewRequested = true;
  });
  const checklist = page.getByText('Event setup checklist', { exact: true });
  try {
    await page.goto('/alpha/events/alpha-poster/crew');
    expect(await chapter.held).toBe(200);
    await expect.poll(() => codeRequested).toBe(true);
    expect(crewRequested).toBe(false);
    await expect(checklist).toHaveCount(0);
  } finally {
    await chapter.remove();
  }
  await expect(checklist).toBeVisible();
  expect(crewRequested).toBe(true);
});

test('the event crew link opens a delayed screen module without a rendering error', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/events/alpha-poster');
  const link = page.getByRole('link', { name: 'Event crew' });
  await expect(link).toBeVisible();
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  const code = await holdAnswers(page, '**/src/events/crew-screen.tsx*');
  try {
    await link.press('Enter');
    await code.requested;
    await expect(page.getByRole('heading', { name: 'Event crew' })).toBeVisible();
  } finally {
    code.answer(true);
  }
  await expect(page.getByText('Event setup checklist', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('crew names and event links fit narrow rows, give small titles a full target and show a way out of a missing event @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const { memberId } = proposalListSchema.parse(
    await (await gamma.send('GET', gamma.at + '/proposals')).json(),
  );
  const longName = 'AlexandriaConstantinopoulouPapadopoulouBiotechnologyGroup';
  for (const title of ['Q&A', 'Volunteer'.repeat(11)]) {
    const draft = crypto.randomUUID(),
      id = 'draft-' + draft,
      event = gamma.at + '/events/' + id + '/crew';
    await gamma.signInAs('greta');
    await gamma.send(
      'POST',
      gamma.at + '/event-drafts',
      { id: draft, title, expectedMember: memberId },
      204,
    );
    await gamma.send(
      'PUT',
      gamma.at + '/event-drafts/' + id,
      {
        base: 0,
        publish: true,
        expectedMember: memberId,
        title,
        description: 'Meet the team',
        location: 'Hall',
        audience: 'Members',
        capacity: 5,
        startsAt: '2028-04-15T12:00:00Z',
        endsAt: '2028-04-15T13:00:00Z',
      },
      204,
    );
    await gamma.send('PUT', event, { kind: 'checklist', expectedMember: memberId });
    await page.goto('/' + gamma.slug + '/board');
    const card = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: title, exact: true }) })
      .filter({ has: page.getByRole('link', { name: 'Prepare the room', exact: true }) });
    const target = async () => {
      const link = page.getByRole('link', { name: title, exact: true }).first();
      await expect(link).toBeVisible();
      expect(
        await link.evaluate((e) => {
          const r = e.getBoundingClientRect();
          return Math.min(r.width, r.height);
        }),
      ).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        await page.evaluate(() => innerWidth),
      );
    };
    await target();
    await card.getByRole('link', { name: 'Prepare the room' }).press('Enter');
    await target();
    if (title !== 'Q&A') {
      const role = crypto.randomUUID();
      await gamma.send('PUT', event, {
        kind: 'role',
        id: role,
        name: 'Desk',
        expectedMember: memberId,
      });
      await gamma.signInAs('carl');
      await gamma.send('PUT', gamma.at + '/me', {
        name: longName,
        line: '',
        work: '',
        skills: [],
        wants: [],
        timeZone: null,
        showEmail: false,
      });
      await page.goto('/' + gamma.slug + '/events/' + id + '/crew');
      await page.getByRole('button', { name: 'Take role' }).press('Enter');
      const name = page
        .getByRole('list', { name: 'Crew roles' })
        .getByText(longName, { exact: true });
      await expect(name).toBeFocused();
      expect(
        await name.evaluate(
          (e) =>
            e.getBoundingClientRect().right <=
            (e.closest('li')?.getBoundingClientRect().right ?? 0),
        ),
      ).toBe(true);
      await expect(
        page.getByRole('list', { name: 'Crew roles' }).getByText('Desk', { exact: true }),
      ).toHaveCSS('font-weight', '400');
    }
  }
  await page.goto('/' + gamma.slug + '/events/missing/crew');
  await page.getByRole('link', { name: 'All events' }).press('Enter');
  await expect(page).toHaveURL(new RegExp('/' + gamma.slug + '/events$'));
});
