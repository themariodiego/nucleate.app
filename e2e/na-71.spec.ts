import { claudeTaskPrompt } from '@nucleate/shared/connector';
import { expect, type Browser, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { atTheClient, connector, connectorClient } from './support/connector-client';
import { closeUp, hold, test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

// Story 11.3 (NA-71): Connect Claude from the app (R25).
// Covers the Connect Claude setup + live connection check page under Profile settings,
// and the "Work on this with Claude" external prompt link on published tasks.

test.describe.configure({ mode: 'parallel', timeout: 60_000 });

const allow = (page: Page) => page.getByRole('button', { name: 'Allow access' });

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function claudeStubPage(prompt: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Claude (stub)</title>
    <style>
      body {
        margin: 140px 32px 32px;
        background: #f9fafc;
        color: #000000;
        font: 17px/1.4 Arial, Helvetica, sans-serif;
      }
      .card {
        max-width: 400px;
        background: #ffffff;
        border-radius: 24px;
        padding: 24px;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
      }
      h1 {
        margin: 0 0 12px;
        font-size: 24px;
        font-weight: 400;
        line-height: 1.1;
      }
      p {
        margin: 0;
        overflow-wrap: anywhere;
      }
    </style>
  </head>
  <body>
    <main class="card" data-testid="claude-stub-prompt">
      <h1>Claude</h1>
      <p>${escapeHtml(prompt)}</p>
    </main>
  </body>
</html>`;
}

/**
 * Approves a real MCP client in a separate background context carrying the current member's cookies,
 * leaving `page` untouched on its current route so live "Check connection" updates can be proven
 * without reloading.
 */
async function connectInBackground(browser: Browser, page: Page, label: string) {
  const client = connectorClient(label);
  const consent = await client.askToConnect();
  const authContext = await browser.newContext();
  await authContext.addCookies(await page.context().cookies());
  const authPage = await authContext.newPage();
  try {
    const cameBackTo = await atTheClient(authPage, async () => {
      await authPage.goto(consent.href);
      await allow(authPage).click();
    });
    await client.takeAnswer(cameBackTo);
  } finally {
    await authContext.close();
  }
  return { client, connected: await client.connect() };
}

test(
  'AC1: My settings have a Connect Claude page with the steps and a check that shows when the connection last worked',
  { tag: '@phone' },
  async ({ browser, page }) => {
    const gamma = await gammaWith(page, { carl: 'member' });
    await gamma.signInAs('carl');

    let connected: Awaited<ReturnType<typeof connectInBackground>>['connected'] | undefined;
    try {
      await test.step('Carl opens Profile and goes to the Connect Claude page', async () => {
        await page.goto(`/${gamma.slug}/profile`);
        const connectLink = page.getByRole('link', { name: 'Connect Claude' });
        await connectLink.scrollIntoViewIfNeeded();
        await connectLink.click();

        await expect(page.getByRole('heading', { level: 1, name: 'Connect Claude' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Back to Profile' })).toBeVisible();
        await expect(page.getByText('1. Copy the connector address')).toBeVisible();
        await expect(page.getByText('2. Add it as a custom connector in Claude')).toBeVisible();
        await expect(page.getByText('3. Sign in and allow access')).toBeVisible();
        await expect(page.getByText(/On Claude Free, Pro and Max/)).toBeVisible();

        const address = page.getByTestId('connector-address');
        await address.scrollIntoViewIfNeeded();
        await expect(closeUp(address)).toHaveText(connector);
        await expectNoAccessibilityViolations(page);
        expect(await misfits(page)).toEqual([]);
      });

      await test.step('Connection check shows not connected yet before Claude is linked', async () => {
        const status = page.getByTestId('claude-check-status');
        await status.scrollIntoViewIfNeeded();
        await expect(closeUp(status)).toContainText('Not connected yet.');
        await expect(page.getByRole('button', { name: 'Check connection' })).toBeVisible();
      });

      await test.step('After Carl connects Claude and runs a tool, Check connection shows when it last worked', async () => {
        const session = await connectInBackground(browser, page, 'Claude (NA-71 AC1)');
        connected = session.connected;

        const who = await connected.callTool({ name: 'who_am_i', arguments: {} });
        expect(who.isError).toBeFalsy();
        expect(who.structuredContent).toEqual({ name: 'Carl Example', chapter: 'Gamma' });

        const mine = await connected.callTool({ name: 'list_my_tasks', arguments: {} });
        expect(mine.isError).toBeFalsy();

        await page.getByRole('button', { name: 'Check connection' }).click();

        const status = page.getByTestId('claude-check-status');
        await status.scrollIntoViewIfNeeded();
        await expect(closeUp(status)).toContainText('Connected.');
        await expect(status).toContainText(/Last worked /);
        await expect(page.getByRole('button', { name: 'Disconnect Claude' })).toBeVisible();
        await expectNoAccessibilityViolations(page);
        expect(await misfits(page)).toEqual([]);
        await hold(page);
      });
    } finally {
      await connected?.close().catch(() => undefined);
    }
  },
);

test(
  'AC2: A task has a Work on this with Claude button that opens Claude with a prompt naming the task',
  { tag: '@phone' },
  async ({ context, page }) => {
    const gamma = await gammaWith(page, { carl: 'member' });
    const task = await gamma.task({
      title: 'Prepare sponsor deck',
      why: 'Partners need clear sponsorship tiers before spring outreach starts.',
      done: 'Updated slide deck link shared for review.',
      size: 'medium',
      state: 'open',
    });

    await gamma.signInAs('carl');

    // Intercept claude.ai at the context level so zero real internet traffic leaves the sandbox.
    await context.route('https://claude.ai/new*', (route) => {
      const parsed = new URL(route.request().url());
      const prompt = parsed.searchParams.get('q') ?? '';
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: claudeStubPage(prompt),
      });
    });

    const expectedPrompt = claudeTaskPrompt({
      chapterName: 'Gamma',
      taskId: task.id,
      taskTitle: task.title,
    });

    await test.step('Carl opens the task and sees the Work on this with Claude button', async () => {
      await page.goto(`/${gamma.slug}/task/${task.id}`);
      await expect(page.getByRole('heading', { level: 1, name: task.title })).toBeVisible();

      const link = page.getByRole('link', { name: /Work on this with Claude/ });
      await link.scrollIntoViewIfNeeded();
      await expect(closeUp(link)).toBeVisible();
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');

      const href = await link.getAttribute('href');
      expect(href?.startsWith('https://claude.ai/new?q=')).toBe(true);
      expect(new URL(href ?? '').searchParams.get('q')).toBe(expectedPrompt);

      await expectNoAccessibilityViolations(page);
      expect(await misfits(page)).toEqual([]);
    });

    await test.step('Work on this with Claude opens Claude in a new tab with a prompt naming the task', async () => {
      const link = page.getByRole('link', { name: /Work on this with Claude/ });
      const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
      try {
        await popup.waitForLoadState('domcontentloaded');
        expect(popup.url().startsWith('https://claude.ai/new?q=')).toBe(true);
        expect(new URL(popup.url()).searchParams.get('q')).toBe(expectedPrompt);

        const promptCard = popup.getByTestId('claude-stub-prompt');
        await expect(closeUp(promptCard)).toContainText(task.title);
        await expect(promptCard).toContainText(task.id);
        await expect(promptCard).toContainText('Gamma');
        await hold(popup);
      } finally {
        await popup.close();
      }
    });

    await test.step('The task tab stays open after closing Claude', async () => {
      await expect(page.getByRole('heading', { level: 1, name: task.title })).toBeVisible();
      const link = page.getByRole('link', { name: /Work on this with Claude/ });
      await link.scrollIntoViewIfNeeded();
      await expect(closeUp(link)).toBeVisible();
      await hold(page);
    });
  },
);

test('Connect Claude works for every role at 320, 390 and 1440 wide, copies the address, disconnects cleanly, and omits the task button on off-board suggestions', async ({
  browser,
  context,
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'coordinator', carl: 'member' });
  const openTask = await gamma.task({
    title: 'Confirm keynote microphone setup',
    why: 'Clear audio keeps the event welcoming for every attendee.',
    done: 'AV checklist confirmed with venue staff.',
    size: 'small',
    state: 'open',
  });

  // Member suggests an off-board task so we can prove Work on this with Claude stays off-board-omitted.
  await gamma.signInAs('carl');
  const suggested = await gamma.task({
    title: 'Idea for autumn poster series',
    why: 'Help new labs learn about chapter events.',
    done: 'Draft outline reviewed by Events.',
    size: 'small',
    state: 'suggested',
  });

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  // Every role (member, coordinator, lead) can open /<chapter>/profile/claude.
  for (const who of ['carl', 'nora', 'greta'] as const) {
    await gamma.signInAs(who);
    await page.goto(`/${gamma.slug}/profile/claude`);
    await expect(page.getByRole('heading', { level: 1, name: 'Connect Claude' })).toBeVisible();
    await expect(page.getByTestId('connector-address')).toHaveText(connector);
  }

  // Copy address copies the exact /mcp endpoint and shows the short toast.
  await gamma.signInAs('carl');
  await page.goto(`/${gamma.slug}/profile/claude`);
  await page.getByRole('button', { name: 'Copy address' }).click();
  await expect(page.getByText('Address copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(connector);

  // Connect and disconnect from Connect Claude, verifying focus returns to the section heading (never BODY).
  const { connected } = await connectInBackground(browser, page, 'Claude (NA-71 disconnect)');
  try {
    await connected.callTool({ name: 'who_am_i', arguments: {} });
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByTestId('claude-check-status')).toContainText('Connected.');

    await page.getByRole('button', { name: 'Disconnect Claude' }).click();
    const dialog = page.getByRole('dialog', { name: 'Disconnect Claude?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Disconnect' }).click();

    await expect(page.getByTestId('claude-check-status')).toContainText('Not connected yet.');
    await expect(page.getByRole('button', { name: 'Disconnect Claude' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Connection check' })).toBeFocused();
  } finally {
    await connected.close().catch(() => undefined);
  }

  // Responsive layout + axe check at 320, 390, and 1440 wide on both Connect Claude and Task screens.
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/${gamma.slug}/profile/claude`);
    await expect(page.getByRole('heading', { level: 1, name: 'Connect Claude' })).toBeVisible();
    await expect(page.getByTestId('claude-check-status')).toBeVisible();
    expect(await misfits(page), `Connect Claude at ${width}px`).toEqual([]);
    await expectNoAccessibilityViolations(page);

    await page.goto(`/${gamma.slug}/task/${openTask.id}`);
    await expect(page.getByRole('link', { name: /Work on this with Claude/ })).toBeVisible();
    expect(await misfits(page), `Task screen at ${width}px`).toEqual([]);
    await expectNoAccessibilityViolations(page);
  }

  // Off-board suggestion omits "Work on this with Claude".
  await page.goto(`/${gamma.slug}/task/${suggested.id}`);
  await expect(page.getByRole('heading', { level: 1, name: suggested.title })).toBeVisible();
  await expect(page.getByRole('link', { name: /Work on this with Claude/ })).toHaveCount(0);
});
