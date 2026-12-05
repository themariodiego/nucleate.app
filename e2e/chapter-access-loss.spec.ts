import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, ownPage } from './support/gamma';
import { inbox } from './support/inbox';
import { holdMemberResponse } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

for (const screen of ['home', 'profile', 'invitations'] as const) {
  test(`an explicit foreground revocation covers the chapter's ${screen} until a new bound read @phone`, async ({
    page,
    browser,
  }) => {
    const { chapter, lead, member } = await inbox(page);
    const actor = await browser.newContext({ storageState: lead });
    const email = 'pending.' + chapter.slug + '@nucleate.test';
    if (screen === 'invitations') {
      await chapter.signInAs('greta');
      await chapter.send('PATCH', chapter.at + '/people/' + member.id, { role: 'lead' });
      await chapter.send(
        'POST',
        chapter.at + '/invitations',
        { people: [{ email, role: 'member' }] },
        201,
      );
      await chapter.signInAs('nora');
    }
    await page.goto('/' + chapter.slug + '/' + screen);
    const privateFields =
      screen === 'home'
        ? [
            page.getByRole('list', { name: 'Notifications' }),
            page.getByRole('list', { name: 'Feed' }),
            page.getByRole('link', { name: /2 unread/ }),
            page.getByText(/signed in as Nora/i),
          ]
        : screen === 'profile'
          ? [page.getByRole('textbox', { name: 'Name', exact: true })]
          : [page.getByText(email, { exact: true }), page.getByText(/^Registration [a-f0-9-]+$/i)];
    for (const field of privateFields) await expect(field).toBeVisible();
    const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
    if (screen === 'home') await bell.focus();
    else if (screen === 'profile')
      await page.getByRole('textbox', { name: 'Name', exact: true }).focus();
    else
      await page
        .getByRole('button', { name: /Send again to/ })
        .first()
        .focus();
    const url = chapter.at + '/me';
    const read = await holdMemberResponse(page, url, 'GET', { beforeCommit: true });
    let expectedMember: string | undefined;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === url)
        expectedMember = request.headers()['x-expected-member'];
    });
    try {
      expect(
        (
          await actor.request.patch(chapter.at + '/people/' + member.id, {
            headers: ownPage(),
            data: { status: 'paused' },
          })
        ).status(),
      ).toBe(200);
      for (const field of privateFields) await expect(field).toHaveCount(0);
      await read.held;
      expect(expectedMember).toBe(member.id);
      read.release();
      await read.delivered;
      await expect(
        page.getByRole('heading', { name: 'You no longer have access to this chapter.' }),
      ).toBeVisible();
      const recovery = page.getByRole('link', { name: 'View chapter access' });
      await expect(recovery).toBeVisible();
      await expect(screen === 'home' ? bell : recovery).toBeFocused();
      for (const field of privateFields) await expect(field).toHaveCount(0);
    } finally {
      await read.remove();
      await actor.close();
    }
  });
}

for (const view of ['event', 'crew'] as const) {
  test(`a definitive reconnect denial covers the owner's ${view} roster and budget @phone`, async ({
    page,
  }) => {
    const chapter = await wrapWorkshop(page, 'day');
    // The first connection is live. A lost network then refuses every handshake before open.
    await page.addInitScript(() => {
      const Native = WebSocket;
      let down = false;
      class Disconnected extends EventTarget {
        constructor() {
          super();
          if (down) queueMicrotask(() => this.dispatchEvent(new CloseEvent('close')));
          else {
            queueMicrotask(() => this.dispatchEvent(new Event('open')));
            window.addEventListener(
              'lose-demo-connection',
              () => {
                down = true;
                this.dispatchEvent(new CloseEvent('close'));
              },
              { once: true },
            );
          }
        }
        close() {
          // There is no underlying transport to release.
        }
      }
      window.WebSocket = new Proxy(Native, {
        construct(target, args: ConstructorParameters<typeof WebSocket>) {
          return new URL(args[0]).pathname.endsWith('/live')
            ? new Disconnected()
            : new target(...args);
        },
      });
    });
    await page.goto(chapter.event + (view === 'crew' ? '/crew' : ''));
    const roster =
      view === 'crew'
        ? page.getByRole('checkbox', { name: 'Greta Example' })
        : page.getByRole('list', { name: 'Who signed up' });
    const budget = page.getByRole('button', { name: 'Add budget line' });
    await expect(roster).toBeVisible();
    if (view === 'crew') await expect(budget).toBeVisible();
    await page.clock.install();
    await page.route(chapter.at + '/me', (route) => route.fulfill({ status: 404 }));
    await page.route(
      view === 'crew' ? chapter.url : chapter.at + '/events/sample-workshop',
      (route) => route.abort(),
    );
    const denied = page.waitForResponse(
      (response) => response.url().endsWith('/me') && response.status() === 404,
    );
    await page.evaluate(() => window.dispatchEvent(new Event('lose-demo-connection')));
    for (const wait of [3000, 6000, 12000, 24000, 48000]) await page.clock.fastForward(wait);
    await denied;
    await expect(roster).toHaveCount(0);
    await expect(budget).toHaveCount(0);
  });
}

for (const [action, status] of [
  ['send', 403],
  ['resend', 412],
  ['cancel', 403],
] as const) {
  test(`a definitive ${action} refusal covers registration details through an offline follow-up @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page);
    const email = 'waiting.' + chapter.slug + '@nucleate.test';
    const url = chapter.at + '/invitations';
    await chapter.send('POST', url, { people: [{ email, role: 'member' }] }, 201);
    await page.goto('/' + chapter.slug + '/invitations');
    const reference = page.getByText(/^Registration [a-f0-9-]+$/i);
    await expect(reference).toBeVisible();
    await page.route(url + '**', (route) =>
      route.request().method() === 'GET' ? route.abort() : route.fulfill({ status }),
    );
    const button =
      action === 'send'
        ? page.getByRole('button', { name: 'Send invitations' })
        : page.getByRole('button', {
            name: action === 'resend' ? /^Send again to/ : /^Cancel the invitation to/,
          });
    if (action === 'send') await page.getByLabel('Email addresses').fill('next.' + email);
    await button.press('Enter');
    await expect(page.getByText(email, { exact: true })).toHaveCount(0);
    await expect(reference).toHaveCount(0);
    await expect(page.getByLabel('Email addresses')).toHaveCount(0);
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    await expect(reference).toHaveCount(0);
    await page.unroute(url + '**');
    const verified = await holdMemberResponse(page, url, 'GET');
    try {
      await retry.press('Enter');
      expect(await verified.held).toBe(200);
      await expect(reference).toHaveCount(0);
      verified.release();
      await expect(page.getByText(email, { exact: true })).toBeVisible();
      await expect(reference).toBeVisible();
    } finally {
      await verified.remove();
    }
  });
}
