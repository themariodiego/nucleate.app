import { expect } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

// Story 12.2 (NA-76): Keep working on a weak connection (NF7, R26).
// Proves offline reading of visited tasks and playbooks (including / offline boot) with the
// offline banner, multi-item FIFO offline action queueing with reconnect replay and partial
// refusal feedback in an isolated chapter, and immediate optimistic UI with rollback on refusal.
test.use({ serviceWorkers: 'allow' });

test(
  'AC1: With no connection I can open the app and read my tasks and the playbooks I opened before, and a banner says I am offline',
  { tag: '@phone' },
  async ({ page, context, as }) => {
    await as('alpha.member1');

    let taskTitle = '';
    let taskPath = '';
    let guideTitle = '';
    let guidePath = '';

    await test.step('Visit tasks and a playbook while connected', async () => {
      await page.goto('/alpha/board');
      await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();

      // Wait for service worker activation and control so visited chunks are cached for offline reloads.
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.ready;
          if (!navigator.serviceWorker.controller) {
            await new Promise<void>((resolve) => {
              navigator.serviceWorker.addEventListener(
                'controllerchange',
                () => {
                  resolve();
                },
                { once: true },
              );
            });
          }
        }
      });

      await page.getByRole('link', { name: 'Home', exact: true }).click();
      await expect(page).toHaveURL(/\/alpha\/home$/);
      await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();

      await page.getByRole('link', { name: 'Board', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();

      const firstTask = page.getByRole('main').getByRole('listitem').getByRole('link').first();
      await expect(firstTask).toBeVisible();
      taskTitle = (await firstTask.innerText()).trim();
      await firstTask.click();
      await expect(page.getByRole('heading', { name: taskTitle, level: 1 })).toBeVisible();
      taskPath = new URL(page.url()).pathname;

      await page.goto('/alpha/playbooks');
      await expect(page.getByRole('heading', { name: 'Playbooks', level: 1 })).toBeVisible();
      const firstGuide = page.getByRole('main').getByRole('listitem').getByRole('link').first();
      await expect(firstGuide).toBeVisible();
      guideTitle = (await firstGuide.innerText()).trim();
      await firstGuide.click();
      await expect(page.getByRole('heading', { name: guideTitle, level: 1 })).toBeVisible();
      guidePath = new URL(page.url()).pathname;
    });

    await context.setOffline(true);
    try {
      await test.step('Offline banner shows when connection drops', async () => {
        const bannerTitle = page.getByText('You are offline', { exact: true });
        await expect(bannerTitle).toBeVisible();
        await expect(closeUp(bannerTitle)).toBeVisible();
        expect(await misfits(page)).toEqual([]);
        await expectNoAccessibilityViolations(page);
      });

      await test.step('Reloading the opened playbook works offline', async () => {
        await page.reload();
        await expect(page).toHaveURL(guidePath);
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
        const heading = page.getByRole('heading', { name: guideTitle, level: 1 });
        await expect(heading).toBeVisible();
        await expect(closeUp(heading)).toBeVisible();
      });

      await test.step('Opening the board works offline', async () => {
        await page.getByRole('link', { name: 'Board', exact: true }).click();
        await expect(page).toHaveURL(/\/alpha\/board$/);
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
        const boardLink = page.getByRole('link', { name: taskTitle });
        await expect(boardLink).toBeVisible();
        await expect(closeUp(boardLink)).toBeVisible();
      });

      await test.step('Opening a visited task works offline', async () => {
        await page.getByRole('link', { name: taskTitle }).click();
        await expect(page).toHaveURL(taskPath);
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
        const taskHeading = page.getByRole('heading', { name: taskTitle, level: 1 });
        await expect(taskHeading).toBeVisible();
        const taskSummary = page
          .getByRole('group', { name: 'About this task' })
          .getByText(/\d+ XP/);
        await expect(closeUp(taskSummary)).toBeVisible();
      });

      await test.step('Opening the app root works offline', async () => {
        await page.goto('/');
        await expect(page).toHaveURL(/\/alpha\/home$/);
        await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
        const bannerTitle = page.getByText('You are offline', { exact: true });
        await expect(bannerTitle).toBeVisible();
        await expect(closeUp(bannerTitle)).toBeVisible();
      });
    } finally {
      await context.setOffline(false);
    }

    await test.step('Signing out wipes cached offline tasks and playbooks', async () => {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();

      const offlineKeys = await page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith('nucleate:offline:')),
      );
      expect(offlineKeys).toEqual([]);
    });
  },
);

test(
  'AC2: Something I do offline is sent when I am back, or I am told plainly that it did not go through',
  { tag: '@phone' },
  async ({ page, context }) => {
    const gamma = await gammaWith(page, { nora: 'member' });
    const task = await gamma.task({
      title: 'Book the autumn seminar room',
      why: 'Members need a room booked for the autumn seminar.',
      done: 'Room booking confirmed and shared on the board.',
      state: 'open',
    });
    await gamma.signInAs('nora');

    const offlineComment = 'Notes written on the train while offline.';
    const taskPath = `/${gamma.slug}/task/${task.id}`;

    await test.step('Open a task online so it is ready offline', async () => {
      await page.goto(`/${gamma.slug}/board`);
      await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
      });
      await page.getByRole('link', { name: task.title }).click();
      await expect(page.getByRole('heading', { name: task.title, level: 1 })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Claim task' })).toBeVisible();
    });

    let claimRefused = false;
    await context.setOffline(true);
    try {
      await test.step('Queue a comment and a claim while offline', async () => {
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
        await page.getByLabel('Add a comment').fill(offlineComment);
        await page.getByRole('button', { name: 'Add comment' }).click();
        await expect(page.getByText(offlineComment)).toBeVisible();
        await expect(page.getByText('1 change waiting to send when you are back.')).toBeVisible();

        await page.getByRole('button', { name: 'Claim task' }).click();
        await expect(page.getByText('You hold this task.')).toBeVisible();
        const waitingTwo = page.getByText('2 changes waiting to send when you are back.');
        await expect(waitingTwo).toBeVisible();
        await waitingTwo.scrollIntoViewIfNeeded();
        await expect(closeUp(waitingTwo)).toBeVisible();
      });
    } finally {
      // Simulate another member claiming the task before reconnect while item 1 (comment) succeeds.
      await page.route(`**/api/c/${gamma.slug}/tasks/${task.id}/claim`, (route) => {
        if (claimRefused) return route.fallback();
        claimRefused = true;
        return route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ refused: 'gone' }),
        });
      });
      await context.setOffline(false);
    }

    await test.step('Back online: refused claim shows a plain notice and rolls back', async () => {
      await expect(page.getByText('You are offline', { exact: true })).toHaveCount(0);
      const refusalHeading = page.getByText('An offline change did not go through');
      await expect(refusalHeading).toBeVisible();
      await expect(page.getByText('Someone else took this task.')).toBeVisible();
      await refusalHeading.scrollIntoViewIfNeeded();
      await expect(closeUp(refusalHeading)).toBeVisible();
      // Optimistic hold rolled back to the open task state.
      await expect(page.getByRole('button', { name: 'Claim task' })).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });

    await test.step('Dismissing the notice and reloading confirms the queued comment was saved', async () => {
      const refusalHeading = page.getByText('An offline change did not go through');
      await page.getByRole('button', { name: 'Dismiss' }).click();
      await expect(refusalHeading).toHaveCount(0);
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN');
      await expect(page.getByText('Waiting to send')).toHaveCount(0);
      await page.reload();
      await expect(page).toHaveURL(taskPath);
      const savedComment = page.getByText(offlineComment);
      await expect(savedComment).toBeVisible();
      await savedComment.scrollIntoViewIfNeeded();
      await expect(closeUp(savedComment)).toBeVisible();
    });
  },
);

test(
  'AC3: My actions show at once, and undo themselves with a message if they are refused',
  { tag: '@phone' },
  async ({ page, as }) => {
    await as('alpha.member1');

    await test.step('Open an open task on the board', async () => {
      await page.goto('/alpha/board');
      await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();
      const firstTask = page.getByRole('main').getByRole('listitem').getByRole('link').first();
      await expect(firstTask).toBeVisible();
      await firstTask.click();
      await expect(page.getByRole('button', { name: 'Claim task' })).toBeVisible();
    });

    let releaseClaim!: () => void;
    const claimHeld = new Promise<void>((resolve) => {
      releaseClaim = resolve;
    });
    let claimHandled = false;
    await page.route('**/api/c/alpha/tasks/*/claim', async (route) => {
      if (claimHandled) return route.fallback();
      claimHandled = true;
      await claimHeld;
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ refused: 'gone' }),
      });
    });

    await test.step('Claim shows at once before the server replies', async () => {
      await page.getByRole('button', { name: 'Claim task' }).click();
      const heldAtOnce = page.getByText('You hold this task.');
      await expect(heldAtOnce).toBeVisible();
      await heldAtOnce.scrollIntoViewIfNeeded();
      await expect(closeUp(heldAtOnce)).toBeVisible();
    });

    await test.step('Server refusal undoes the claim and explains plainly', async () => {
      releaseClaim();
      const refusalAlert = page
        .getByRole('alert')
        .filter({ hasText: 'It has gone. Somebody claimed it a moment ago.' });
      await expect(refusalAlert).toBeVisible();
      await expect(closeUp(refusalAlert)).toBeVisible();
      await expect(page.getByText('You hold this task.')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Claim task' })).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });
  },
);
