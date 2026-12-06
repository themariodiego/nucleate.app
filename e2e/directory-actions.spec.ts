import { teamsSchema, type TeamPerson } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { expectFocusThenTab } from './support/keyboard';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

function memberId(people: TeamPerson[], name: string) {
  const person = people.find((entry) => entry.name === name + ' Example');
  if (!person) throw new Error('Missing seeded member ' + name);
  return person.id;
}

test.beforeEach(async ({ page }) => {
  await page.routeWebSocket('**/live*', () => undefined);
});

for (const result of ['same', 'removed', 'demoted', 'replacement'] as const) {
  test(`People rechecks the open change and its keyboard for a ${result} return @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page, { carl: 'member', nora: 'lead' });
    const { people } = teamsSchema.parse(
      await (await chapter.send('GET', chapter.at + '/teams')).json(),
    );
    await chapter.send('PATCH', chapter.at + '/people/' + memberId(people, 'Carl'), {
      status: 'paused',
    });
    await page.goto('/' + chapter.slug + '/people');
    const change = page.getByRole('button', { name: 'Change Carl Example' });
    await change.click();
    const dialog = page.getByRole('dialog', { name: 'Carl Example' });
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    await cancel.focus();
    await returnToMemberTab(page, {
      url: chapter.at + '/people',
      covered: () => expect(dialog).toHaveCount(0),
      switchAccount: async () => {
        if (result === 'removed')
          await chapter.send('PATCH', chapter.at + '/people/' + memberId(people, 'Carl'), {
            status: 'removed',
          });
        if (result === 'demoted')
          await chapter.send('PATCH', chapter.at + '/people/' + memberId(people, 'Greta'), {
            role: 'member',
          });
        if (result === 'replacement') await chapter.signInAs('nora');
      },
      afterRelease: async () => {
        if (result === 'same') {
          await expect(cancel).toBeFocused();
          expect(await dialog.evaluate((node) => node.matches(':modal'))).toBe(true);
          await cancel.press('Escape');
          await expectFocusThenTab(
            change,
            page.getByRole('main').getByRole('link', { name: 'Greta Example' }),
          );
        } else {
          if (result === 'replacement')
            await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();
          else await expect(page.getByRole('searchbox')).toBeFocused();
          await expect(dialog).toHaveCount(0);
          await expect(page.getByRole('link', { name: 'Carl Example' })).toHaveCount(0);
        }
      },
    });
  });
}

test('a self-demotion committed after returning rechecks both directory lists @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { nora: 'lead', carl: 'member' });
  const { people } = teamsSchema.parse(
    await (await chapter.send('GET', chapter.at + '/teams')).json(),
  );
  await chapter.send('PATCH', chapter.at + '/people/' + memberId(people, 'Carl'), {
    status: 'paused',
  });
  await page.goto('/' + chapter.slug + '/people');
  const own = page.getByRole('button', { name: 'Change Greta Example' });
  await own.click();
  const demote = page.getByRole('dialog').getByRole('button', { name: 'Make member' });
  const write = await holdMemberResponse(page, chapter.at + '/people/*', 'PATCH', {
    beforeCommit: true,
  });
  try {
    await demote.click();
    await demote.press('Enter');
    await write.held;
    await returnToMemberTab(page, {
      url: chapter.at + '/people',
      covered: () => expect(own).toHaveCount(0),
      afterRelease: async () => {
        await expect(own).toBeVisible();
        const reads = ['people', 'teams'].map((part) =>
          page.waitForResponse(chapter.at + '/' + part),
        );
        write.release();
        await expect(page.getByRole('link', { name: 'Carl Example' })).toHaveCount(0);
        await expect(own).toHaveCount(0);
        for (const read of await Promise.all(reads))
          expect(read.request().headers()['x-expected-member']).toBe(memberId(people, 'Greta'));
      },
    });
  } finally {
    await write.remove();
  }
});

test('creation starts in a verified list and a crossed commit appears there @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  const url = chapter.at + '/teams';
  const read = await holdMemberResponse(page, url, 'GET');
  const name = page.getByLabel('Team name');
  const submit = page.getByRole('button', { name: 'Create team' });
  try {
    await page.goto('/' + chapter.slug + '/teams');
    await read.held;
    expect(
      (await submit.count()) > 0 && (await submit.isEnabled()),
      'an unverified list cannot send',
    ).toBe(false);
  } finally {
    await read.remove();
  }
  await name.fill('Outreach');
  const purpose = page.getByLabel('What the team is for');
  await purpose.fill('Plans the next workshop.');
  await purpose.focus();
  await returnToMemberTab(page, {
    url,
    covered: () => expect(purpose).toHaveCount(0),
    afterRelease: async () => {
      await expect(purpose).toHaveValue('Plans the next workshop.');
      await expectFocusThenTab(purpose, submit);
    },
  });
  const write = await holdMemberResponse(page, url, 'POST', { beforeCommit: true });
  try {
    await submit.press('Enter');
    await write.held;
    await returnToMemberTab(page, {
      url,
      covered: () => expect(submit).toHaveCount(0),
      afterRelease: async () => {
        await expect(name).toBeVisible();
        write.release();
        const team = page.getByRole('main').getByRole('link', { name: 'Outreach' });
        await expect(team).toBeVisible();
        await expect(name).toHaveValue('');
        await team.focus();
      },
    });
  } finally {
    await write.remove();
  }
  const team = page.getByRole('main').getByRole('link', { name: 'Outreach' });
  await returnToMemberTab(page, {
    url,
    covered: () => expect(team).toHaveCount(0),
    afterRelease: () => expect(team).toBeFocused(),
  });
});

for (const result of ['eligible', 'left', 'demoted'] as const) {
  test(`team detail restores the lead’s choices when the nominee is ${result} @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page, { nora: 'lead', carl: 'member' });
    const url = chapter.at + '/teams';
    const { teams, people } = teamsSchema.parse(await (await chapter.send('GET', url)).json());
    const [team] = teams;
    const [carl, greta, nora] = people;
    if (!team || !carl || !greta || !nora) throw new Error('Missing seeded team');
    const path = url + '/' + team.id;
    await chapter.send('POST', path + '/members', { members: [carl.id, greta.id] });
    await chapter.send('PUT', path + '/coordinator', { member: greta.id });
    await page.goto('/' + chapter.slug + '/teams/' + team.id);
    const nominee = page.getByLabel('Team coordinator', { exact: true });
    const add = page.getByLabel('Member to add');
    await add.selectOption(nora.id);
    await nominee.selectOption(carl.id);
    const action = page.getByRole('button', { name: 'Name team coordinator' });
    await action.focus();
    await returnToMemberTab(page, {
      url,
      covered: () => expect(nominee).toHaveCount(0),
      switchAccount: async () => {
        if (result === 'left') await chapter.send('DELETE', path + '/members/' + carl.id);
        if (result === 'demoted')
          await chapter.send('PATCH', chapter.at + '/people/' + greta.id, { role: 'member' });
      },
      afterRelease: async () => {
        if (result === 'demoted') {
          await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeFocused();
          await expect(nominee).toHaveCount(0);
        } else {
          await expect(nominee).toHaveValue(result === 'eligible' ? carl.id : greta.id);
          await expect(add).toHaveValue(nora.id);
          await expectFocusThenTab(
            action,
            page.getByRole('button', { name: 'Remove Greta Example' }),
          );
        }
      },
    });
  });
}

for (const outcome of ['local refusal', 'replacement', 'role lost'] as const) {
  test(`the team form keeps edits only for an eligible original lead after a ${outcome} @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page, { nora: 'lead' });
    const url = chapter.at + '/teams';
    const { people } = teamsSchema.parse(await (await chapter.send('GET', url)).json());
    await page.goto('/' + chapter.slug + '/teams');
    const name = page.getByLabel('Team name');
    const purpose = page.getByLabel('What the team is for');
    await name.fill('Outreach');
    await purpose.fill('Invite workshop speakers.');
    if (outcome === 'local refusal') {
      await page.route(url, (route) =>
        route.request().method() === 'POST' ? route.fulfill({ status: 403 }) : route.fallback(),
      );
      await page.getByRole('button', { name: 'Create team' }).click();
      await expect(page.getByText('Not created. Try again.')).toBeVisible();
      await expect(purpose).toHaveValue('Invite workshop speakers.');
      await expect(page.getByRole('link', { name: 'Events', exact: true }).last()).toBeVisible();
      return;
    }
    await returnToMemberTab(page, {
      url,
      covered: () => expect(purpose).toHaveCount(0),
      switchAccount: async () => {
        if (outcome === 'replacement') await chapter.signInAs('nora');
        else
          await chapter.send('PATCH', chapter.at + '/people/' + memberId(people, 'Greta'), {
            role: 'member',
          });
      },
      afterRelease: async () => {
        if (outcome === 'replacement')
          await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();
        else await expect(page.getByRole('heading', { name: 'Teams', exact: true })).toBeVisible();
        await expect(name).toHaveCount(0);
        await expect(purpose).toHaveCount(0);
      },
    });
  });
}

for (const screen of ['team', 'teams'] as const) {
  test(`direct ${screen} reserves the first two cards while its module downloads @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.lead');
    const module = await holdMemberResponse(page, '**/teams/' + screen + '-screen.tsx*', 'GET');
    const cards = page.getByRole('main').locator('.rounded-card');
    try {
      await page.goto('/alpha/teams' + (screen === 'team' ? '/demo-alpha-team-1' : ''), {
        waitUntil: 'domcontentloaded',
      });
      await module.held;
      await expect(page.getByRole('main').getByRole('status')).toBeVisible();
      const height = (index: number) =>
        cards.nth(index).evaluate((node) => node.getBoundingClientRect().height);
      const first = await height(0);
      const roster = await height(1);
      module.release();
      await expect(
        page
          .getByRole('main')
          .getByRole('heading', { name: screen === 'team' ? 'Events' : 'Teams', exact: true }),
      ).toBeVisible();
      const final = await height(0);
      expect(Math.abs(final - first)).toBeLessThanOrEqual(24);
      expect(roster).toBeGreaterThan((await height(1)) / 2);
    } finally {
      await module.remove();
    }
  });
}

test('the only lead can open their own Change sheet once another promotion is confirmed @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { nora: 'member' });
  await page.goto('/' + chapter.slug + '/people');
  const own = page.getByRole('button', { name: 'Change Greta Example' });
  const other = page.getByRole('button', { name: 'Change Nora Example' });
  await other.click();
  const promote = page.getByRole('dialog').getByRole('button', { name: 'Make lead' });
  const write = await holdMemberResponse(page, chapter.at + '/people/*', 'PATCH', {
    beforeCommit: true,
  });
  try {
    await promote.click();
    await promote.press('Enter');
    await write.held;
    await expect(own).toHaveCount(0);
    write.release();
    await own.click();
    await expect(page.getByRole('dialog', { name: 'Greta Example' })).toBeVisible();
  } finally {
    await write.remove();
  }
});
