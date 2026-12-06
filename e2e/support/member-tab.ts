import { expect, type Page, type Route } from '@playwright/test';

type HoldOptions =
  | {
      beforeCommit?: boolean;
      loseResponse?: boolean;
      status?: number;
      beforeFirstFetch?: () => Promise<void>;
    }
  | { refuseBeforeCommit: number };

/** A status overrides the reply to a real commit. A pre-commit refusal never sends the write. */
export async function holdMemberResponse(
  page: Page,
  url: string,
  method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE',
  options: HoldOptions = {},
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
  let prepared: Promise<void> | undefined;
  const pending = new Set<Promise<void>>();
  const deliver = async (route: Route) => {
    if ('refuseBeforeCommit' in options) {
      arrived();
      await gate;
      await route.fulfill({ status: options.refuseBeforeCommit });
    } else {
      // The gesture already issued this request. A test can now end the real session
      // without an unrelated live read removing the control before the gesture.
      if (options.beforeFirstFetch) {
        prepared ??= options.beforeFirstFetch();
        await prepared;
      }
      const response = options.beforeCommit ? undefined : await route.fetch();
      arrived(response?.status());
      await gate;
      const committed = response ?? (await route.fetch());
      if (options.loseResponse) await route.abort();
      else
        await route.fulfill(
          options.status === undefined ? { response: committed } : { status: options.status },
        );
    }
    done();
  };
  const handler = (route: Route) => {
    if (!holding || route.request().method() !== method) return route.fallback();
    const reply = deliver(route);
    pending.add(reply);
    return reply.finally(() => {
      pending.delete(reply);
    });
  };
  const release = () => {
    holding = false;
    resume();
  };
  await page.route(url, handler);
  return {
    held,
    delivered,
    letNewThrough() {
      holding = false;
    },
    release,
    async remove() {
      release();
      // Removing the page's last interceptor lets Chromium continue requests still held by it.
      // Drain every captured reply, including a second focus read still fetching its response.
      await Promise.all(pending);
      await page.unroute(url, handler);
    },
  };
}

export async function changeInOtherTab(other: Page, account: { name: string; chapter: string }) {
  await other.goto('/demo');
  await other.getByRole('button').filter({ hasText: account.name }).click();
  await expect(other).toHaveURL('/' + account.chapter + '/home');
}

interface TabReturn {
  url: string;
  verificationStatus?: number;
  switchAccount?: { name: string; chapter: string } | ((other: Page) => Promise<void>);
  covered: () => Promise<void>;
  whileHeld?: () => Promise<void>;
  /** Allow a successor read to settle before removing network interception. */
  afterRelease?: () => Promise<void>;
}

/** Leave for a second tab in the same session and return with the authentic member read held. */
export async function returnToMemberTab(page: Page, options: TabReturn) {
  // Headless Chromium may keep several pages focused. Send the actual lifecycle events there too.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const other = await page.context().newPage();
  const read = await holdMemberResponse(page, options.url, 'GET', {
    ...(options.verificationStatus !== undefined && { status: options.verificationStatus }),
  });
  try {
    await other.bringToFront();
    await options.covered();
    if (options.switchAccount) {
      if (typeof options.switchAccount === 'function') await options.switchAccount(other);
      else await changeInOtherTab(other, options.switchAccount);
      await options.covered();
    }
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await read.held;
    await options.covered();
    if (options.whileHeld) {
      await options.whileHeld();
      await options.covered();
    }
    if (options.afterRelease) {
      read.release();
      await options.afterRelease();
    }
  } finally {
    await read.remove();
    await other.close();
  }
}
