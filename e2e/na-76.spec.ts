import { expect } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

// Story 12.2 (NA-76): Keep working on a weak connection (NF7, R26).
// Proves offline reading of visited tasks and playbooks with the offline banner,
// FIFO offline action queueing with reconnect replay and plain refusal feedback,
// and immediate optimistic UI with rollback on server refusal.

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

      // Wait for service worker activation so the app shell is cached for offline reloads.
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
      });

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

      await test.step('Opening the board and task works offline', async () => {
        await page.goto('/alpha/board');
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
        const boardLink = page.getByRole('link', { name: taskTitle });
        await expect(boardLink).toBeVisible();
        await expect(closeUp(boardLink)).toBeVisible();

        await page.goto(taskPath);
        await expect(page.getByRole('heading', { name: taskTitle, level: 1 })).toBeVisible();
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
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
  async ({ page, context, as }) => {
    await as('alpha.member2');

    const offlineComment = 'Notes written on the train while offline.';
    let taskPath = '';

    await test.step('Open a task online so it is ready offline', async () => {
      await page.goto('/alpha/board');
      await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();
      const firstTask = page.getByRole('main').getByRole('listitem').getByRole('link').first();
      await expect(firstTask).toBeVisible();
      await firstTask.click();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      taskPath = new URL(page.url()).pathname;
    });

    await context.setOffline(true);
    try {
      await test.step('Add a comment offline: it shows as waiting to send', async () => {
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
        await page.getByLabel('Add a comment').fill(offlineComment);
        await page.getByRole('button', { name: 'Add comment' }).click();

        const queuedText = page.getByText(offlineComment);
        await expect(queuedText).toBeVisible();
        await queuedText.scrollIntoViewIfNeeded();
        await expect(closeUp(queuedText)).toBeVisible();
        await expect(page.getByText('1 change waiting to send when you are back.')).toBeVisible();
      });
    } finally {
      await context.setOffline(false);
    }

    await test.step('Back online: queued comment sends and stays on reload', async () => {
      await expect(page.getByText('You are offline', { exact: true })).toHaveCount(0);
      await expect(page.getByText('Waiting to send')).toHaveCount(0);

      await page.reload();
      await expect(page).toHaveURL(taskPath);
      const savedComment = page.getByText(offlineComment);
      await expect(savedComment).toBeVisible();
      await savedComment.scrollIntoViewIfNeeded();
      await expect(closeUp(savedComment)).toBeVisible();
    });

    await test.step('Refused offline claim tells member on reconnect', async () => {
      await expect(page.getByRole('button', { name: 'Claim task' })).toBeVisible();

      await context.setOffline(true);
      try {
        await expect(page.getByText('You are offline', { exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Claim task' }).click();
        await expect(page.getByText('You hold this task.')).toBeVisible();
      } finally {
        // Simulate another member having claimed the task before reconnect.
        await page.route(
          '**/api/c/alpha/tasks/*/claim',
          (route) =>
            route.fulfill({
              status: 409,
              contentType: 'application/json',
              body: JSON.stringify({ refused: 'gone' }),
            }),
          { times: 1 },
        );
        await context.setOffline(false);
      }

      const refusalHeading = page.getByText('An offline change did not go through');
      await expect(refusalHeading).toBeVisible();
      await expect(page.getByText('Someone else took this task.')).toBeVisible();
      await expect(closeUp(refusalHeading)).toBeVisible();
      // Optimistic hold rolled back to the open task state.
      await expect(page.getByRole('button', { name: 'Claim task' })).toBeVisible();
      await expectNoAccessibilityViolations(page);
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
    await page.route(
      '**/api/c/alpha/tasks/*/claim',
      async (route) => {
        await claimHeld;
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ refused: 'gone' }),
        });
      },
      { times: 1 },
    );

    await test.step('Claim shows at once before the server replies', async () => {
      await page.getByRole('button', { name: 'Claim task' }).click();
      const heldAtOnce = page.getByText('You hold this task.');
      await expect(heldAtOnce).toBeVisible();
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
