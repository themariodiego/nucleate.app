import { expect } from '@playwright/test';
import { teamsSchema } from '@nucleate/shared';
import { desktop } from '../scripts/lib/screens.mjs';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

test.beforeEach(async ({ page }) => {
  await page.routeWebSocket('**/live*', () => undefined);
});

for (const screen of ['people', 'teams', 'detail'] as const) {
  for (const viewer of ['original', 'demoted', 'replacement'] as const) {
    test(`a delayed failed ${screen} change reports only to the eligible member (${viewer}) @phone`, async ({
      page,
    }) => {
      const chapter = await gammaWith(page, { carl: 'member', nora: 'lead' });
      const roster = teamsSchema.parse(
        await (await chapter.send('GET', chapter.at + '/teams')).json(),
      );
      const [team] = roster.teams;
      const lead = roster.people.find((one) => one.name === 'Greta Example');
      if (!team || !lead) throw new Error('Missing demo team or lead');
      const people = screen === 'people';
      const list = people ? '/people' : '/teams';
      const url = chapter.at + list;
      await page.goto('/' + chapter.slug + list + (screen === 'detail' ? '/' + team.id : ''));
      const target = people
        ? page.getByRole('button', { name: 'Change Carl Example' })
        : screen === 'detail'
          ? page.getByLabel('Member to add')
          : page.getByLabel('Team name');
      const write = await holdMemberResponse(
        page,
        people ? url + '/*' : screen === 'teams' ? url : url + '/' + team.id + '/members',
        people ? 'PATCH' : 'POST',
        { refuseBeforeCommit: 500 },
      );
      const message = page.getByText(
        screen === 'teams' ? 'Not created. Try again.' : 'That did not work. Try again.',
        { exact: true },
      );
      try {
        if (people) {
          await target.click();
          await page.getByRole('dialog').getByRole('button', { name: 'Pause membership' }).click();
          await page
            .getByRole('dialog')
            .getByRole('button', { name: 'Pause', exact: true })
            .press('Enter');
        } else if (screen === 'teams') {
          await target.fill('Outreach');
          await page.getByLabel('What the team is for').fill('Prepare workshops.');
          await page.getByRole('button', { name: 'Create team' }).click();
        } else {
          await target.selectOption({ label: 'Carl Example' });
          await page.getByRole('button', { name: 'Add to team' }).click();
        }
        await write.held;
        await returnToMemberTab(page, {
          url,
          covered: async () => {
            await expect(target).toHaveCount(0);
            await expect(message).toHaveCount(0);
          },
          switchAccount: async () => {
            if (viewer === 'replacement') await chapter.signInAs('nora');
            if (viewer === 'demoted')
              await chapter.send('PATCH', chapter.at + '/people/' + lead.id, { role: 'member' });
          },
          whileHeld: async () => {
            write.release();
            await write.delivered;
          },
          afterRelease: async () => {
            if (viewer === 'original') {
              await expect(target).toBeVisible();
              await expect(message).toBeVisible();
              if (screen === 'teams') await expect(target).toHaveValue('Outreach');
              if (screen === 'detail')
                await expect(target.locator('option', { hasText: 'Carl Example' })).toHaveCount(1);
              await page
                .getByRole('link', { name: /Notifications/ })
                .first()
                .click();
              await expect(page).toHaveURL(/\/notifications$/);
            } else if (viewer === 'replacement') {
              await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();
            } else {
              const directory = people
                ? page.getByRole('searchbox')
                : screen === 'detail'
                  ? page.getByRole('heading', { name: 'Members', exact: true })
                  : page.getByRole('main').getByRole('link', { name: 'Events', exact: true });
              await expect(directory).toBeVisible();
              await expect(target).toHaveCount(0);
            }
            await expect(message).toHaveCount(0);
          },
        });
      } finally {
        await write.remove();
      }
    });
  }
}

test('a shell keyboard choice dismisses a covered People confirmation and remains actionable @phone', async ({
  page,
  as,
}) => {
  await as('alpha.lead');
  await page.goto('/alpha/people');
  const change = page.getByRole('button', { name: 'Change Alma Example' });
  const dialog = page.getByRole('dialog');
  await change.click();
  await dialog.getByRole('button', { name: 'Pause membership' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).focus();
  const bell = page.getByRole('link', { name: /Notifications/ }).first();
  await returnToMemberTab(page, {
    url: '**/api/c/alpha/people',
    covered: () => expect(dialog).toHaveCount(0),
    whileHeld: async () => {
      await bell.focus();
      await expect(bell).toBeFocused();
    },
    afterRelease: async () => {
      await expect(change).toBeVisible();
      await expect(bell).toBeFocused();
      await expect(dialog).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/alpha/notifications');
      await page.goBack();
      await change.click();
      await expect(dialog.getByRole('button', { name: 'Pause membership' })).toBeVisible();
    },
  });
});

test('a late duplicate name belongs to the submitted name and preserves the next edit @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  await page.goto('/' + chapter.slug + '/teams');
  const name = page.getByLabel('Team name');
  const purpose = page.getByLabel('What the team is for');
  await name.fill('Events');
  await purpose.fill('Prepare workshops.');
  const write = await holdMemberResponse(page, chapter.at + '/teams', 'POST');
  try {
    await page.getByRole('button', { name: 'Create team' }).click();
    await write.held;
    await name.fill('Outreach');
    await purpose.fill('Prepare the next workshop.');
    write.release();
    await expect(page.getByRole('button', { name: 'Create team' })).toBeEnabled();
    await expect(page.getByText('The previous name was taken.', { exact: true })).toBeVisible();
    await expect(name).toHaveValue('Outreach');
    await expect(name).not.toHaveAttribute('aria-invalid', 'true');
    await expect(purpose).toBeFocused();
    await expect(
      page.getByText('There is a team of this name already. Choose another.'),
    ).toHaveCount(0);
  } finally {
    await write.remove();
  }
});

for (const first of ['role', 'status', 'superseded role'] as const) {
  test(`a delayed ${first} change reports its own outcome for the same person @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page, { carl: 'member' });
    const url = chapter.at + '/people';
    await page.goto('/' + chapter.slug + '/people');
    const opener = page.getByRole('button', { name: 'Change Carl Example' });
    const dialog = page.getByRole('dialog');
    const row = page.getByRole('listitem').filter({ hasText: 'Carl Example' });
    const change = async (choice: string, confirm: string) => {
      await opener.click();
      await dialog.getByRole('button', { name: choice, exact: true }).click();
      await dialog.getByRole('button', { name: confirm, exact: true }).press('Enter');
    };
    const write = await holdMemberResponse(page, url + '/*', 'PATCH', { refuseBeforeCommit: 500 });
    try {
      if (first === 'status') await change('Pause membership', 'Pause');
      else await change('Make lead', 'Make lead');
      await write.held;
      write.letNewThrough();
      if (first === 'role') await change('Pause membership', 'Pause');
      else await change('Make coordinator', 'Make coordinator');
      const saved = first === 'role' ? 'Membership paused.' : 'Role changed.';
      await expect(page.getByText(saved, { exact: true })).toBeVisible();
      await returnToMemberTab(page, {
        url,
        covered: () => expect(opener).toHaveCount(0),
        whileHeld: async () => {
          write.release();
          await write.delivered;
        },
        afterRelease: async () => {
          await expect(row).toContainText(first === 'role' ? 'Member · Paused' : 'Coordinator');
          await expect(row).not.toContainText(first === 'role' ? 'Lead' : 'Paused');
          const failure = page.getByText('That did not work. Try again.', { exact: true });
          if (first === 'superseded role') await expect(failure).toHaveCount(0);
          else await expect(failure).toBeVisible();
        },
      });
    } finally {
      await write.remove();
    }
  });
}

for (const [kind, chapterName] of [
  ['short', 'Larch'],
  ['multiword', 'Greater Larch Valley and Southern Juniper Coast'],
  ['unbroken', 'Wide'.repeat(15)],
] as const) {
  test(`People keeps its ${kind} chapter description and its roster in place through verification and retry @phone`, async ({
    page,
  }, info) => {
    if (info.project.name === 'verify') await page.setViewportSize(desktop.viewport);
    const chapter = await gammaWith(page);
    await chapter.send('PATCH', chapter.at + '/settings', { name: chapterName });
    const url = chapter.at + '/people';
    await page.goto('/' + chapter.slug + '/people');
    const main = page.getByRole('main');
    const roster = main.getByRole('list', { name: 'People in ' + chapterName });
    const description = main.getByText(`Everyone in ${chapterName}, and what they are good at.`, {
      exact: true,
    });
    const neutral = main.getByText('Find chapter members and their skills.', { exact: true });
    const cards = main.locator('.rounded-card');
    const rosterTop = () => cards.nth(1).evaluate((node) => node.getBoundingClientRect().top);
    await expect(roster).toBeVisible();
    await expect(description).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const lineOverflow = await description.evaluate((node) => {
      const words = document.createRange();
      words.selectNodeContents(node);
      const right = node.getBoundingClientRect().right;
      return Array.from(words.getClientRects(), (rect) => rect.right - right);
    });
    if (kind !== 'short') expect(lineOverflow.length).toBeGreaterThan(1);
    expect(Math.max(...lineOverflow)).toBeLessThanOrEqual(1);
    const readyTop = await rosterTop();
    const expectCovered = async () => {
      await expect(roster).toHaveCount(0);
      await expect(neutral).toBeVisible();
      expect(await main.innerHTML()).not.toContain(chapterName);
    };
    const expectRestored = async () => {
      await expect(roster).toBeVisible();
      await expect(description).toBeVisible();
      expect(Math.abs((await rosterTop()) - readyTop)).toBeLessThanOrEqual(1);
    };
    await returnToMemberTab(page, {
      url,
      covered: expectCovered,
      whileHeld: async () => {
        await expect(main.getByRole('status').filter({ hasText: 'Loading' })).toBeVisible();
        expect(Math.abs((await rosterTop()) - readyTop)).toBeLessThanOrEqual(1);
      },
      afterRelease: expectRestored,
    });
    await returnToMemberTab(page, {
      url,
      verificationStatus: 503,
      covered: expectCovered,
      afterRelease: async () => {
        await expect(main.getByText('The people could not be loaded.')).toBeVisible();
        await expectCovered();
        await main.getByRole('button', { name: 'Try again' }).press('Enter');
        await expectRestored();
      },
    });
  });
}

for (const screen of ['people', 'detail'] as const) {
  test(`a lost ${screen} write response shows the fresh committed row and an unconfirmed result @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page, { carl: 'member' });
    const people = screen === 'people';
    const url = chapter.at + (people ? '/people' : '/teams');
    const roster = teamsSchema.parse(
      await (await chapter.send('GET', chapter.at + '/teams')).json(),
    );
    const [team] = roster.teams;
    if (!team) throw new Error('Missing demo team');
    await page.goto('/' + chapter.slug + (people ? '/people' : '/teams/' + team.id));
    const target = people
      ? page.getByRole('button', { name: 'Change Carl Example' })
      : page.getByLabel('Member to add');
    const write = await holdMemberResponse(
      page,
      people ? url + '/*' : url + '/' + team.id + '/members',
      people ? 'PATCH' : 'POST',
      { loseResponse: true },
    );
    try {
      if (people) {
        await target.click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Pause membership' }).click();
        await dialog.getByRole('button', { name: 'Pause', exact: true }).press('Enter');
      } else {
        await target.selectOption({ label: 'Carl Example' });
        await page.getByRole('button', { name: 'Add to team' }).click();
      }
      expect(await write.held).toBe(200);
      await returnToMemberTab(page, {
        url,
        covered: () => expect(target).toHaveCount(0),
        whileHeld: async () => {
          write.release();
          await write.delivered;
        },
        afterRelease: async () => {
          await expect(page.getByText('No answer. Check the list.', { exact: true })).toBeVisible();
          const row = page.getByRole('listitem').filter({ hasText: 'Carl Example' });
          if (people) await expect(row).toContainText('Paused');
          else
            await expect(
              row.getByRole('button', { name: 'Remove Carl Example from the team' }),
            ).toBeVisible();
        },
      });
    } finally {
      await write.remove();
    }
  });
}

test('a retired team write cannot announce its result on a different team @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { carl: 'member' });
  const url = chapter.at + '/teams';
  const roster = teamsSchema.parse(
    await (
      await chapter.send('POST', url, { name: 'Outreach', purpose: 'Plan workshops.' })
    ).json(),
  );
  const first = roster.teams.find((row) => row.name === 'Events');
  const next = roster.teams.find((row) => row.name === 'Outreach');
  if (!first || !next) throw new Error('Missing demo teams');
  await page.goto('/' + chapter.slug + '/teams');
  await page.getByRole('main').getByRole('link', { name: 'Events' }).click();
  const write = await holdMemberResponse(page, url + '/' + first.id + '/members', 'POST', {
    refuseBeforeCommit: 500,
  });
  try {
    await page.getByLabel('Member to add').selectOption({ label: 'Carl Example' });
    await page.getByRole('button', { name: 'Add to team' }).click();
    await write.held;
    await page.goBack();
    await page.getByRole('main').getByRole('link', { name: 'Outreach' }).click();
    await expect(page.getByRole('heading', { name: 'Outreach' })).toBeVisible();
    write.release();
    await write.delivered;
    await expect(page.getByText('That did not work. Try again.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add to team' })).toBeVisible();
  } finally {
    await write.remove();
  }
});
