import { expect } from '@playwright/test';
import { teamsSchema } from '@nucleate/shared';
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
              await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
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
