import { reviewSchema } from '@nucleate/shared/event-planning';
import { expect, type WebSocketRoute } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse } from './support/member-tab';
import { submit } from './support/planning';

for (const view of ['list', 'detail'] as const) {
  test(
    'the proposer’s ' +
      view +
      ' reconciles first subscription, live decisions and reconnect @phone',
    async ({ page, browser }) => {
      const gamma = await gammaWith(page, { carl: 'member', nora: 'lead' });
      const id = await submit(gamma, 'Volunteer forum', 1);
      const endpoint = gamma.at + '/proposals' + (view === 'detail' ? '/' + id : '');
      const review = gamma.at + '/proposal-reviews/' + id;
      await gamma.signInAs('carl');
      const context = await browser.newContext({
        baseURL: new URL(endpoint, test.info().project.use.baseURL).origin,
        storageState: await page.context().storageState(),
        viewport: page.viewportSize(),
      });
      const tab = await context.newPage();
      await gamma.signInAs('greta');
      const decide = async (action: 'question' | 'approve') => {
        const d = reviewSchema.parse(await (await gamma.send('GET', review)).json());
        await gamma.send(
          'POST',
          review,
          {
            expectedMember: d.memberId,
            base: d.version,
            action,
            ...(action === 'question' && {
              message: 'Can we reserve the hall?',
              commentId: crypto.randomUUID(),
            }),
          },
          204,
        );
      };
      const sockets: WebSocketRoute[] = [];
      let release!: () => void;
      const gate = () =>
        new Promise<void>((resolve) => {
          release = resolve;
        });
      let handshake = gate();
      // Hold the chapter subscriptions, including the shell bell. Both use the same endpoint.
      await tab.routeWebSocket('**/live?notifications=1', async (route) => {
        await handshake;
        sockets.push(route, route.connectToServer());
      });
      const initial = await holdMemberResponse(tab, endpoint, 'GET');
      try {
        await tab.goto(
          '/' + gamma.slug + '/events/proposals' + (view === 'detail' ? '/' + id : ''),
        );
        expect(await initial.held).toBe(200);
        initial.letNewThrough();
        await decide('question');
        if (view === 'list') {
          initial.release();
          await expect(tab.getByText('Awaiting review', { exact: true })).toBeVisible();
        }
        release();
        const status = tab.getByText('Question from a lead', { exact: true });
        await expect(status).toBeVisible();
        if (view === 'detail') {
          const late = tab.waitForResponse((r) => new URL(r.url()).pathname === endpoint);
          initial.release();
          expect(await (await late).json()).toMatchObject({ status: 'proposed' });
          await expect(tab.getByText('Can we reserve the hall?', { exact: true })).toBeVisible();
        }
        await initial.remove();
        await decide('approve');
        await expect(tab.getByText('Awaiting a second lead', { exact: true })).toBeVisible();
        handshake = gate();
        await Promise.all(sockets.map((socket) => socket.close({ code: 1011 })));
        await gamma.signInAs('nora');
        await decide('approve');
        release();
        await expect(tab.getByText('Approved', { exact: true })).toBeVisible();
      } finally {
        release();
        await initial.remove();
        await context.close();
      }
    },
  );
}
