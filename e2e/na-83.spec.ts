import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { button, title } from './support/focus';
import { gammaWith, welcomePlaybook } from './support/gamma';
import { misfits } from './support/measure';
import { returnToMemberTab } from './support/member-tab';

// Story 12.9 (NA-83), "Do anything from the keyboard" (covers N8):
// AC1: Pressing Ctrl or Cmd with K opens a palette where I can jump to any place, start a session or find a task.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;

const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function paletteChapter(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  // Create a lead-only off-board draft to verify drafts never appear in the palette.
  await gamma.task({ title: 'Secret lead draft', state: 'draft' });
  return gamma;
}

const test = base.extend<{ gamma: Gamma }>({
  gamma: [async ({ page }, use) => use(await paletteChapter(page)), { timeout: 60_000 }],
});

const palette = (page: Page) => page.getByRole('dialog', { name: 'Command palette', exact: true });
const searchBox = (page: Page) =>
  palette(page).getByRole('combobox', {
    name: 'Jump to a place, start a session or find a task',
    exact: true,
  });

test('AC1: pressing Ctrl or Cmd with K opens a palette where I can jump to any place, start a session or find a task @phone', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/home`);
  await expect(title(page, 'Home')).toBeVisible();

  await test.step('Nora opens the command palette with Ctrl+K', async () => {
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    const input = searchBox(page);
    await expect(closeUp(input)).toBeFocused();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toHaveAttribute('aria-autocomplete', 'list');

    // Non-lead Nora never sees lead-only or Partnerships-only places, nor off-board drafts.
    await expect(dialog.getByRole('option', { name: 'Settings', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('option', { name: 'Invitations', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('option', { name: 'Chapter health', exact: true })).toHaveCount(
      0,
    );
    await expect(dialog.getByRole('option', { name: 'Import', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('option', { name: 'Partners', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('option', { name: /Secret lead draft/ })).toHaveCount(0);

    await expectNoAccessibilityViolations(page);
  });

  await test.step('Nora searches for Playbooks and jumps there with Enter', async () => {
    const dialog = palette(page);
    const input = searchBox(page);
    await input.fill('Playbooks');
    const option = dialog.getByRole('option', { name: 'Playbooks', exact: true });
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await input.press('Enter');

    await expect(dialog).not.toBeVisible();
    await expect(title(page, 'Playbooks')).toBeVisible();
    await expect(
      closeUp(page.getByRole('link', { name: welcomePlaybook, exact: true })),
    ).toBeVisible();
  });

  await test.step('Cmd+K opens the palette, arrow keys move, and Escape restores focus', async () => {
    const guideLink = page.getByRole('link', { name: welcomePlaybook, exact: true });
    await expect(guideLink).toBeVisible();
    await guideLink.focus();
    await expect(guideLink).toBeFocused();

    await page.keyboard.press('Meta+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    const input = searchBox(page);
    await expect(input).toBeFocused();

    // Arrow keys wrap cleanly and keep aria-activedescendant in sync.
    const firstId = await input.getAttribute('aria-activedescendant');
    expect(firstId).toBeTruthy();
    await input.press('ArrowDown');
    const secondId = await input.getAttribute('aria-activedescendant');
    expect(secondId).toBeTruthy();
    expect(secondId).not.toBe(firstId);
    await input.press('ArrowUp');
    await expect(input).toHaveAttribute('aria-activedescendant', firstId ?? '');
    await input.press('ArrowUp');
    const wrappedLastId = await input.getAttribute('aria-activedescendant');
    expect(wrappedLastId).not.toBe(firstId);
    await input.press('Home');
    await expect(input).toHaveAttribute('aria-activedescendant', firstId ?? '');

    // Tab stays trapped inside the dialog, including the focusable scrollable results region.
    const closeButton = dialog.getByRole('button', { name: 'Close', exact: true });
    const resultsRegion = dialog.getByRole('region', {
      name: 'Commands and tasks',
      exact: true,
    });
    await page.keyboard.press('Tab');
    await expect(closeButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(resultsRegion).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(closeUp(guideLink)).toBeFocused();

    // Toggling closed with Ctrl+K also restores focus to the triggering element.
    await page.keyboard.press('Control+k');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(dialog).not.toBeVisible();
    await expect(guideLink).toBeFocused();
  });

  await test.step('Nora starts a focus session from the palette', async () => {
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    const startOption = dialog.getByRole('option', {
      name: 'Start a focus session',
      exact: true,
    });
    await expect(startOption).toHaveAttribute('aria-selected', 'true');
    await searchBox(page).press('Enter');

    await expect(dialog).not.toBeVisible();
    await expect(title(page, 'Focus')).toBeVisible();
    const workingField = page.getByLabel('What are you working on?', { exact: true });
    await expect(workingField).toBeFocused();
    await workingField.fill('Review workshop notes');
    await workingField.press('Enter');

    await expect(closeUp(title(page, 'Review workshop notes'))).toBeVisible();
  });

  // End the short session cleanly before searching for a task.
  await button(page, 'End').click();
  await button(page, 'End session').click();
  await expect(title(page, 'Focus')).toBeVisible();

  await test.step('Nora finds a chapter task in the palette and opens it', async () => {
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    const input = searchBox(page);
    await input.fill('first chapter meetup');

    const taskOption = dialog.getByRole('option', { name: /Plan the first chapter meetup/ });
    await expect(taskOption).toBeVisible();
    await expect(taskOption).toHaveAttribute('aria-selected', 'true');
    await input.press('Enter');

    await expect(dialog).not.toBeVisible();
    await expect(title(page, 'Plan the first chapter meetup')).toBeVisible();
    await expect(closeUp(button(page, 'Claim task'))).toBeVisible();
  });

  await test.step('No match shows a calm empty state, and a lead sees lead places', async () => {
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    const input = searchBox(page);
    await input.fill('zzzz-no-such-command');
    await expect(
      dialog
        .getByRole('region', { name: 'Commands and tasks', exact: true })
        .getByText('No matching commands or tasks.', { exact: true }),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();

    // Sign in as Greta (lead) and confirm lead-only places appear while drafts stay hidden.
    await gamma.signInAs('greta');
    await page.goto(`/${gamma.slug}/home`);
    await expect(title(page, 'Home')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Settings', exact: true })).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Invitations', exact: true })).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Chapter health', exact: true })).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Import', exact: true })).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Partners', exact: true })).toBeVisible();
    await expect(dialog.getByRole('option', { name: /Secret lead draft/ })).toHaveCount(0);

    await input.fill('Settings');
    await input.press('Enter');
    await expect(dialog).not.toBeVisible();
    await expect(closeUp(title(page, 'Settings'))).toBeVisible();
  });
});

test('palette respects open modals, task load retry, reduced motion, and 320, 390 and 1440 viewports', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/home`);
  await expect(title(page, 'Home')).toBeVisible();

  await test.step('Ctrl+K does not open when another modal dialog is open', async () => {
    await button(page, 'More').click();
    await expect(page.getByRole('dialog', { name: 'More', exact: true })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'More', exact: true })).not.toBeVisible();
  });

  await test.step('Failed task load shows a calm error notice and Try again recovers focus', async () => {
    let shouldFail = true;
    await page.route(`**/api/c/${gamma.slug}/tasks`, async (route) => {
      if (shouldFail) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'failed' }),
        });
        return;
      }
      await route.continue();
    });

    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText('Tasks could not be loaded. Try again or open Board.', { exact: true }),
    ).toBeVisible();
    const retryButton = dialog.getByRole('button', { name: 'Try again', exact: true });
    await expect(retryButton).toBeVisible();

    shouldFail = false;
    await retryButton.click();
    await expect(
      dialog.getByText('Tasks could not be loaded. Try again or open Board.', { exact: true }),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole('option', { name: /Plan the first chapter meetup/ }),
    ).toBeVisible();
    await expect(searchBox(page)).toBeFocused();

    await page.unroute(`**/api/c/${gamma.slug}/tasks`);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  });

  await test.step('Reduced motion disables animations and transitions inside the palette', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();

    const animated = await dialog.evaluate((root) => {
      const offenders: string[] = [];
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const style = getComputedStyle(el);
        const anim = style.animationName !== 'none' && parseFloat(style.animationDuration) > 0;
        const trans =
          style.transitionProperty !== 'none' &&
          style.transitionDuration.split(',').some((part) => parseFloat(part.trim()) > 0);
        if (anim || trans) offenders.push(`<${el.tagName.toLowerCase()}>`);
      }
      return offenders;
    });
    expect(animated).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  });

  await test.step('Palette fits 320, 390 and 1440 viewports cleanly without overflow', async () => {
    for (const viewport of [narrowest, phone, desktop]) {
      await page.setViewportSize(viewport);
      await page.keyboard.press('Control+k');
      const dialog = palette(page);
      await expect(dialog).toBeVisible();
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
    }
  });
});

test('palette closes and clears stale tasks and lead places on tab cover and account switch', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/board`);
  await expect(title(page, 'Board')).toBeVisible();

  await test.step('Cross-tab session change immediately closes the open palette', async () => {
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Settings', exact: true })).toBeVisible();
    await expect(
      dialog.getByRole('option', { name: /Plan the first chapter meetup/ }),
    ).toBeVisible();

    await page.evaluate(() => {
      const channel = new BroadcastChannel('nucleate-session-changed');
      channel.postMessage(null);
      channel.close();
    });
    await expect(palette(page)).toHaveCount(0);
  });

  await test.step('Tab cover immediately clears the open palette without leaving stale options', async () => {
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Settings', exact: true })).toBeVisible();
    await expect(
      dialog.getByRole('option', { name: /Plan the first chapter meetup/ }),
    ).toBeVisible();

    await returnToMemberTab(page, {
      url: `${gamma.at}/tasks`,
      covered: async () => {
        await expect(palette(page)).toHaveCount(0);
      },
      afterRelease: async () => {
        await expect(palette(page)).toHaveCount(0);
        await expect(title(page, 'Board')).toBeVisible();
      },
    });
  });

  await test.step('Switching accounts in another tab clears stale tasks and blocks lead palette', async () => {
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Settings', exact: true })).toBeVisible();
    await expect(
      dialog.getByRole('option', { name: /Plan the first chapter meetup/ }),
    ).toBeVisible();

    await returnToMemberTab(page, {
      url: `${gamma.at}/tasks`,
      switchAccount: async () => {
        await gamma.signInAs('nora');
      },
      covered: async () => {
        await expect(palette(page)).toHaveCount(0);
      },
      afterRelease: async () => {
        await expect(
          page.getByText('Your sign-in changed.', { exact: true }).first(),
        ).toBeVisible();
        await expect(palette(page)).toHaveCount(0);
        await page.keyboard.press('Control+k');
        await expect(palette(page)).toHaveCount(0);
      },
    });
  });
});
