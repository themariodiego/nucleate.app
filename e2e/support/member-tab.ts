import { expect, type Page, type Route } from '@playwright/test';

/** Hold real replies already fetched as the requester, or hold a write before it commits. */
export async function holdMemberResponse(
  page: Page,
  url: string,
  method: 'GET' | 'PUT' | 'POST',
  options: { beforeCommit?: boolean; status?: number } = {},
) {
  let arrived!: (status?: number) => void;
  let resume!: () => void;
  let done!: () => void;
  const held = new Promise<number | undefined>((resolve) => {
    arrived = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const delivered = new Promise<void>((resolve) => {
    done = resolve;
  });
  let holding = true;
  const handler = async (route: Route) => {
    if (!holding || route.request().method() !== method) return route.fallback();
    const response = options.beforeCommit ? undefined : await route.fetch();
    arrived(response?.status());
    await gate;
    const committed = response ?? (await route.fetch());
    await route.fulfill(
      options.status === undefined ? { response: committed } : { status: options.status },
    );
    done();
  };
  await page.route(url, handler);
  return {
    held,
    delivered,
    letNewThrough() {
      holding = false;
    },
    release() {
      holding = false;
      resume();
    },
    remove: () => page.unroute(url, handler),
  };
}

export async function changeInOtherTab(other: Page, account: { name: string; chapter: string }) {
  await other.goto('/demo');
  await other.getByRole('button').filter({ hasText: account.name }).click();
  await expect(other).toHaveURL('/' + account.chapter + '/home');
}

interface TabReturn {
  url: string;
  switchAccount?: { name: string; chapter: string } | ((other: Page) => Promise<void>);
  covered: () => Promise<void>;
  whileHeld?: () => Promise<void>;
}

/** Leave for a second tab in the same session and return with the authentic member read held. */
export async function returnToMemberTab(page: Page, options: TabReturn) {
  // Headless Chromium may keep several pages focused. Send the actual lifecycle events there too.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const other = await page.context().newPage();
  const read = await holdMemberResponse(page, options.url, 'GET');
  try {
    await other.bringToFront();
    await options.covered();
    if (typeof options.switchAccount === 'function') await options.switchAccount(other);
    else if (options.switchAccount) await changeInOtherTab(other, options.switchAccount);
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await read.held;
    await options.covered();
    if (options.whileHeld) {
      await options.whileHeld();
      await options.covered();
    }
  } finally {
    read.release();
    await read.remove();
    await other.close();
  }
}
