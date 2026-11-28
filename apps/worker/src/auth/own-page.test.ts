import { Hono } from 'hono';
import { expect, it } from 'vitest';
import { fromOwnPage } from './own-page';

const origin = 'https://nucleate.test';
const app = new Hono<{ Bindings: Env }>().use(fromOwnPage).all('/*', (c) => c.text('passed'));
const asked = (method: string, headers: Record<string, string> = {}) =>
  app.request(`${origin}/anything`, { method, headers });

it('passes a plain read whatever page it came from, since a browser says nothing of where a read comes from', async () => {
  for (const method of ['GET', 'HEAD']) {
    expect((await asked(method)).status, method).toBe(200);
    expect((await asked(method, { Origin: 'https://elsewhere.test' })).status, method).toBe(200);
  }
});

it('lets a change through from a page of the app itself alone: 403 for any other page, and for no page at all', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    expect((await asked(method, { Origin: origin })).status, method).toBe(200);
    expect((await asked(method, { Origin: 'https://elsewhere.test' })).status, method).toBe(403);
    // The preview and production share a site, so the site is no proof: the exact origin is.
    expect((await asked(method, { Origin: 'https://demo.nucleate.test' })).status, method).toBe(
      403,
    );
    expect((await asked(method)).status, method).toBe(403);
  }
});

it('takes a websocket’s GET as a change: a browser says where that comes from, so only the app’s own page opens one', async () => {
  const upgrade = { Upgrade: 'websocket' };
  expect((await asked('GET', { ...upgrade, Origin: origin })).status).toBe(200);
  expect((await asked('GET', { ...upgrade, Origin: 'https://elsewhere.test' })).status).toBe(403);
  expect((await asked('GET', upgrade)).status).toBe(403);
});
